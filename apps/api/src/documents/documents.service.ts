import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { wrapUntrustedContent } from "@repo/ai";
import {
  normalizeSkillName,
  ResumeExtractionResult,
  ResumeExtractionResultSchema,
} from "@repo/contracts";
import { prisma } from "@repo/database";
import {
  extractProfileHeuristic,
  extractTextFromDocx,
  extractTextFromPdf,
  validateUploadedResume,
} from "@repo/document";
import { AIGatewayService } from "../ai/ai-gateway.service";
import { AuditService } from "../common/audit.service";
import { QueueService } from "../common/queue.service";
import { PrivateStorageService } from "../common/storage.service";
import { ProfilesService } from "../profiles/profiles.service";

@Injectable()
export class DocumentsService {
  constructor(
    @Inject(PrivateStorageService) private readonly storage: PrivateStorageService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(QueueService) private readonly queue: QueueService,
    @Inject(AIGatewayService) private readonly ai: AIGatewayService,
    @Inject(ProfilesService) private readonly profiles: ProfilesService
  ) {}

  async uploadDocument(
    userId: string,
    file: Express.Multer.File,
    idempotencyKey?: string,
    isPrimary = true
  ) {
    if (!file) {
      throw new BadRequestException("No file uploaded.");
    }

    if (idempotencyKey) {
      const existingByKey = await prisma.document.findFirst({
        where: { userId, idempotencyKey, status: { not: "DELETED" } },
      });
      if (existingByKey) {
        return existingByKey;
      }
    }

    const maxSizeMb = Number(process.env.MAX_UPLOAD_SIZE_MB ?? "10");
    const validation = await validateUploadedResume(file.buffer, file.originalname, maxSizeMb);
    if (!validation.valid || !validation.detectedMime) {
      throw new BadRequestException(validation.error ?? "Invalid file upload.");
    }

    const storageKey = `users/${userId}/originals/${randomUUID()}-${file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
    await this.storage.putObject(storageKey, file.buffer);

    if (isPrimary) {
      await prisma.document.updateMany({
        where: { userId, isPrimary: true },
        data: { isPrimary: false },
      });
    }

    const doc = await prisma.document.create({
      data: {
        userId,
        storageKey,
        idempotencyKey: idempotencyKey || null,
        filename: file.originalname,
        mimeType: validation.detectedMime,
        sizeBytes: validation.sizeBytes,
        checksumSha256: validation.checksumSha256,
        isOriginalResume: true,
        isPrimary,
        status: "SCANNED_CLEAN",
      },
    });

    await this.audit.record({
      userId,
      action: "DOCUMENT_UPLOADED",
      resourceType: "Document",
      resourceId: doc.id,
      metadata: {
        filename: doc.filename,
        checksumSha256: doc.checksumSha256,
        sizeBytes: doc.sizeBytes,
      },
    });

    await this.queue.enqueue("document-processing", "scan-and-prepare", {
      documentId: doc.id,
      userId,
    });

    return doc;
  }

  async listDocuments(userId: string) {
    return prisma.document.findMany({
      where: { userId, status: { not: "DELETED" } },
      orderBy: { createdAt: "desc" },
      include: {
        extractions: { orderBy: { createdAt: "desc" }, take: 1 },
      },
    });
  }

  async getOwnedDocument(userId: string, documentId: string) {
    const doc = await prisma.document.findFirst({
      where: { id: documentId, userId, status: { not: "DELETED" } },
      include: {
        extractions: { orderBy: { createdAt: "desc" }, take: 1 },
      },
    });
    if (!doc) {
      throw new NotFoundException("Document not found.");
    }
    return doc;
  }

  async downloadDocument(userId: string, documentId: string) {
    const doc = await this.getOwnedDocument(userId, documentId);
    const buffer = await this.storage.getObject(doc.storageKey);
    await this.audit.record({
      userId,
      action: "DOCUMENT_DOWNLOADED",
      resourceType: "Document",
      resourceId: doc.id,
    });
    return { doc, buffer };
  }

  async extractDocument(userId: string, documentId: string) {
    const doc = await this.getOwnedDocument(userId, documentId);

    // Reuse confirmed extraction if already verified; otherwise run fresh extraction
    const existing = await prisma.documentExtraction.findFirst({
      where: { documentId: doc.id, status: "CONFIRMED" },
      orderBy: { createdAt: "desc" },
    });
    if (existing) {
      return existing;
    }

    const buffer = await this.storage.getObject(doc.storageKey);
    const extractedText = doc.mimeType.includes("pdf")
      ? await extractTextFromPdf(buffer)
      : await extractTextFromDocx(buffer);

    if (extractedText.needsOcr) {
      await prisma.document.update({
        where: { id: doc.id },
        data: { status: "FAILED", errorMessage: "Scanned PDF detected; OCR fallback required." },
      });
      throw new BadRequestException(
        "This PDF appears to be scanned/image-only and requires OCR or a text-based PDF/DOCX."
      );
    }

    let structured: ResumeExtractionResult;
    let aiProvider = "deterministic-heuristic";
    let aiModel = "local-parser";

    if (this.ai.isGeminiConfigured) {
      try {
        const aiRes = await this.ai.router.generateStructured({
          userId,
          task: "resume_extraction",
          promptVersion: "v1.1",
          system:
            "You extract structured candidate profile facts strictly from the provided untrusted resume text. Map Objective/Career Objective/About Me/Profile sections into 'summary'. Never invent facts, dates, or skills. Output valid JSON matching the schema.",
          prompt: `Extract resume fields into JSON with keys: fullName, headline, summary (extract from Summary, Objective, Career Objective, Profile, or About section), currentCity, currentCountry (ISO-2), totalExperienceYears, isFresher, skills (name, category, confidence, evidenceSnippet), experiences (employer, title, location, startDate, endDate, isCurrent, isInternship, bullets, confidence), education (institution, qualification, fieldOfStudy, dates, confidence), projects (name, description, technologies, confidence), certifications (name, issuer, issueDate, confidence), links (githubUrl, linkedinUrl, portfolioUrl), confidenceNotes.\n\n${wrapUntrustedContent("resume", extractedText.rawText)}`,
          schema: ResumeExtractionResultSchema,
        });
        structured = aiRes.data;
        aiProvider = aiRes.provider;
        aiModel = aiRes.model;
      } catch {
        structured = extractProfileHeuristic(
          extractedText.rawText,
          extractedText.extractedLinks ?? []
        );
      }
    } else {
      structured = extractProfileHeuristic(
        extractedText.rawText,
        extractedText.extractedLinks ?? []
      );
    }

    const extraction = await prisma.documentExtraction.create({
      data: {
        documentId: doc.id,
        rawText: extractedText.rawText,
        extractedData: structured as object,
        confidence: structured.confidenceNotes[0]?.confidence ?? 0.8,
        aiProvider,
        aiModel,
        status: "PENDING_REVIEW",
      },
    });

    await prisma.document.update({
      where: { id: doc.id },
      data: { status: "EXTRACTED" },
    });

    return extraction;
  }

  async confirmExtraction(
    userId: string,
    documentId: string,
    confirmedData: ResumeExtractionResult
  ) {
    const doc = await this.getOwnedDocument(userId, documentId);
    const validated = ResumeExtractionResultSchema.parse(confirmedData);
    const profile = await this.profiles.getOrCreateProfile(userId);

    if (validated.fullName?.trim()) {
      await prisma.user.update({
        where: { id: userId },
        data: { fullName: validated.fullName.trim() },
      });
    }

    await prisma.candidateProfile.update({
      where: { id: profile.id },
      data: {
        headline: validated.headline ?? profile.headline,
        summary: validated.summary ?? profile.summary,
        currentCity: validated.currentCity ?? profile.currentCity,
        currentCountry: validated.currentCountry ?? profile.currentCountry,
        totalExperienceYears: validated.totalExperienceYears ?? profile.totalExperienceYears,
        isFresher: validated.isFresher ?? profile.isFresher,
        targetLocations:
          validated.currentCity && !profile.targetLocations.includes(validated.currentCity)
            ? [...profile.targetLocations, validated.currentCity]
            : profile.targetLocations,
        githubUrl: validated.links.githubUrl || profile.githubUrl,
        linkedinUrl: validated.links.linkedinUrl || profile.linkedinUrl,
        portfolioUrl: validated.links.portfolioUrl || profile.portfolioUrl,
      },
    });

    const existingSkillNorms = new Set(profile.skills.map((s) => s.normalizedName));
    for (const sk of validated.skills) {
      const norm = normalizeSkillName(sk.name);
      if (existingSkillNorms.has(norm)) continue;
      existingSkillNorms.add(norm);
      const ev = await prisma.evidence.create({
        data: {
          userId,
          documentId: doc.id,
          sourceLocation: "skills",
          snippet: sk.evidenceSnippet ?? sk.name,
          evidenceType: "RESUME_EXTRACTED",
        },
      });
      await prisma.profileSkill.create({
        data: {
          profileId: profile.id,
          name: sk.name,
          normalizedName: norm,
          category: sk.category,
          verified: true,
          provenance: "RESUME_EXTRACTED",
          evidenceIds: [ev.id],
        },
      });
    }

    const existingExpKeys = new Set(
      profile.experiences.map((e) => `${e.employer.toLowerCase()}|${e.title.toLowerCase()}`)
    );
    for (const exp of validated.experiences) {
      const key = `${exp.employer.toLowerCase()}|${exp.title.toLowerCase()}`;
      if (existingExpKeys.has(key)) continue;
      existingExpKeys.add(key);
      await prisma.experience.create({
        data: {
          profileId: profile.id,
          employer: exp.employer,
          title: exp.title,
          location: exp.location,
          startDate: exp.startDate,
          endDate: exp.endDate,
          isCurrent: exp.isCurrent,
          isInternship: exp.isInternship,
          verified: true,
          provenance: "RESUME_EXTRACTED",
          bullets: {
            create: exp.bullets.map((b, i) => ({ text: b, sortOrder: i })),
          },
        },
      });
    }

    const existingEduKeys = new Set(
      profile.education.map((ed) => `${ed.institution.toLowerCase()}|${ed.qualification.toLowerCase()}`)
    );
    for (const ed of validated.education) {
      const key = `${ed.institution.toLowerCase()}|${ed.qualification.toLowerCase()}`;
      if (existingEduKeys.has(key)) continue;
      existingEduKeys.add(key);
      await prisma.education.create({
        data: {
          profileId: profile.id,
          institution: ed.institution,
          qualification: ed.qualification,
          fieldOfStudy: ed.fieldOfStudy,
          dates: ed.dates,
          verified: true,
          provenance: "RESUME_EXTRACTED",
        },
      });
    }

    const existingProjKeys = new Set(profile.projects.map((p) => p.name.toLowerCase()));
    for (const proj of validated.projects) {
      if (existingProjKeys.has(proj.name.toLowerCase())) continue;
      existingProjKeys.add(proj.name.toLowerCase());
      await prisma.project.create({
        data: {
          profileId: profile.id,
          name: proj.name,
          description: proj.description,
          technologies: proj.technologies,
          verified: true,
          provenance: "RESUME_EXTRACTED",
        },
      });
    }

    const existingCertKeys = new Set(profile.certifications.map((c) => c.name.toLowerCase()));
    for (const cert of validated.certifications) {
      if (existingCertKeys.has(cert.name.toLowerCase())) continue;
      existingCertKeys.add(cert.name.toLowerCase());
      await prisma.certification.create({
        data: {
          profileId: profile.id,
          name: cert.name,
          issuer: cert.issuer,
          issueDate: cert.issueDate,
          verified: true,
          provenance: "RESUME_EXTRACTED",
        },
      });
    }

    await prisma.documentExtraction.updateMany({
      where: { documentId: doc.id },
      data: {
        status: "CONFIRMED",
        confirmedAt: new Date(),
        extractedData: validated as object,
      },
    });

    await this.profiles.createProfileVersion(userId);
    await this.audit.record({
      userId,
      action: "EXTRACTION_CONFIRMED",
      resourceType: "Document",
      resourceId: doc.id,
    });

    return this.profiles.getOrCreateProfile(userId);
  }

  async deleteDocument(userId: string, documentId: string) {
    const doc = await this.getOwnedDocument(userId, documentId);
    await this.storage.deleteObject(doc.storageKey);
    await prisma.document.update({
      where: { id: doc.id },
      data: { status: "DELETED", isPrimary: false },
    });

    if (doc.isPrimary) {
      const nextDoc = await prisma.document.findFirst({
        where: { userId, status: { not: "DELETED" } },
        orderBy: [{ createdAt: "desc" }],
      });
      if (nextDoc) {
        await prisma.document.update({
          where: { id: nextDoc.id },
          data: { isPrimary: true },
        });
      }
    }

    await this.audit.record({
      userId,
      action: "DOCUMENT_DELETED",
      resourceType: "Document",
      resourceId: doc.id,
    });
    return { deleted: true };
  }

  async setPrimaryDocument(userId: string, documentId: string) {
    const doc = await this.getOwnedDocument(userId, documentId);
    await prisma.document.updateMany({
      where: { userId, isPrimary: true },
      data: { isPrimary: false },
    });
    return prisma.document.update({
      where: { id: doc.id },
      data: { isPrimary: true },
    });
  }
}
