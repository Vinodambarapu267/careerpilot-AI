"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { apiFetch } from "@/lib/api";

export default function DashboardPage() {
  const [matches, setMatches] = useState<any[]>([]);
  const [apps, setApps] = useState<any[]>([]);
  const [usage, setUsage] = useState<any>(null);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      apiFetch("/matches").catch(() => []),
      apiFetch("/applications").catch(() => []),
      apiFetch("/usage").catch(() => null),
      apiFetch("/notifications").catch(() => []),
    ])
      .then(([m, a, u, n]) => {
        setMatches(m);
        setApps(a);
        setUsage(u);
        setNotifications(n);
      })
      .finally(() => setLoading(false));
  }, []);

  const awaitingApproval = apps.filter((a) => a.status === "AWAITING_APPROVAL");
  const submitted = apps.filter((a) => a.status === "SUBMITTED");

  return (
    <AppShell>
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Candidate Overview</h1>
            <p className="text-sm text-slate-500">
              Scores reflect profile compatibility against your verified canonical profile — never
              hiring probability.
            </p>
          </div>
          <Link
            href="/jobs"
            className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-500"
          >
            Browse Jobs
          </Link>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white p-5 rounded-xl border border-slate-200">
            <p className="text-xs font-medium text-slate-500 uppercase">Matched Jobs</p>
            <p className="text-3xl font-bold mt-1">{loading ? "…" : matches.length}</p>
          </div>
          <div className="bg-white p-5 rounded-xl border border-slate-200">
            <p className="text-xs font-medium text-slate-500 uppercase">Awaiting Approval</p>
            <p className="text-3xl font-bold mt-1 text-amber-600">{awaitingApproval.length}</p>
          </div>
          <div className="bg-white p-5 rounded-xl border border-slate-200">
            <p className="text-xs font-medium text-slate-500 uppercase">Submitted</p>
            <p className="text-3xl font-bold mt-1 text-emerald-600">{submitted.length}</p>
          </div>
          <div className="bg-white p-5 rounded-xl border border-slate-200">
            <p className="text-xs font-medium text-slate-500 uppercase">AI Quota Today</p>
            <p className="text-2xl font-bold mt-1">
              {usage ? `${usage.usedToday} / ${usage.dailyLimit}` : "0 / 10"}
            </p>
            <p className="text-xs text-slate-500 mt-0.5">
              Primary: {usage?.primaryProvider ?? "gemini"} (Budget: $
              {usage?.globalDailyBudgetUsd ?? 0})
            </p>
          </div>
        </div>

        <div className="grid lg:grid-cols-2 gap-6">
          <section className="bg-white rounded-xl border border-slate-200 p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-semibold text-slate-900">Top Compatible Jobs</h2>
              <Link href="/jobs" className="text-xs text-emerald-700 font-medium hover:underline">
                View all
              </Link>
            </div>
            <div className="space-y-3">
              {matches.slice(0, 4).map((m) => (
                <Link
                  key={m.id}
                  href={`/jobs/${m.jobId}`}
                  className="block p-3.5 rounded-lg border border-slate-200 hover:border-emerald-400 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-medium text-slate-900 text-sm">{m.job.title}</p>
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                      {m.score}% match
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    {m.job.company} • {m.job.locationText} • {m.job.workMode}
                  </p>
                </Link>
              ))}
              {matches.length === 0 && (
                <p className="text-sm text-slate-500">
                  No matches calculated yet. Visit Find Jobs and evaluate a role.
                </p>
              )}
            </div>
          </section>

          <section className="bg-white rounded-xl border border-slate-200 p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-semibold text-slate-900">Notifications & Approvals</h2>
              <Link
                href="/applications"
                className="text-xs text-emerald-700 font-medium hover:underline"
              >
                Open tracker
              </Link>
            </div>
            <div className="space-y-3">
              {notifications.map((n) => (
                <div
                  key={n.id}
                  className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-sm"
                >
                  <p className="font-medium text-slate-900">{n.title}</p>
                  <p className="text-xs text-slate-600 mt-1">{n.body}</p>
                </div>
              ))}
              {notifications.length === 0 && (
                <p className="text-sm text-slate-500">No pending notifications.</p>
              )}
            </div>
          </section>
        </div>
      </div>
    </AppShell>
  );
}
