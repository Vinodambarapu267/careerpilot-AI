"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Download, ExternalLink } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { apiFetch, getApiDownloadUrl, getStoredToken } from "@/lib/api";

export default function ApplicationsPage() {
  const [apps, setApps] = useState<any[]>([]);
  const [feedback, setFeedback] = useState<string | null>(null);

  async function loadApps() {
    const data = await apiFetch<any[]>("/applications");
    setApps(data);
  }

  useEffect(() => {
    loadApps().catch(() => undefined);
  }, []);

  async function handleConfirmSubmitted(appId: string) {
    setFeedback(null);
    try {
      await apiFetch(`/applications/${appId}/mark-applied`, {
        method: "POST",
        body: JSON.stringify({
          externalConfirmationRef: `OFFICIAL-PORTAL-${new Date().toISOString().slice(0, 10)}`,
        }),
      });
      setFeedback("Explicit confirmation recorded: application marked as SUBMITTED.");
      await loadApps();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Could not record application");
    }
  }

  async function handleStatusChange(appId: string, status: string) {
    await apiFetch(`/applications/${appId}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
    await loadApps();
  }

  async function handleDownloadResume(app: any) {
    const token = getStoredToken();
    const res = await fetch(
      getApiDownloadUrl(`/resume-versions/${app.resumeVersion.id}/download?format=docx`),
      { headers: token ? { Authorization: `Bearer ${token}` } : {}, credentials: "include" }
    );
    if (!res.ok) return;
    const disp = res.headers.get("Content-Disposition") ?? "";
    const match = disp.match(/filename="?([^"]+)"?/i);
    const filename =
      match?.[1] ||
      app.resumeVersion.structuredContent?.downloadFilename ||
      "Candidate_Role_Resume.docx";
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <AppShell>
      <div className="max-w-6xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Direct Applications & Tracker</h1>
          <p className="text-sm text-slate-500">
            No extra fee or API budget needed (₹0): download your tailored resume, click the
            official employer application link, and track your status.
          </p>
        </div>

        {feedback && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-900">
            {feedback}
          </div>
        )}

        <div className="space-y-4">
          {apps.map((app) => {
            const sourceUrl = app.job?.sources?.[0]?.sourceUrl;

            return (
              <div
                key={app.id}
                className="bg-white rounded-xl border border-slate-200 p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-lg font-semibold text-slate-900">{app.job?.title}</h2>
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-800">
                        {app.status}
                      </span>
                    </div>
                    <p className="text-sm text-slate-600">
                      {app.job?.company} • Resume v{app.resumeVersion?.versionNumber} •{" "}
                      {app.job?.locationText}
                    </p>
                    {sourceUrl && (
                      <p className="text-xs text-slate-500 mt-1 break-all">
                        Official link:{" "}
                        <a
                          href={sourceUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-emerald-700 underline"
                        >
                          {sourceUrl}
                        </a>
                      </p>
                    )}
                  </div>

                  <select
                    value={app.status}
                    onChange={(e) => handleStatusChange(app.id, e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                  >
                    {[
                      "SAVED",
                      "REVIEWING",
                      "SUBMITTED",
                      "ASSESSMENT",
                      "INTERVIEW",
                      "OFFER",
                      "REJECTED",
                      "WITHDRAWN",
                    ].map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                {app.coverLetter && (
                  <div className="bg-slate-50 rounded-lg p-3 text-xs text-slate-700 whitespace-pre-line">
                    <p className="font-semibold text-slate-800 mb-1">Cover Letter Draft:</p>
                    {app.coverLetter}
                  </div>
                )}

                {app.answers?.length > 0 && (
                  <div className="bg-slate-50 rounded-lg p-3 text-xs space-y-1">
                    <p className="font-semibold text-slate-700">Prepared Answers:</p>
                    {app.answers.map((ans: any) => (
                      <p key={ans.id} className="text-slate-600">
                        <span className="font-medium">{ans.question}</span> {ans.answer}
                      </p>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  {app.resumeVersion && (
                    <button
                      onClick={() => handleDownloadResume(app)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Download className="w-3.5 h-3.5" /> Download Tailored DOCX
                    </button>
                  )}

                  {sourceUrl && (
                    <a
                      href={sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-500"
                    >
                      <ExternalLink className="w-3.5 h-3.5" /> Apply Directly on Official Site
                    </a>
                  )}

                  {app.status !== "SUBMITTED" && (
                    <button
                      onClick={() => handleConfirmSubmitted(app.id)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Confirm I Submitted on Portal
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          {apps.length === 0 && (
            <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
              No applications yet. Click &ldquo;Apply on Official Site&rdquo; on any job or prepare a
              tailored resume in Resume Studio.
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
