import Link from "next/link";
import { ArrowRight, CheckCircle2, FileCheck2, Lock, ShieldCheck } from "lucide-react";

export default function HomePage() {
  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-950 via-slate-900 to-slate-800 text-white">
      <header className="max-w-6xl mx-auto px-6 py-6 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-7 h-7 text-emerald-400" />
          <span className="font-bold text-lg">AI Job Application Platform</span>
        </div>
        <div className="flex items-center gap-3">
          <Link
            href="/login"
            className="px-4 py-2 rounded-lg text-sm font-medium text-slate-200 hover:text-white"
          >
            Sign in
          </Link>
          <Link
            href="/register"
            className="px-4 py-2 rounded-lg text-sm font-medium bg-emerald-500 hover:bg-emerald-400 text-slate-950"
          >
            Get started
          </Link>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-6 py-16">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-medium mb-6">
          Zero-Budget MVP Ready • Gemini Free Tier + Public ATS Feeds
        </div>
        <h1 className="text-4xl md:text-5xl font-bold tracking-tight leading-tight max-w-3xl">
          Upload your resume once. Discover relevant jobs. Review and approve every application.
        </h1>
        <p className="mt-5 text-lg text-slate-300 max-w-2xl">
          Explainable compatibility scoring against your verified canonical profile, truthful
          job-specific DOCX tailoring, and explicit per-application approval with manual portal
          fallback.
        </p>

        <div className="mt-8 flex flex-wrap gap-4">
          <Link
            href="/login"
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold"
          >
            Open Demo Workspace <ArrowRight className="w-4 h-4" />
          </Link>
          <Link
            href="/register"
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-medium border border-slate-700"
          >
            Create Candidate Account
          </Link>
        </div>

        <div className="mt-16 grid md:grid-cols-3 gap-6">
          <div className="p-6 rounded-2xl bg-slate-900/80 border border-slate-800">
            <CheckCircle2 className="w-6 h-6 text-emerald-400 mb-3" />
            <h2 className="font-semibold text-lg">Explainable Matching</h2>
            <p className="mt-2 text-sm text-slate-400">
              Separates hard eligibility constraints from weighted compatibility dimensions. Never
              claims hiring probability.
            </p>
          </div>
          <div className="p-6 rounded-2xl bg-slate-900/80 border border-slate-800">
            <FileCheck2 className="w-6 h-6 text-emerald-400 mb-3" />
            <h2 className="font-semibold text-lg">Truthful DOCX Tailoring</h2>
            <p className="mt-2 text-sm text-slate-400">
              Your original resume stays immutable. Edits a copy via OOXML or clean ATS template,
              rejecting unverified claims.
            </p>
          </div>
          <div className="p-6 rounded-2xl bg-slate-900/80 border border-slate-800">
            <Lock className="w-6 h-6 text-emerald-400 mb-3" />
            <h2 className="font-semibold text-lg">Approval Integrity</h2>
            <p className="mt-2 text-sm text-slate-400">
              SHA-256 payload hashing binds approval to the exact job, resume version, and answers.
              Any edit requires re-approval.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
