"use client";

import { useEffect, useState } from "react";
import { Download, Shield, Trash2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { apiFetch } from "@/lib/api";

export default function SettingsPage() {
  const [me, setMe] = useState<any>(null);
  const [usage, setUsage] = useState<any>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([apiFetch("/me"), apiFetch("/usage")]).then(([u, us]) => {
      setMe(u);
      setUsage(us);
    });
  }, []);

  async function handleExport() {
    const data = await apiFetch("/account/export");
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "candidate-data-export.json";
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleToggleConsent() {
    const next = !Boolean(me?.aiConsentGrantedAt);
    const updated = await apiFetch("/account/privacy-settings", {
      method: "PATCH",
      body: JSON.stringify({ aiConsentGranted: next }),
    });
    setMe((prev: any) => ({ ...prev, ...updated }));
  }

  async function handleDeletionRequest() {
    const res = await apiFetch<{ message: string }>("/account/deletion-request", {
      method: "POST",
    });
    setStatusMsg(res.message);
  }

  return (
    <AppShell>
      <div className="max-w-4xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Settings, AI Budget & Privacy</h1>
          <p className="text-sm text-slate-500">
            Control AI processing consent, inspect zero-budget routing policy, export your data, or
            request account deletion.
          </p>
        </div>

        {statusMsg && (
          <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-sm text-amber-900">
            {statusMsg}
          </div>
        )}

        <section className="bg-white rounded-xl border border-slate-200 p-6 space-y-3">
          <h2 className="font-semibold text-slate-900 flex items-center gap-2">
            <Shield className="w-5 h-5 text-emerald-600" /> AI Provider Routing & Free-Tier Notice
          </h2>
          <p className="text-xs text-slate-600">
            Active Primary Provider: <strong>{usage?.primaryProvider ?? "gemini"}</strong> • OpenAI
            Enabled: <strong>{String(usage?.openaiEnabled ?? false)}</strong> • Paid Fallback:{" "}
            <strong>{String(usage?.paidFallbackEnabled ?? false)}</strong> • Global Daily Budget:{" "}
            <strong>${usage?.globalDailyBudgetUsd ?? 0}</strong>
          </p>
          <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 p-3 rounded-lg">
            Gemini free-tier terms may allow submitted text to be used for product improvement. Use
            synthetic or redacted resumes during development and avoid sending Aadhaar, PAN,
            passport numbers, or financial credentials.
          </p>
          <label className="flex items-center gap-2 text-sm text-slate-800 pt-1 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(me?.aiConsentGrantedAt)}
              onChange={handleToggleConsent}
            />
            Allow AI extraction and tailoring using redacted text under the disclosed provider
            policy.
          </label>
        </section>

        <section className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
          <h2 className="font-semibold text-slate-900">Data Ownership</h2>
          <div className="flex flex-wrap gap-3">
            <button
              onClick={handleExport}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800"
            >
              <Download className="w-4 h-4" /> Export All Data (JSON)
            </button>
            <button
              onClick={handleDeletionRequest}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-red-300 text-red-700 text-sm font-medium hover:bg-red-50"
            >
              <Trash2 className="w-4 h-4" /> Request Account Deletion
            </button>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
