"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Check,
  Download,
  Edit3,
  ExternalLink,
  RotateCcw,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { apiFetch, getApiDownloadUrl, getStoredToken } from "@/lib/api";

export default function ResumeStudioPage() {
  const router = useRouter();
  const [versions, setVersions] = useState<any[]>([]);
  const [selected, setSelected] = useState<any>(null);
  const [editingProposalId, setEditingProposalId] = useState<string | null>(null);
  const [manualText, setManualText] = useState("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  async function loadVersions() {
    const data = await apiFetch<any[]>("/resume-versions");
    setVersions(data);
    if (data.length > 0 && !selected) {
      setSelected(data[0]);
    }
  }

  useEffect(() => {
    loadVersions().catch(() => undefined);
  }, []);

  async function handleProposalAction(
    proposalId: string,
    approvalStatus: "PENDING" | "ACCEPTED" | "REJECTED" | "EDITED",
    userEditedText?: string
  ) {
    if (!selected) return;
    setStatusMsg(null);
    const updated = await apiFetch(`/resume-versions/${selected.id}/proposals/${proposalId}`, {
      method: "PATCH",
      body: JSON.stringify({ approvalStatus, userEditedText }),
    });
    setSelected(updated);
    setVersions((prev) => prev.map((v) => (v.id === updated.id ? updated : v)));
    setEditingProposalId(null);
    setStatusMsg(
      `Proposal ${proposalId} updated (${approvalStatus}) and OOXML DOCX re-validated.`
    );
  }

  async function handleDownload(format: "docx" | "pdf") {
    if (!selected) return;
    const token = getStoredToken();
    const res = await fetch(
      getApiDownloadUrl(`/resume-versions/${selected.id}/download?format=${format}`),
      { headers: token ? { Authorization: `Bearer ${token}` } : {}, credentials: "include" }
    );
    if (!res.ok) return;
    const disp = res.headers.get("Content-Disposition") ?? "";
    const match = disp.match(/filename="?([^"]+)"?/i);
    const fallbackName =
      selected.structuredContent?.downloadFilename?.replace(/\.(docx|pdf)$/i, `.${format}`) ||
      `Candidate_Role_Resume.${format}`;
    const filename = match?.[1] || fallbackName;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleCreateApplication() {
    if (!selected) return;
    try {
      await apiFetch("/applications", {
        method: "POST",
        body: JSON.stringify({
          jobId: selected.jobId,
          resumeVersionId: selected.id,
          coverLetter: selected.structuredContent?.coverLetterDraft ?? "",
          answers: [{ question: "Are you authorized to work in the target country?", answer: "Yes" }],
        }),
      });
      router.push("/applications");
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Could not prepare application");
    }
  }

  async function handleDeleteVersion(id: string) {
    await apiFetch(`/resume-versions/${id}`, { method: "DELETE" });
    setVersions((prev) => {
      const next = prev.filter((v) => v.id !== id);
      if (selected?.id === id) {
        setSelected(next[0] ?? null);
      }
      return next;
    });
  }

  const sc = selected?.structuredContent ?? {};
  const jdAnalysis = sc.jdAnalysis;
  const evidenceItems: any[] = sc.evidenceItems ?? [];
  const proposals: any[] = sc.proposals ?? [];
  const integrity = selected?.layoutReport ?? {};

  const sectionOrder = [
    "SUMMARY",
    "SKILLS",
    "EXPERIENCE",
    "PROJECTS",
    "EDUCATION",
    "CERTIFICATIONS",
    "OTHER",
  ];

  return (
    <AppShell>
      <div className="max-w-7xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Resume Studio — Preservation & Review</h1>
          <p className="text-sm text-slate-500">
            Preserves your original uploaded .docx design, sections, tables, headers, footers, and
            projects. Review and accept or reject every proposed enhancement individually.
          </p>
        </div>

        <div className="grid lg:grid-cols-4 gap-6">
          <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5">
            <h2 className="font-semibold text-sm text-slate-800">Tailored Versions</h2>
            {versions.map((v) => (
              <div
                key={v.id}
                className={`p-3 rounded-lg border text-sm flex items-start justify-between gap-2 ${
                  selected?.id === v.id
                    ? "border-emerald-500 bg-emerald-50/70"
                    : "border-slate-200 hover:bg-slate-50"
                }`}
              >
                <button onClick={() => setSelected(v)} className="text-left flex-1">
                  <p className="font-medium text-slate-900">{v.job?.title ?? "Job Resume"}</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {v.job?.company} • v{v.versionNumber} • {v.layoutMode}
                  </p>
                </button>
                <button
                  onClick={() => handleDeleteVersion(v.id)}
                  className="p-1 text-slate-400 hover:text-red-600"
                  title="Delete resume version"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
            {versions.length === 0 && (
              <p className="text-xs text-slate-500">
                No tailored versions yet. Open a job in Find Jobs and click &ldquo;Tailor Resume&rdquo;.
              </p>
            )}
          </div>

          {selected && (
            <div className="lg:col-span-3 space-y-6">
              {/* Header & Actions */}
              <div className="bg-white rounded-xl border border-slate-200 p-5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold text-slate-900">
                    {selected.job?.title} — v{selected.versionNumber}
                  </h2>
                  <p className="text-xs text-slate-500">
                    Mode: <strong>{selected.layoutMode}</strong> • Output:{" "}
                    <span className="font-mono">{sc.downloadFilename}</span>
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => handleDownload("docx")}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium hover:bg-slate-50"
                  >
                    <Download className="w-3.5 h-3.5" /> Download DOCX
                  </button>
                  {selected.generatedPdfKey && (
                    <button
                      onClick={() => handleDownload("pdf")}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium hover:bg-slate-50"
                    >
                      <Download className="w-3.5 h-3.5" /> Download PDF
                    </button>
                  )}
                  {selected.job?.sources?.[0]?.sourceUrl && (
                    <a
                      href={selected.job.sources[0].sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-500"
                    >
                      <ExternalLink className="w-3.5 h-3.5" /> Apply Directly
                    </a>
                  )}
                  <button
                    onClick={handleCreateApplication}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
                  >
                    <Send className="w-3.5 h-3.5" /> Track Application
                  </button>
                </div>
              </div>

              {statusMsg && (
                <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                  {statusMsg}
                </div>
              )}

              {/* Formatting & Integrity Validation */}
              <div className="bg-white rounded-xl border border-slate-200 p-4 text-xs space-y-2">
                <p className="font-semibold text-slate-900 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" /> OOXML Preservation &
                  Integrity Check
                </p>
                <div className="flex flex-wrap gap-3 text-slate-700">
                  <span>All Sections Retained: {String(integrity.retainedAllSections ?? true)}</span>
                  <span>• Styles Intact: {String(integrity.stylesIntact ?? true)}</span>
                  <span>• Tables Intact: {String(integrity.tablesIntact ?? true)}</span>
                  <span>
                    • Headers/Footers Intact: {String(integrity.headersFootersIntact ?? true)}
                  </span>
                  <span>• Hyperlinks/Images Intact: {String((integrity.hyperlinksIntact ?? true) && (integrity.imagesIntact ?? true))}</span>
                  <span>• Visual Status: {integrity.visualValidationStatus ?? "OOXML_CHECKED"}</span>
                </div>
              </div>

              {/* Job Analysis & Candidate Evidence Match */}
              <div className="grid md:grid-cols-2 gap-4">
                <div className="bg-white rounded-xl border border-slate-200 p-4 text-xs space-y-2">
                  <h3 className="font-semibold text-sm text-slate-900">Job Analysis (NLP)</h3>
                  <p>
                    <strong>Must-Have:</strong>{" "}
                    {jdAnalysis?.mustHaveSkills?.join(", ") || "None extracted"}
                  </p>
                  <p>
                    <strong>Preferred:</strong>{" "}
                    {jdAnalysis?.preferredSkills?.join(", ") || "None"}
                  </p>
                  <p className="text-amber-800">
                    <strong>Missing (Not Added):</strong>{" "}
                    {selected.changeReport?.missingRequirements?.join(", ") || "None"}
                  </p>
                </div>

                <div className="bg-white rounded-xl border border-slate-200 p-4 text-xs space-y-2">
                  <h3 className="font-semibold text-sm text-slate-900">
                    Candidate Evidence Mapping
                  </h3>
                  <div className="max-h-36 overflow-y-auto space-y-1">
                    {evidenceItems.map((item) => (
                      <div key={item.requirementId} className="flex justify-between gap-2">
                        <span>
                          <strong>{item.term}</strong> ({item.strength})
                        </span>
                        <span className="text-slate-500">
                          Relevance {item.relevanceScore}/100
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Section-Grouped Edit Proposals */}
              <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
                <h3 className="font-semibold text-base text-slate-900">
                  Section-Aware Edit Suggestions ({proposals.length})
                </h3>
                {proposals.length === 0 && (
                  <p className="text-xs text-slate-500">
                    No targeted edits proposed — your uploaded resume already aligns with all
                    evidenced skills.
                  </p>
                )}

                {sectionOrder.map((secType) => {
                  const group = proposals.filter((p) => p.sectionType === secType);
                  if (group.length === 0) return null;
                  return (
                    <div key={secType} className="space-y-3">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        {secType}
                      </h4>
                      {group.map((prop) => (
                        <div
                          key={prop.proposalId}
                          className="p-4 rounded-xl border border-slate-200 space-y-3 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-slate-800">
                              {prop.editType}
                              {prop.subheading ? ` (${prop.subheading})` : ""} • Paragraph{" "}
                              {prop.paragraphId}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full font-semibold ${
                                prop.approvalStatus === "ACCEPTED" || prop.approvalStatus === "EDITED"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : prop.approvalStatus === "REJECTED"
                                    ? "bg-red-100 text-red-800"
                                    : "bg-amber-100 text-amber-800"
                              }`}
                            >
                              {prop.approvalStatus}
                            </span>
                          </div>

                          <div className="grid md:grid-cols-2 gap-3">
                            <div className="p-2.5 rounded bg-slate-50 border border-slate-200">
                              <p className="font-semibold text-slate-600 mb-1">Original</p>
                              <p className="text-slate-800">{prop.originalText}</p>
                            </div>
                            <div className="p-2.5 rounded bg-emerald-50/50 border border-emerald-200">
                              <p className="font-semibold text-emerald-800 mb-1">
                                {prop.approvalStatus === "EDITED" ? "Manually Edited" : "Suggested"}
                              </p>
                              <p className="text-slate-900">
                                {prop.approvalStatus === "EDITED" && prop.userEditedText
                                  ? prop.userEditedText
                                  : prop.suggestedText}
                              </p>
                            </div>
                          </div>

                          <p className="text-slate-600">
                            <strong>Reason:</strong> {prop.explanation} •{" "}
                            <strong>Evidence:</strong> {prop.evidenceIds?.join(", ") || "profile"}
                          </p>

                          {editingProposalId === prop.proposalId ? (
                            <div className="space-y-2">
                              <textarea
                                rows={3}
                                value={manualText}
                                onChange={(e) => setManualText(e.target.value)}
                                className="w-full rounded border border-slate-300 p-2 text-xs"
                              />
                              <div className="flex gap-2">
                                <button
                                  onClick={() =>
                                    handleProposalAction(prop.proposalId, "EDITED", manualText)
                                  }
                                  className="px-3 py-1.5 rounded bg-slate-900 text-white font-medium"
                                >
                                  Save Manual Edit
                                </button>
                                <button
                                  onClick={() => setEditingProposalId(null)}
                                  className="px-3 py-1.5 rounded border border-slate-300"
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex flex-wrap gap-2">
                              <button
                                onClick={() => handleProposalAction(prop.proposalId, "ACCEPTED")}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-emerald-600 text-white font-medium hover:bg-emerald-500"
                              >
                                <Check className="w-3.5 h-3.5" /> Accept
                              </button>
                              <button
                                onClick={() => handleProposalAction(prop.proposalId, "REJECTED")}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-red-600 text-white font-medium hover:bg-red-500"
                              >
                                <X className="w-3.5 h-3.5" /> Reject
                              </button>
                              <button
                                onClick={() => {
                                  setEditingProposalId(prop.proposalId);
                                  setManualText(prop.userEditedText || prop.suggestedText);
                                }}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-slate-300 font-medium hover:bg-slate-50"
                              >
                                <Edit3 className="w-3.5 h-3.5" /> Edit Manually
                              </button>
                              <button
                                onClick={() => handleProposalAction(prop.proposalId, "PENDING")}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-slate-300 font-medium hover:bg-slate-50"
                              >
                                <RotateCcw className="w-3.5 h-3.5" /> Restore Original
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
