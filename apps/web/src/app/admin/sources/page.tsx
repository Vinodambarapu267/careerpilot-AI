"use client";

import { useEffect, useState } from "react";
import { RefreshCw, ShieldAlert } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { apiFetch } from "@/lib/api";

export default function AdminSourcesPage() {
  const [health, setHealth] = useState<{ boards: any[]; portalStatus: any[] } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [companyName, setCompanyName] = useState("");
  const [careersUrl, setCareersUrl] = useState("");

  async function loadHealth() {
    setErrorMsg(null);
    try {
      const data = await apiFetch<{ boards: any[]; portalStatus: any[] }>("/sources/health");
      setHealth(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Administrator access required.");
    }
  }

  useEffect(() => {
    loadHealth();
  }, []);

  async function handleDiscover(e: React.FormEvent) {
    e.preventDefault();
    if (!companyName.trim() || !careersUrl.trim()) return;
    setErrorMsg(null);
    try {
      await apiFetch("/sources/discover", {
        method: "POST",
        body: JSON.stringify({ companyName: companyName.trim(), careersUrl: careersUrl.trim() }),
      });
      setCompanyName("");
      setCareersUrl("");
      await loadHealth();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to discover source.");
    }
  }

  async function handleApprove(boardId: string) {
    await apiFetch(`/sources/${boardId}/approve`, { method: "POST" });
    await loadHealth();
  }

  async function handleDisable(boardId: string) {
    await apiFetch(`/sources/${boardId}/disable`, { method: "POST" });
    await loadHealth();
  }

  async function handleSyncBoards() {
    setSyncing(true);
    setSyncMsg(null);
    try {
      const res = await apiFetch<{ boardsProcessed: number; upserted: number }>("/jobs/sync-boards", {
        method: "POST",
        body: JSON.stringify({}),
      });
      setSyncMsg(`Synced ${res.boardsProcessed} board(s); ${res.upserted} job(s) upserted.`);
      await loadHealth();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Board sync failed.");
    } finally {
      setSyncing(false);
    }
  }

  async function handleSyncIndianApi() {
    setSyncing(true);
    setSyncMsg(null);
    try {
      const res = await apiFetch<{ fetched: number; upserted: number }>("/jobs/sync-indianapi", {
        method: "POST",
        body: JSON.stringify({}),
      });
      setSyncMsg(`IndianAPI sync complete: ${res.fetched} fetched, ${res.upserted} upserted.`);
      await loadHealth();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "IndianAPI sync failed.");
    } finally {
      setSyncing(false);
    }
  }

  return (
    <AppShell>
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Admin: Job Source Management</h1>
            <p className="text-sm text-slate-500">
              Internal administrator controls for source discovery, approval, health monitoring, and manual sync.
            </p>
          </div>
          {health && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSyncBoards}
                disabled={syncing}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium hover:bg-slate-50 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />
                Sync ATS Boards
              </button>
              <button
                type="button"
                onClick={handleSyncIndianApi}
                disabled={syncing}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />
                Sync IndianAPI
              </button>
            </div>
          )}
        </div>

        {syncMsg && (
          <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-sm text-blue-900">
            {syncMsg}
          </div>
        )}

        {errorMsg && (
          <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-900 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {health && (
          <>
            <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-3">
              <h2 className="text-base font-semibold text-slate-900">Portal &amp; Connector Coverage</h2>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                {health.portalStatus.map((s) => (
                  <div key={s.source} className="p-3 rounded-lg border border-slate-200 bg-slate-50">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-900">{s.displayName}</span>
                      <span className="px-2 py-0.5 rounded bg-slate-200 text-slate-800 font-medium">
                        {s.status}
                      </span>
                    </div>
                    <p className="text-slate-600 mt-1">{s.accessMethod}</p>
                    <p className="text-slate-400 mt-0.5">{s.schedule}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-4">
              <h2 className="text-base font-semibold text-slate-900">
                Registered &amp; Discovered Company Sources
              </h2>
              <form onSubmit={handleDiscover} className="flex flex-wrap gap-2">
                <input
                  type="text"
                  placeholder="Company name (e.g. Razorpay)"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs flex-1 min-w-[180px]"
                />
                <input
                  type="url"
                  placeholder="https://boards.greenhouse.io/company"
                  value={careersUrl}
                  onChange={(e) => setCareersUrl(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs flex-[2] min-w-[260px]"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800"
                >
                  Register Pending Source
                </button>
              </form>

              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                {health.boards.map((b) => (
                  <div
                    key={b.id}
                    className="p-3 rounded-lg border border-slate-200 flex items-center justify-between gap-2"
                  >
                    <div>
                      <p className="font-semibold text-slate-900">
                        {b.companyName} ({b.source})
                      </p>
                      <p className="text-slate-500">
                        {b.approvalStatus} • {b.healthStatus} • {b.countryCode}
                      </p>
                    </div>
                    <div className="flex gap-1.5">
                      {b.approvalStatus !== "APPROVED" && (
                        <button
                          type="button"
                          onClick={() => handleApprove(b.id)}
                          className="px-2.5 py-1 rounded bg-emerald-600 text-white font-medium"
                        >
                          Approve
                        </button>
                      )}
                      {b.enabled && (
                        <button
                          type="button"
                          onClick={() => handleDisable(b.id)}
                          className="px-2.5 py-1 rounded border border-slate-300 text-slate-700 font-medium"
                        >
                          Disable
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
