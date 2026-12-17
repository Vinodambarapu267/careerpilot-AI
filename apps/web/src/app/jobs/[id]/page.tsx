"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, ExternalLink, FileText, Sparkles } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { apiFetch } from "@/lib/api";

export default function JobDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [job, setJob] = useState<any>(null);
  const [match, setMatch] = useState<any>(null);
  const [loadingTailor, setLoadingTailor] = useState(false);
  const [tailorError, setTailorError] = useState<string | null>(null);

  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (!params.id) return;
    setLoadError(null);
    Promise.all([
      apiFetch(`/jobs/${params.id}`),
      apiFetch(`/jobs/${params.id}/match`, { method: "POST" }),
    ])
      .then(([j, m]) => {
        setJob(j);
        setMatch(m);
      })
      .catch((err) => {
        setLoadError(err instanceof Error ? err.message : "Failed to load job details");
      });
  }, [params.id]);

  async function handleTailorResume() {
    setLoadingTailor(true);
    setTailorError(null);
    try {
      await apiFetch(`/jobs/${params.id}/tailored-resume`, { method: "POST" });
      router.push("/resume-studio");
    } catch (err) {
      setTailorError(err instanceof Error ? err.message : "Failed to tailor resume");
    } finally {
      setLoadingTailor(false);
    }
  }

  if (loadError) {
    return (
      <AppShell>
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-900">
          {loadError}
        </div>
      </AppShell>
    );
  }

  if (!job) {
    return (
      <AppShell>
        <p className="text-sm text-slate-500">Loading job details and compatibility analysis...</p>
      </AppShell>
    );
  }

  const breakdown = match?.breakdown;
  const sourceUrl = job.sources?.[0]?.sourceUrl;

  return (
    <AppShell>
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="bg-white rounded-xl border border-slate-200 p-6 flex flex-wrap justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">{job.title}</h1>
            <p className="text-sm text-slate-600 mt-1">
              {job.company} • {job.locationText} • {job.workMode} • {job.employmentType}
            </p>
            <p className="text-xs text-slate-400 mt-2">
              Source: {job.sources?.[0]?.sourceName} • Last verified{" "}
              {new Date(job.lastVerifiedAt).toLocaleString()} • Official application cost: ₹0
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {sourceUrl && (
              <a
                href={sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-500"
              >
                Apply Directly on Official Site <ExternalLink className="w-4 h-4" />
              </a>
            )}
            <button
              onClick={handleTailorResume}
              disabled={loadingTailor}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-50"
            >
              <Sparkles className="w-4 h-4" />
              {loadingTailor ? "Generating Draft..." : "Tailor Resume for Job"}
            </button>
          </div>
        </div>

        {tailorError && (
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-900">
            {tailorError}
          </div>
        )}

        {breakdown && (
          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  Explainable Match Breakdown
                </h2>
                <p className="text-xs text-slate-500">{breakdown.disclaimer}</p>
              </div>
              <div className="text-right">
                <span className="text-3xl font-bold text-emerald-700">
                  {breakdown.overallScore}%
                </span>
                <p className="text-xs text-slate-500">Profile Compatibility</p>
              </div>
            </div>

            {breakdown.hardConstraints.failed.length > 0 && (
              <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-900">
                <p className="font-semibold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4" /> Hard Eligibility Constraints Failed
                </p>
                <ul className="list-disc pl-5 mt-1.5 space-y-1 text-xs">
                  {breakdown.hardConstraints.failed.map((f: string) => (
                    <li key={f}>{f}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="grid md:grid-cols-2 gap-4 text-sm">
              <div className="p-4 rounded-lg bg-emerald-50/70 border border-emerald-200">
                <p className="font-semibold text-emerald-900 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" /> Matched Required Skills
                </p>
                <p className="mt-1.5 text-emerald-800">
                  {breakdown.matchedRequiredSkills.join(", ") || "None matched"}
                </p>
              </div>
              <div className="p-4 rounded-lg bg-amber-50/70 border border-amber-200">
                <p className="font-semibold text-amber-900">Missing Required Skills</p>
                <p className="mt-1.5 text-amber-800">
                  {breakdown.missingRequiredSkills.join(", ") || "None missing"}
                </p>
              </div>
            </div>

            <div className="space-y-2.5">
              <h3 className="text-sm font-semibold text-slate-800">Weighted Dimensions</h3>
              {breakdown.dimensions.map((d: any) => (
                <div key={d.name} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-slate-700">
                      {d.name} ({d.weight}%)
                    </span>
                    <span className="font-semibold">{d.score}/100</span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-emerald-500 rounded-full"
                      style={{ width: `${d.score}%` }}
                    />
                  </div>
                  <p className="text-xs text-slate-500">{d.explanation}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-3">
          <h2 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
            <FileText className="w-5 h-5 text-slate-500" /> Job Description
          </h2>
          <p className="text-sm text-slate-700 whitespace-pre-line">{job.description}</p>
        </div>
      </div>
    </AppShell>
  );
}
