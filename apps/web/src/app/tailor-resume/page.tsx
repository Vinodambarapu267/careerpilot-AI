"use client";

import { useEffect, useState } from "react";
import { Check, Download, FileUp, RotateCcw, Sparkles, Trash2, X } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { API_BASE, apiFetch, getStoredToken } from "@/lib/api";

export default function TailorResumePage() {
  const [documents, setDocuments] = useState<any[]>([]);
  const [selectedDocId, setSelectedDocId] = useState("");
  const [uploadingResume, setUploadingResume] = useState(false);

  const [jdInputMode, setJdInputMode] = useState<"paste" | "upload">("paste");
  const [jdText, setJdText] = useState("");
  const [jdFilename, setJdFilename] = useState<string | null>(null);
  const [extractingJd, setExtractingJd] = useState(false);

  const [jobTitle, setJobTitle] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [location, setLocation] = useState("");

  const [analyzing, setAnalyzing] = useState(false);
  const [tailoring, setTailoring] = useState(false);
  const [analysisResult, setAnalysisResult] = useState<any>(null);
  const [activeVersion, setActiveVersion] = useState<any>(null);
  const [editingProposalId, setEditingProposalId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [history, setHistory] = useState<any[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function loadInitial() {
    try {
      const [docs, sessions] = await Promise.all([
        apiFetch<any[]>("/documents"),
        apiFetch<any[]>("/tailoring-sessions"),
      ]);
      setDocuments(docs);
      setHistory(sessions);
      const primaryDocx =
        docs.find((d) => d.isPrimary && d.mimeType?.includes("wordprocessingml")) ??
        docs.find((d) => d.mimeType?.includes("wordprocessingml"));
      if (primaryDocx && !selectedDocId) {
        setSelectedDocId(primaryDocx.id);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to load resume documents");
    }
  }

  useEffect(() => {
    loadInitial();
  }, []);

  async function handleResumeUpload(file: File) {
    setErr(null);
    setMsg(null);
    const lower = file.name.toLowerCase();
    if (!lower.endsWith(".docx") && !lower.endsWith(".pdf")) {
      setErr("Unsupported resume format. Please upload a .docx or .pdf file.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setErr("File exceeds the 10 MB upload limit.");
      return;
    }

    setUploadingResume(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const token = getStoredToken();
      const res = await fetch(`${API_BASE}/documents`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: form,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Resume upload failed");

      if (!lower.endsWith(".docx")) {
        setMsg(
          `Uploaded "${file.name}". Note: PDF input is supported for extraction, while layout-preserving DOCX tailoring requires a .docx resume.`
        );
      } else {
        setMsg(`Uploaded "${file.name}" (${data.filename}) and set as active tailoring source.`);
      }
      await loadInitial();
      setSelectedDocId(data.id);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Resume upload failed");
    } finally {
      setUploadingResume(false);
    }
  }

  async function handleJdFileUpload(file: File) {
    setErr(null);
    setMsg(null);
    setExtractingJd(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const token = getStoredToken();
      const res = await fetch(`${API_BASE}/tailoring-sessions/extract-jd`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: form,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Job description extraction failed");
      setJdText(data.jdText);
      setJdFilename(data.filename);
      setMsg(`Extracted job description from "${data.filename}". Review or edit below before analyzing.`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to extract job description file");
    } finally {
      setExtractingJd(false);
    }
  }

  async function handleAnalyze() {
    if (jdText.trim().length < 30) {
      setErr("Please provide at least 30 characters in the job description.");
      return;
    }
    setErr(null);
    setMsg(null);
    setAnalyzing(true);
    try {
      const res = await apiFetch<any>("/tailoring-sessions/analyze", {
        method: "POST",
        body: JSON.stringify({
          jdText,
          jobTitle: jobTitle || undefined,
          companyName: companyName || undefined,
          location: location || undefined,
        }),
      });
      setAnalysisResult(res);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Job description analysis failed");
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleTailorResume() {
    if (jdText.trim().length < 30) {
      setErr("Please provide at least 30 characters in the job description.");
      return;
    }
    if (!selectedDocId) {
      setErr("Please upload or select a .docx resume first.");
      return;
    }
    setErr(null);
    setMsg(null);
    setTailoring(true);
    try {
      const res = await apiFetch<any>("/tailoring-sessions", {
        method: "POST",
        body: JSON.stringify({
          jdText,
          jobTitle: jobTitle || undefined,
          companyName: companyName || undefined,
          location: location || undefined,
          sourceDocumentId: selectedDocId,
        }),
      });
      setAnalysisResult({ comparisonReport: res.comparisonReport });
      setActiveVersion(res.resumeVersion);
      setMsg("Tailored draft created. Review and approve each suggestion below before downloading.");
      await loadInitial();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to generate tailored resume");
    } finally {
      setTailoring(false);
    }
  }

  async function handleDecision(
    proposalId: string,
    approvalStatus: "PENDING" | "ACCEPTED" | "REJECTED" | "EDITED",
    userEditedText?: string
  ) {
    if (!activeVersion) return;
    setErr(null);
    try {
      const updated = await apiFetch<any>(
        `/resume-versions/${activeVersion.id}/proposals/${proposalId}`,
        {
          method: "PATCH",
          body: JSON.stringify({ approvalStatus, userEditedText }),
        }
      );
      setActiveVersion(updated);
      setEditingProposalId(null);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to update proposal");
    }
  }

  async function handleDownload(versionId: string, format: "docx" | "pdf") {
    const token = getStoredToken();
    const res = await fetch(`${API_BASE}/resume-versions/${versionId}/download?format=${format}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      setErr("Failed to download tailored resume.");
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Tailored_Resume.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleReset() {
    setJdText("");
    setJdFilename(null);
    setJobTitle("");
    setCompanyName("");
    setLocation("");
    setAnalysisResult(null);
    setActiveVersion(null);
    setMsg(null);
    setErr(null);
  }

  const proposals: any[] = activeVersion?.structuredContent?.proposals ?? [];
  const selectedDoc = documents.find((d) => d.id === selectedDocId);

  return (
    <AppShell>
      <div className="max-w-5xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Tailor Your Resume to a Job Description
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Upload your existing resume and provide the job description. CareerPilot AI will analyze
            the requirements and suggest truthful, relevant improvements to your resume.
          </p>
        </div>

        {msg && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-900">
            {msg}
          </div>
        )}
        {err && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-900">
            {err}
          </div>
        )}

        <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-5">
          {/* A. Upload Resume */}
          <div className="space-y-2">
            <h2 className="text-sm font-semibold text-slate-900">
              A. Upload or Select Resume (.docx preferred for layout preservation)
            </h2>
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-medium cursor-pointer">
                <FileUp className="w-4 h-4" />
                {uploadingResume ? "Uploading..." : "Upload Resume (.docx / .pdf)"}
                <input
                  type="file"
                  accept=".docx,.pdf"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleResumeUpload(f);
                  }}
                />
              </label>

              <select
                value={selectedDocId}
                onChange={(e) => setSelectedDocId(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs flex-1 min-w-[220px]"
              >
                <option value="">Select an uploaded resume...</option>
                {documents.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.filename} {d.isPrimary ? "(Primary)" : ""}
                  </option>
                ))}
              </select>

              {selectedDoc && (
                <button
                  type="button"
                  onClick={() => setSelectedDocId("")}
                  className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-slate-200 text-xs text-slate-600 hover:bg-slate-50"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Clear Selection
                </button>
              )}
            </div>
          </div>

          {/* B. Job Description Input */}
          <div className="space-y-3 pt-4 border-t border-slate-100">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">B. Job Description Input</h2>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setJdInputMode("paste")}
                  className={`px-3 py-1 rounded text-xs font-medium border ${
                    jdInputMode === "paste"
                      ? "bg-slate-900 text-white border-slate-900"
                      : "bg-white text-slate-700 border-slate-300"
                  }`}
                >
                  Paste Job Description
                </button>
                <button
                  type="button"
                  onClick={() => setJdInputMode("upload")}
                  className={`px-3 py-1 rounded text-xs font-medium border ${
                    jdInputMode === "upload"
                      ? "bg-slate-900 text-white border-slate-900"
                      : "bg-white text-slate-700 border-slate-300"
                  }`}
                >
                  Upload Job Description File
                </button>
              </div>
            </div>

            {jdInputMode === "upload" && (
              <div className="p-3 rounded-lg border border-dashed border-slate-300 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded bg-white border border-slate-300 text-xs font-medium cursor-pointer hover:bg-slate-100">
                  <FileUp className="w-3.5 h-3.5" />
                  {extractingJd ? "Extracting JD..." : "Choose .docx, .pdf, or .txt JD file"}
                  <input
                    type="file"
                    accept=".docx,.pdf,.txt,.md"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleJdFileUpload(f);
                    }}
                  />
                </label>
                {jdFilename && (
                  <span className="text-xs text-slate-600">Loaded from: {jdFilename}</span>
                )}
              </div>
            )}

            <textarea
              rows={7}
              placeholder="Paste or review the complete job description here (no job listing URL required)..."
              value={jdText}
              onChange={(e) => setJdText(e.target.value)}
              className="w-full rounded-lg border border-slate-300 p-3 text-sm"
            />

            <div className="grid sm:grid-cols-3 gap-3">
              <input
                type="text"
                placeholder="Job Title (optional)"
                value={jobTitle}
                onChange={(e) => setJobTitle(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
              <input
                type="text"
                placeholder="Company Name (optional)"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
              <input
                type="text"
                placeholder="Location (optional)"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
          </div>

          {/* C. Form Actions */}
          <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100">
            <button
              type="button"
              disabled={analyzing || jdText.trim().length < 30}
              onClick={handleAnalyze}
              className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 disabled:opacity-50"
            >
              {analyzing ? "Analyzing..." : "Analyze Job Description"}
            </button>
            <button
              type="button"
              disabled={tailoring || jdText.trim().length < 30 || !selectedDocId}
              onClick={handleTailorResume}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-500 disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {tailoring ? "Tailoring Resume..." : "Tailor My Resume"}
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-lg text-xs text-slate-600 hover:bg-slate-100"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset Form
            </button>
          </div>
        </div>

        {/* Comparison Report */}
        {analysisResult?.comparisonReport && (
          <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold text-slate-900">Resume vs Job Description Report</h2>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                {analysisResult.comparisonReport.matchScore}% Relevance ({analysisResult.comparisonReport.eligibilityDecision})
              </span>
            </div>
            <p className="text-xs text-slate-500">{analysisResult.comparisonReport.disclaimer}</p>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200">
                <p className="font-semibold text-emerald-900 mb-1">Matched (Verified)</p>
                <p className="text-emerald-800">
                  {analysisResult.comparisonReport.matchedSkills?.map((m: any) => m.term).join(", ") || "None"}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-blue-50 border border-blue-200">
                <p className="font-semibold text-blue-900 mb-1">Partially Supported (Projects)</p>
                <p className="text-blue-800">
                  {analysisResult.comparisonReport.partiallyMatchedSkills?.map((m: any) => m.term).join(", ") || "None"}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200">
                <p className="font-semibold text-amber-900 mb-1">Unverified (Confirm First)</p>
                <p className="text-amber-800">
                  {analysisResult.comparisonReport.unverifiedSkills?.map((m: any) => m.term).join(", ") || "None"}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <p className="font-semibold text-slate-900 mb-1">Missing Requirements</p>
                <p className="text-slate-700">
                  {analysisResult.comparisonReport.missingSkills?.join(", ") || "None"}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Suggestions & Download */}
        {activeVersion && (
          <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-semibold text-slate-900">
                  Proposed Improvements (v{activeVersion.versionNumber})
                </h2>
                <p className="text-xs text-slate-500">
                  Accept, reject, or edit each suggestion before downloading your tailored DOCX.
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => handleDownload(activeVersion.id, "docx")}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
                >
                  <Download className="w-3.5 h-3.5" /> Download Tailored DOCX
                </button>
                {activeVersion.generatedPdfKey && (
                  <button
                    type="button"
                    onClick={() => handleDownload(activeVersion.id, "pdf")}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50"
                  >
                    <Download className="w-3.5 h-3.5" /> Download PDF
                  </button>
                )}
              </div>
            </div>

            {proposals.length === 0 ? (
              <p className="text-xs text-slate-500">
                No automatic edits proposed (your verified skills already match or missing skills require confirmation).
              </p>
            ) : (
              <div className="space-y-3">
                {proposals.map((p) => (
                  <div key={p.proposalId} className="p-4 rounded-lg border border-slate-200 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-800">
                        {p.destinationSection ?? p.sectionType} • {p.verificationStatus ?? "VERIFIED"}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
                        {p.approvalStatus}
                      </span>
                    </div>
                    <p className="text-slate-500">Original: {p.originalText}</p>
                    {editingProposalId === p.proposalId ? (
                      <div className="space-y-2">
                        <textarea
                          rows={2}
                          value={editDraft}
                          onChange={(e) => setEditDraft(e.target.value)}
                          className="w-full rounded border border-slate-300 p-2 text-xs"
                        />
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => handleDecision(p.proposalId, "EDITED", editDraft)}
                            className="px-2.5 py-1 rounded bg-emerald-600 text-white"
                          >
                            Save Manual Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingProposalId(null)}
                            className="px-2.5 py-1 rounded border border-slate-300"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <p className="text-slate-900 font-medium">
                        Suggested: {p.userEditedText ?? p.suggestedText}
                      </p>
                    )}
                    <p className="text-slate-500">{p.explanation}</p>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => handleDecision(p.proposalId, "ACCEPTED")}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 text-white"
                      >
                        <Check className="w-3 h-3" /> Accept
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDecision(p.proposalId, "REJECTED")}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-red-300 text-red-700"
                      >
                        <X className="w-3 h-3" /> Reject
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingProposalId(p.proposalId);
                          setEditDraft(p.userEditedText ?? p.suggestedText);
                        }}
                        className="px-2.5 py-1 rounded border border-slate-300 text-slate-700"
                      >
                        Edit Manually
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDecision(p.proposalId, "PENDING")}
                        className="px-2.5 py-1 rounded border border-slate-300 text-slate-600"
                      >
                        Restore Original
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tailoring History */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-3">
          <h2 className="font-semibold text-slate-900 text-sm">Independent Tailoring History</h2>
          {history.length === 0 ? (
            <p className="text-xs text-slate-500">No independent tailoring sessions yet.</p>
          ) : (
            <div className="space-y-2">
              {history.map((s) => (
                <div
                  key={s.id}
                  className="p-3 rounded-lg border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <p className="font-medium text-slate-900">
                      {s.jobTitle || "Custom Job Description"}{" "}
                      {s.companyName ? `at ${s.companyName}` : ""}
                    </p>
                    <p className="text-slate-500">
                      {new Date(s.createdAt).toLocaleString()} • {s.versions?.length ?? 0} version(s)
                    </p>
                  </div>
                  {s.versions?.[0] && (
                    <button
                      type="button"
                      onClick={() => handleDownload(s.versions[0].id, "docx")}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 text-slate-700 hover:bg-slate-50"
                    >
                      <Download className="w-3 h-3" /> Download Latest DOCX
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
