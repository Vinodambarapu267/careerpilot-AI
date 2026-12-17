import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { createHash, randomUUID } from "node:crypto";
import {
  analyzeJobDescription,
  categorizeSkill,
  EditProposal,
  evaluateJobMatch,
  formatSkillDisplayName,
  mapCandidateEvidence,
  normalizeSkillName,
  SkillCategory,
} from "@repo/contracts";
import { prisma } from "@repo/database";
import {
  applyProposalEditsToDocx,
  buildTailoredResumeFilename,
  DocxStructureModel,
  extractTextFromDocx,
  extractTextFromPdf,
  parseDocxStructure,
  removeTrailingBlankPdfPages,
  renderDocxToPdf,
  validateTailoredDocxIntegrity,
  validateUploadedResume,
} from "@repo/document";
import { AuditService } from "../common/audit.service";
import { PrivateStorageService } from "../common/storage.service";
import { ProfilesService } from "../profiles/profiles.service";

function matchSubheadingToCategory(subheading?: string): SkillCategory | null {
  if (!subheading) return null;
  const lower = subheading.toLowerCase();
  if (/language/.test(lower)) return "PROGRAMMING_LANGUAGE";
  if (/framework|librar/.test(lower)) return "FRAMEWORK";
  if (/web/.test(lower)) return "WEB_TECHNOLOGY";
  if (/cach/.test(lower)) return "CACHING";
  if (/database|sql|storage/.test(lower)) return "DATABASE";
  if (/messaging|queue|stream/.test(lower)) return "MESSAGING";
  if (/cloud|tool|devops|platform/.test(lower)) return "TOOLS_PLATFORMS";
  if (/concept|architecture|core/.test(lower)) return "CORE_CONCEPT";
  return null;
}

function cleanSkillListPunctuation(raw: string): string {
  return raw
    .replace(/\.\s*,/g, ",")
    .replace(/,\s*\./g, ",")
    .replace(/\s+,/g, ",")
    .replace(/,{2,}/g, ",")
    .replace(/[.,;:\s]+$/g, "")
    .trim();
}

function skillAppearsInText(text: string, normSkill: string): boolean {
  const escaped = normSkill.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:^|[^a-z0-9+#.])${escaped}(?:$|[^a-z0-9+#.])`, "i").test(text);
}

@Injectable()
export class ResumesService {
  constructor(
    @Inject(ProfilesService) private readonly profiles: ProfilesService,
    @Inject(PrivateStorageService) private readonly storage: PrivateStorageService,
    @Inject(AuditService) private readonly audit: AuditService
  ) {}

  private buildSectionAwareProposals(input: {
    structure: DocxStructureModel;
    jdAnalysis: ReturnType<typeof analyzeJobDescription>;
    evidenceItems: ReturnType<typeof mapCandidateEvidence>;
  }): EditProposal[] {
    const proposals: EditProposal[] = [];
    // Only VERIFIED or PARTIALLY_SUPPORTED items can be proposed; MISSING/NEEDS_CONFIRMATION are never auto-added
    const eligibleForPlacement = input.evidenceItems
      .filter(
        (e) =>
          e.verificationStatus === "VERIFIED" || e.verificationStatus === "PARTIALLY_SUPPORTED"
      )
      .sort((a, b) => b.relevanceScore - a.relevanceScore);

    let propIdx = 1;

    // 1. Technical Skills section — place verified skills once under their exact matching category
    const skillParas = input.structure.paragraphs.filter(
      (p) => p.sectionType === "SKILLS" && !p.isHeading && p.text.length > 2
    );
    const fullSkillsText = skillParas.map((p) => p.text).join(" ");
    const alreadyPlacedNorms = new Set<string>();
    let usedUncategorizedFallback = false;

    for (const sp of skillParas) {
      const cat = matchSubheadingToCategory(sp.subheading);
      if (!cat) {
        if (usedUncategorizedFallback) continue;
        usedUncategorizedFallback = true;
      }

      const matchingVerified = eligibleForPlacement.filter((item) => {
        if (alreadyPlacedNorms.has(item.normalizedTerm)) return false;
        if (skillAppearsInText(fullSkillsText, item.normalizedTerm)) return false;
        if (!cat) return true;
        return categorizeSkill(item.term) === cat;
      });

      if (matchingVerified.length > 0) {
        const selected = matchingVerified.slice(0, 4);
        for (const s of selected) alreadyPlacedNorms.add(s.normalizedTerm);

        const additions = selected.map((m) => formatSkillDisplayName(m.term));
        const cleanedBase = cleanSkillListPunctuation(sp.text);
        const separator = sp.text.includes("•") ? " • " : ", ";
        const suggested = `${cleanedBase}${separator}${additions.join(separator)}`;
        const primary = selected[0];

        proposals.push({
          proposalId: `prop-${propIdx++}`,
          sectionId: sp.sectionId,
          sectionType: "SKILLS",
          paragraphId: sp.paragraphId,
          subheading: sp.subheading,
          originalText: sp.text,
          suggestedText: suggested,
          editType: "SKILL_PLACEMENT",
          jdRequirementIds: selected.map((m) => m.requirementId),
          evidenceIds: selected.flatMap((m) => m.evidenceIds),
          verificationStatus: primary.verificationStatus === "VERIFIED" ? "VERIFIED" : "PARTIALLY_SUPPORTED",
          evidenceSource: primary.evidenceSource ?? "Verified Profile",
          originalEvidenceText: selected.flatMap((m) => m.evidenceSnippets).slice(0, 3).join("; "),
          destinationSection: sp.subheading ? `Skills > ${sp.subheading}` : "Skills",
          explanation: sp.subheading
            ? `Places ${primary.verificationStatus === "VERIFIED" ? "verified" : "project-supported (confirm)"} ${sp.subheading} skills (${additions.join(", ")}) under your existing "${sp.subheading}" subheading.`
            : `Adds ${primary.verificationStatus === "VERIFIED" ? "verified" : "project-supported (confirm)"} JD-matched skills (${additions.join(", ")}) to your existing Skills list.`,
          confidence: primary.verificationStatus === "VERIFIED" ? 0.92 : 0.72,
          riskLevel: primary.verificationStatus === "VERIFIED" ? "LOW" : "MEDIUM",
          approvalStatus: "PENDING",
        });
      }
    }

    // 2. Experience & Project bullets — refine action verbs only when exact verified evidence exists
    const expOrProjParas = input.structure.paragraphs.filter(
      (p) =>
        (p.sectionType === "EXPERIENCE" || p.sectionType === "PROJECTS") &&
        !p.isHeading &&
        p.text.length > 35
    );
    for (const para of expOrProjParas.slice(0, 3)) {
      const relevantEvidence = eligibleForPlacement.filter(
        (item) =>
          item.verificationStatus === "VERIFIED" &&
          skillAppearsInText(para.text, item.normalizedTerm)
      );
      if (relevantEvidence.length > 0) {
        const matchedNames = relevantEvidence.slice(0, 2).map((r) => formatSkillDisplayName(r.term));
        const improved = para.text
          .replace(/^Built\b/i, "Engineered")
          .replace(/^Worked on\b/i, "Implemented");
        if (improved !== para.text) {
          proposals.push({
            proposalId: `prop-${propIdx++}`,
            sectionId: para.sectionId,
            sectionType: para.sectionType,
            paragraphId: para.paragraphId,
            originalText: para.text,
            suggestedText: improved,
            editType:
              para.sectionType === "PROJECTS" ? "PROJECT_HIGHLIGHT" : "BULLET_REFINEMENT",
            jdRequirementIds: relevantEvidence.slice(0, 2).map((r) => r.requirementId),
            evidenceIds: relevantEvidence.slice(0, 2).flatMap((r) => r.evidenceIds),
            verificationStatus: "VERIFIED",
            evidenceSource: para.sectionType === "PROJECTS" ? "Projects" : "Experience",
            originalEvidenceText: para.text,
            destinationSection: para.sectionType,
            explanation: `Strengthens action verb while preserving exact facts for ${matchedNames.join(", ")}.`,
            confidence: 0.85,
            riskLevel: "LOW",
            approvalStatus: "PENDING",
          });
        }
      }
    }

    return proposals;
  }

  async generateTailoredResume(userId: string, jobId: string) {
    const job = await prisma.job.findUnique({
      where: { id: jobId },
      include: { skills: true },
    });
    if (!job) throw new NotFoundException("Job not found.");

    const { snapshot, activeProfileVersionId } = await this.profiles.toVerifiedSnapshot(userId);
    let primaryDoc = await prisma.document.findFirst({
      where: { userId, isPrimary: true, status: { not: "DELETED" } },
      orderBy: { createdAt: "desc" },
    });

    if (!primaryDoc) {
      primaryDoc = await prisma.document.findFirst({
        where: { userId, status: { not: "DELETED" } },
        orderBy: { createdAt: "desc" },
      });
    }

    if (!primaryDoc) {
      throw new BadRequestException(
        "No resume document found in your profile. Please upload a .docx resume on /profile first."
      );
    }

    if (!primaryDoc.mimeType.includes("wordprocessingml")) {
      const docxFallback = await prisma.document.findFirst({
        where: {
          userId,
          status: { not: "DELETED" },
          mimeType: { contains: "wordprocessingml" },
        },
        orderBy: { createdAt: "desc" },
      });
      if (docxFallback) {
        primaryDoc = docxFallback;
      } else {
        throw new BadRequestException(
          `Your uploaded resume "${primaryDoc.filename}" is a PDF. In-place layout preservation only works with .docx files (PDFs cannot be edited without altering layout, and silent template replacement is disabled). Please upload a .docx version of your resume on /profile.`
        );
      }
    }

    const originalBuf = await this.storage.getObject(primaryDoc.storageKey);
    const structure = await parseDocxStructure(originalBuf);

    const jdAnalysis = analyzeJobDescription({
      title: job.title,
      company: job.company,
      description: job.description,
      requiredSkills: job.skills
        .filter((s) => s.requirementType === "REQUIRED")
        .map((s) => s.skillName),
      preferredSkills: job.skills
        .filter((s) => s.requirementType === "PREFERRED")
        .map((s) => s.skillName),
    });

    const evidenceItems = mapCandidateEvidence(snapshot, jdAnalysis);
    const rawProposals = this.buildSectionAwareProposals({
      structure,
      jdAnalysis,
      evidenceItems,
    });

    const latestPrevious = await prisma.resumeVersion.findFirst({
      where: { userId, jobId },
      orderBy: { versionNumber: "desc" },
    });
    const prevSc = (latestPrevious?.structuredContent ?? {}) as Record<string, any>;
    const prevRejectedKeys = new Set<string>(
      (Array.isArray(prevSc.proposals) ? prevSc.proposals : [])
        .filter((p: any) => p?.approvalStatus === "REJECTED")
        .map((p: any) => `${p.paragraphId}::${p.suggestedText}`)
    );

    // Ensure previously rejected proposals never reappear as PENDING on regeneration
    const proposals = rawProposals.map((p) =>
      prevRejectedKeys.has(`${p.paragraphId}::${p.suggestedText}`)
        ? { ...p, approvalStatus: "REJECTED" as const }
        : p
    );

    // Apply only accepted/edited proposals initially (0 until user reviews & accepts)
    const applied = await applyProposalEditsToDocx(originalBuf, proposals);
    const integrity = await validateTailoredDocxIntegrity(originalBuf, applied.buffer);

    const existingCount = await prisma.resumeVersion.count({
      where: { userId, jobId },
    });

    const docxKey = `users/${userId}/resumes/${jobId}/v${existingCount + 1}-${randomUUID()}.docx`;
    await this.storage.putObject(docxKey, applied.buffer);

    let pdfKey: string | null = null;
    let pdfSha256: string | null = null;
    const pdfRender = await renderDocxToPdf(applied.buffer);
    if (pdfRender.rendered && pdfRender.pdfBuffer) {
      pdfKey = docxKey.replace(/\.docx$/, ".pdf");
      pdfSha256 = createHash("sha256").update(pdfRender.pdfBuffer).digest("hex");
      await this.storage.putObject(pdfKey, pdfRender.pdfBuffer);
    }

    const missingSkills = evidenceItems
      .filter((e) => e.strength === "MISSING")
      .map((e) => e.term);

    const structuredContent = {
      fullName: snapshot.fullName,
      headline: snapshot.headline,
      downloadFilename: buildTailoredResumeFilename(snapshot.fullName, job.title, "docx"),
      jdAnalysis,
      evidenceItems,
      proposals,
      structureSummary: {
        sections: structure.sections,
        inventory: structure.inventory,
      },
    };

    const created = await prisma.resumeVersion.create({
      data: {
        userId,
        jobId,
        profileVersionId: activeProfileVersionId,
        sourceDocumentId: primaryDoc.id,
        sourceDocChecksum: primaryDoc.checksumSha256,
        parentVersionId: latestPrevious?.id ?? null,
        changeSummary: latestPrevious
          ? `Regenerated from v${latestPrevious.versionNumber} (${proposals.length} proposals)`
          : `Initial tailored draft (${proposals.length} proposals)`,
        versionNumber: existingCount + 1,
        aiProvider: "hybrid-nlp-evidence",
        aiModel: "taxonomy-v1",
        promptVersion: "v2.0",
        structuredContent: structuredContent as object,
        changeReport: {
          verifiedSkills: evidenceItems
            .filter((e) => e.verificationStatus === "VERIFIED")
            .map((e) => e.term),
          partiallySupportedSkills: evidenceItems
            .filter((e) => e.verificationStatus === "PARTIALLY_SUPPORTED")
            .map((e) => e.term),
          suggestedNeedsConfirmation: evidenceItems
            .filter((e) => e.verificationStatus === "NEEDS_CONFIRMATION")
            .map((e) => e.term),
          missingRequirements: evidenceItems
            .filter((e) => e.verificationStatus === "MISSING")
            .map((e) => e.term),
          keywordsEmphasized: evidenceItems
            .filter((e) => e.verificationStatus === "VERIFIED")
            .map((e) => e.term),
          rejectedClaims: [],
          proposalsCount: proposals.length,
        } as object,
        layoutMode: "OOXML_PRESERVED",
        layoutReport: integrity as object,
        generatedDocxKey: docxKey,
        generatedDocxSha256: applied.sha256,
        generatedPdfKey: pdfKey,
        generatedPdfSha256: pdfSha256,
      },
      include: { changes: true, job: { include: { sources: true } } },
    });

    await this.audit.record({
      userId,
      action: "RESUME_PROPOSALS_GENERATED",
      resourceType: "ResumeVersion",
      resourceId: created.id,
      metadata: { jobId, proposalsCount: proposals.length },
    });

    return created;
  }

  async updateProposalDecision(
    userId: string,
    resumeVersionId: string,
    proposalId: string,
    body: {
      approvalStatus: "PENDING" | "ACCEPTED" | "REJECTED" | "EDITED";
      userEditedText?: string;
    }
  ) {
    const existing = await this.getOwnedVersion(userId, resumeVersionId);
    if (!existing.sourceDocument) {
      throw new BadRequestException("Original DOCX source document is missing.");
    }

    const sc = (existing.structuredContent ?? {}) as Record<string, any>;
    const proposals: EditProposal[] = Array.isArray(sc.proposals) ? sc.proposals : [];
    const target = proposals.find((p) => p.proposalId === proposalId);
    if (!target) {
      throw new NotFoundException(`Proposal "${proposalId}" not found.`);
    }

    const isAccepting = body.approvalStatus === "ACCEPTED" || body.approvalStatus === "EDITED";
    if (isAccepting) {
      const duplicateAccepted = proposals.find(
        (p) =>
          p.proposalId !== proposalId &&
          p.paragraphId === target.paragraphId &&
          (p.approvalStatus === "ACCEPTED" || p.approvalStatus === "EDITED")
      );
      if (duplicateAccepted) {
        throw new BadRequestException(
          `Another proposal ("${duplicateAccepted.proposalId}") is already accepted for this paragraph. Reject it first to prevent duplicate edits.`
        );
      }
    }

    const updatedProposals = proposals.map((p) =>
      p.proposalId === proposalId
        ? {
            ...p,
            approvalStatus: body.approvalStatus,
            ...(body.userEditedText !== undefined ? { userEditedText: body.userEditedText } : {}),
          }
        : p
    );

    const originalBuf = await this.storage.getObject(existing.sourceDocument.storageKey);
    const applied = await applyProposalEditsToDocx(originalBuf, updatedProposals);
    const integrity = await validateTailoredDocxIntegrity(originalBuf, applied.buffer);

    if (!integrity.valid) {
      throw new BadRequestException(
        `Document integrity validation failed: ${integrity.issues.join(" ")}`
      );
    }

    const docxKey =
      existing.generatedDocxKey ||
      `users/${userId}/resumes/${existing.jobId ?? existing.tailoringSessionId ?? "custom"}/v${existing.versionNumber}-${randomUUID()}.docx`;
    await this.storage.putObject(docxKey, applied.buffer);

    let pdfKey = existing.generatedPdfKey;
    let pdfSha256 = existing.generatedPdfSha256;
    const pdfRender = await renderDocxToPdf(applied.buffer);
    if (pdfRender.rendered && pdfRender.pdfBuffer) {
      pdfKey = docxKey.replace(/\.docx$/, ".pdf");
      pdfSha256 = createHash("sha256").update(pdfRender.pdfBuffer).digest("hex");
      await this.storage.putObject(pdfKey, pdfRender.pdfBuffer);
    }

    await prisma.applicationApproval.updateMany({
      where: { resumeVersionId: existing.id, isValid: true },
      data: { isValid: false, invalidatedAt: new Date() },
    });

    return prisma.resumeVersion.update({
      where: { id: existing.id },
      data: {
        structuredContent: { ...sc, proposals: updatedProposals } as object,
        layoutReport: integrity as object,
        generatedDocxKey: docxKey,
        generatedDocxSha256: applied.sha256,
        generatedPdfKey: pdfKey,
        generatedPdfSha256: pdfSha256,
      },
      include: { changes: true, job: { include: { sources: true } } },
    });
  }

  async listResumeVersions(userId: string) {
    return prisma.resumeVersion.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      include: { job: { include: { sources: true } }, changes: true },
    });
  }

  async getOwnedVersion(userId: string, resumeVersionId: string) {
    const version = await prisma.resumeVersion.findFirst({
      where: { id: resumeVersionId, userId },
      include: {
        job: { include: { sources: true } },
        changes: true,
        sourceDocument: true,
        user: { select: { fullName: true } },
      },
    });
    if (!version) throw new NotFoundException("Resume version not found.");
    return version;
  }

  async downloadVersion(userId: string, resumeVersionId: string, format: "docx" | "pdf" = "docx") {
    const version = await this.getOwnedVersion(userId, resumeVersionId);
    const sc = (version.structuredContent ?? {}) as Record<string, any>;
    const fullName = sc.fullName ?? version.user?.fullName ?? "Candidate";
    const jobTitle = version.job?.title ?? sc.customJobTitle ?? "Tailored";

    if (format === "pdf") {
      if (version.generatedPdfKey) {
        const rawPdf = await this.storage.getObject(version.generatedPdfKey);
        const cleaned = await removeTrailingBlankPdfPages(rawPdf).catch(() => null);
        return {
          buffer: cleaned?.pdfBuffer ?? rawPdf,
          filename: buildTailoredResumeFilename(fullName, jobTitle, "pdf"),
          mimeType: "application/pdf",
        };
      }
      if (version.generatedDocxKey) {
        const docxBuf = await this.storage.getObject(version.generatedDocxKey);
        const rendered = await renderDocxToPdf(docxBuf);
        if (rendered.rendered && rendered.pdfBuffer) {
          return {
            buffer: rendered.pdfBuffer,
            filename: buildTailoredResumeFilename(fullName, jobTitle, "pdf"),
            mimeType: "application/pdf",
          };
        }
      }
    }

    if (!version.generatedDocxKey) {
      throw new NotFoundException("Tailored DOCX file is not available.");
    }

    const buffer = await this.storage.getObject(version.generatedDocxKey);
    return {
      buffer,
      filename: buildTailoredResumeFilename(fullName, jobTitle, "docx"),
      mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    };
  }

  async compareVersions(userId: string, versionAId: string, versionBId: string) {
    const [a, b] = await Promise.all([
      this.getOwnedVersion(userId, versionAId),
      this.getOwnedVersion(userId, versionBId),
    ]);

    const aProps: EditProposal[] = Array.isArray((a.structuredContent as any)?.proposals)
      ? (a.structuredContent as any).proposals
      : [];
    const bProps: EditProposal[] = Array.isArray((b.structuredContent as any)?.proposals)
      ? (b.structuredContent as any).proposals
      : [];

    return {
      versionA: {
        id: a.id,
        versionNumber: a.versionNumber,
        createdAt: a.createdAt,
        docxSha256: a.generatedDocxSha256,
        acceptedCount: aProps.filter((p) => p.approvalStatus === "ACCEPTED" || p.approvalStatus === "EDITED").length,
        rejectedCount: aProps.filter((p) => p.approvalStatus === "REJECTED").length,
      },
      versionB: {
        id: b.id,
        versionNumber: b.versionNumber,
        createdAt: b.createdAt,
        docxSha256: b.generatedDocxSha256,
        acceptedCount: bProps.filter((p) => p.approvalStatus === "ACCEPTED" || p.approvalStatus === "EDITED").length,
        rejectedCount: bProps.filter((p) => p.approvalStatus === "REJECTED").length,
      },
      sameDocxContent: a.generatedDocxSha256 === b.generatedDocxSha256,
    };
  }

  async restoreVersion(userId: string, resumeVersionId: string) {
    const target = await this.getOwnedVersion(userId, resumeVersionId);
    const existingCount = await prisma.resumeVersion.count({
      where: target.jobId
        ? { userId, jobId: target.jobId }
        : { userId, tailoringSessionId: target.tailoringSessionId },
    });

    const restored = await prisma.resumeVersion.create({
      data: {
        userId,
        jobId: target.jobId,
        tailoringSessionId: target.tailoringSessionId,
        profileVersionId: target.profileVersionId,
        sourceDocumentId: target.sourceDocumentId,
        sourceDocChecksum: target.sourceDocChecksum,
        parentVersionId: target.id,
        changeSummary: `Restored from v${target.versionNumber}`,
        versionNumber: existingCount + 1,
        aiProvider: target.aiProvider,
        aiModel: target.aiModel,
        promptVersion: target.promptVersion,
        structuredContent: target.structuredContent as object,
        changeReport: target.changeReport as object,
        layoutMode: target.layoutMode,
        layoutReport: target.layoutReport as object,
        generatedDocxKey: target.generatedDocxKey,
        generatedDocxSha256: target.generatedDocxSha256,
        generatedPdfKey: target.generatedPdfKey,
        generatedPdfSha256: target.generatedPdfSha256,
      },
      include: { changes: true, job: { include: { sources: true } } },
    });

    await this.audit.record({
      userId,
      action: "RESUME_VERSION_RESTORED",
      resourceType: "ResumeVersion",
      resourceId: restored.id,
      metadata: { restoredFromId: target.id, versionNumber: restored.versionNumber },
    });

    return restored;
  }

  async extractJdFromFile(buffer: Buffer, filename: string) {
    const lower = filename.toLowerCase();
    if (lower.endsWith(".txt") || lower.endsWith(".md")) {
      const text = buffer.toString("utf8").trim();
      if (text.length < 30) {
        throw new BadRequestException("Job description file is too short or empty.");
      }
      return { jdText: text, filename };
    }

    const validation = await validateUploadedResume(buffer, filename);
    if (!validation.valid) {
      throw new BadRequestException(validation.error ?? "Unsupported job description file format.");
    }

    const extracted = validation.detectedMime?.includes("wordprocessingml")
      ? await extractTextFromDocx(buffer)
      : await extractTextFromPdf(buffer);
    const text = extracted.rawText.trim();
    if (text.length < 30) {
      throw new BadRequestException(
        "Could not extract meaningful job description text from the uploaded file."
      );
    }
    return { jdText: text, filename };
  }

  async analyzeIndependentJd(
    userId: string,
    input: { jdText: string; jobTitle?: string; companyName?: string; location?: string }
  ) {
    const jdText = (input.jdText ?? "").trim();
    if (jdText.length < 30) {
      throw new BadRequestException(
        "Please provide at least 30 characters for the job description."
      );
    }

    const title = input.jobTitle?.trim() || "Target Role";
    const company = input.companyName?.trim() || "Target Company";
    const { snapshot, activeProfileVersionId } = await this.profiles.toVerifiedSnapshot(userId);

    const jdAnalysis = analyzeJobDescription({
      title,
      company,
      description: jdText,
    });
    const evidenceItems = mapCandidateEvidence(snapshot, jdAnalysis);

    const matchExplanation = evaluateJobMatch(snapshot, {
      id: "independent-preview",
      title,
      company,
      description: jdText,
      requiredSkills: jdAnalysis.mustHaveSkills,
      preferredSkills: jdAnalysis.preferredSkills,
      responsibilities: jdAnalysis.responsibilities,
      experienceMinYears: null,
      experienceMaxYears: null,
      countryCode: input.location?.toLowerCase().includes("india") ? "IN" : null,
      city: input.location?.trim() || null,
      workMode: "UNKNOWN",
      employmentType: "FULL_TIME",
      educationRequirements: jdAnalysis.qualifications,
      isAvailable: true,
    });

    const comparisonReport = {
      matchedSkills: evidenceItems
        .filter((e) => e.verificationStatus === "VERIFIED")
        .map((e) => ({ term: e.term, evidence: e.evidenceSnippets })),
      partiallyMatchedSkills: evidenceItems
        .filter((e) => e.verificationStatus === "PARTIALLY_SUPPORTED")
        .map((e) => ({ term: e.term, evidence: e.evidenceSnippets })),
      unverifiedSkills: evidenceItems
        .filter((e) => e.verificationStatus === "NEEDS_CONFIRMATION")
        .map((e) => ({ term: e.term, evidence: e.evidenceSnippets })),
      missingSkills: evidenceItems
        .filter((e) => e.verificationStatus === "MISSING")
        .map((e) => e.term),
      experienceAlignment: matchExplanation.experienceCompatibility,
      educationAlignment: snapshot.education.map((ed) => `${ed.qualification} — ${ed.institution}`),
      relevantProjects: snapshot.projects.map((p) => ({
        name: p.name,
        technologies: p.technologies,
      })),
      matchScore: matchExplanation.overallScore,
      eligibilityDecision: matchExplanation.eligibilityDecision,
      disclaimer: matchExplanation.disclaimer,
    };

    return {
      activeProfileVersionId,
      jdAnalysis,
      evidenceItems,
      comparisonReport,
      matchExplanation,
    };
  }

  async createIndependentTailoredResume(
    userId: string,
    input: {
      jdText: string;
      jobTitle?: string;
      companyName?: string;
      location?: string;
      sourceDocumentId?: string;
    }
  ) {
    const analysis = await this.analyzeIndependentJd(userId, input);
    const title = input.jobTitle?.trim() || "Target Role";
    const company = input.companyName?.trim() || "Target Company";

    let primaryDoc = input.sourceDocumentId
      ? await prisma.document.findFirst({
          where: { id: input.sourceDocumentId, userId, status: { not: "DELETED" } },
        })
      : await prisma.document.findFirst({
          where: { userId, isPrimary: true, status: { not: "DELETED" } },
          orderBy: { createdAt: "desc" },
        });

    if (!primaryDoc) {
      primaryDoc = await prisma.document.findFirst({
        where: { userId, status: { not: "DELETED" }, mimeType: { contains: "wordprocessingml" } },
        orderBy: { createdAt: "desc" },
      });
    }

    if (!primaryDoc) {
      throw new BadRequestException(
        "No .docx resume found. Please upload a .docx resume first for layout-preserving tailoring."
      );
    }
    if (!primaryDoc.mimeType.includes("wordprocessingml")) {
      throw new BadRequestException(
        `Uploaded file "${primaryDoc.filename}" is not a .docx document. Please upload a .docx resume for layout-preserving tailoring.`
      );
    }

    const originalBuf = await this.storage.getObject(primaryDoc.storageKey);
    const structure = await parseDocxStructure(originalBuf);
    const proposals = this.buildSectionAwareProposals({
      structure,
      jdAnalysis: analysis.jdAnalysis,
      evidenceItems: analysis.evidenceItems,
    });

    const applied = await applyProposalEditsToDocx(originalBuf, proposals);
    const integrity = await validateTailoredDocxIntegrity(originalBuf, applied.buffer);

    const session = await prisma.tailoringSession.create({
      data: {
        userId,
        sourceDocumentId: primaryDoc.id,
        jobTitle: input.jobTitle?.trim() || null,
        companyName: input.companyName?.trim() || null,
        location: input.location?.trim() || null,
        jdText: input.jdText.trim(),
        jdAnalysis: analysis.jdAnalysis as object,
        comparisonReport: analysis.comparisonReport as object,
      },
    });

    const existingCount = await prisma.resumeVersion.count({
      where: { userId, tailoringSessionId: session.id },
    });
    const docxKey = `users/${userId}/resumes/session-${session.id}/v${existingCount + 1}-${randomUUID()}.docx`;
    await this.storage.putObject(docxKey, applied.buffer);

    let pdfKey: string | null = null;
    let pdfSha256: string | null = null;
    const pdfRender = await renderDocxToPdf(applied.buffer);
    if (pdfRender.rendered && pdfRender.pdfBuffer) {
      pdfKey = docxKey.replace(/\.docx$/, ".pdf");
      pdfSha256 = createHash("sha256").update(pdfRender.pdfBuffer).digest("hex");
      await this.storage.putObject(pdfKey, pdfRender.pdfBuffer);
    }

    const { snapshot } = await this.profiles.toVerifiedSnapshot(userId);
    const version = await prisma.resumeVersion.create({
      data: {
        userId,
        jobId: null,
        tailoringSessionId: session.id,
        profileVersionId: analysis.activeProfileVersionId,
        sourceDocumentId: primaryDoc.id,
        sourceDocChecksum: primaryDoc.checksumSha256,
        changeSummary: `Independent tailoring for ${title} (${proposals.length} proposals)`,
        versionNumber: existingCount + 1,
        aiProvider: "hybrid-nlp-evidence",
        aiModel: "taxonomy-v1",
        promptVersion: "v2.1",
        structuredContent: {
          fullName: snapshot.fullName,
          headline: snapshot.headline,
          customJobTitle: title,
          customCompany: company,
          downloadFilename: buildTailoredResumeFilename(snapshot.fullName, title, "docx"),
          jdAnalysis: analysis.jdAnalysis,
          evidenceItems: analysis.evidenceItems,
          proposals,
          structureSummary: {
            sections: structure.sections,
            inventory: structure.inventory,
          },
        } as object,
        changeReport: {
          verifiedSkills: analysis.comparisonReport.matchedSkills.map((m) => m.term),
          partiallySupportedSkills: analysis.comparisonReport.partiallyMatchedSkills.map(
            (m) => m.term
          ),
          suggestedNeedsConfirmation: analysis.comparisonReport.unverifiedSkills.map(
            (m) => m.term
          ),
          missingRequirements: analysis.comparisonReport.missingSkills,
          proposalsCount: proposals.length,
        } as object,
        layoutMode: "OOXML_PRESERVED",
        layoutReport: integrity as object,
        generatedDocxKey: docxKey,
        generatedDocxSha256: applied.sha256,
        generatedPdfKey: pdfKey,
        generatedPdfSha256: pdfSha256,
      },
      include: { changes: true },
    });

    await this.audit.record({
      userId,
      action: "INDEPENDENT_TAILORING_CREATED",
      resourceType: "TailoringSession",
      resourceId: session.id,
      metadata: { resumeVersionId: version.id, proposalsCount: proposals.length },
    });

    return {
      session,
      resumeVersion: version,
      comparisonReport: analysis.comparisonReport,
    };
  }

  async listTailoringSessions(userId: string) {
    return prisma.tailoringSession.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      include: {
        versions: {
          orderBy: { versionNumber: "desc" },
          select: {
            id: true,
            versionNumber: true,
            changeSummary: true,
            generatedDocxSha256: true,
            createdAt: true,
          },
        },
      },
    });
  }

  async getTailoringSession(userId: string, sessionId: string) {
    const session = await prisma.tailoringSession.findFirst({
      where: { id: sessionId, userId },
      include: {
        versions: { orderBy: { versionNumber: "desc" } },
      },
    });
    if (!session) throw new NotFoundException("Tailoring session not found.");
    return session;
  }

  async deleteVersion(userId: string, resumeVersionId: string) {
    const version = await this.getOwnedVersion(userId, resumeVersionId);
    const [linkedApps, childVersions] = await Promise.all([
      prisma.application.count({ where: { resumeVersionId: version.id } }),
      prisma.resumeVersion.count({ where: { parentVersionId: version.id } }),
    ]);

    if (version.isApproved || linkedApps > 0 || childVersions > 0) {
      throw new ConflictException(
        "Approved, application-linked, or parent-lineage resume versions are immutable and cannot be deleted."
      );
    }

    if (version.generatedDocxKey) {
      await this.storage.deleteObject(version.generatedDocxKey);
    }
    if (version.generatedPdfKey) {
      await this.storage.deleteObject(version.generatedPdfKey);
    }
    await prisma.resumeVersion.delete({ where: { id: version.id } });
    return { deleted: true };
  }
}
