"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Bookmark, ExternalLink, SlidersHorizontal } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { apiFetch } from "@/lib/api";

export default function JobsPage() {
  const [jobs, setJobs] = useState<any[]>([]);
  const [externalSearches, setExternalSearches] = useState<any[]>([]);
  const [query, setQuery] = useState("");
  const [countryCode, setCountryCode] = useState("IN");
  const [city, setCity] = useState("");
  const [workMode, setWorkMode] = useState("");
  const [employmentType, setEmploymentType] = useState("");
  const [expPreset, setExpPreset] = useState("");
  const [postedWithinDays, setPostedWithinDays] = useState("");
  const [requiredSkills, setRequiredSkills] = useState("");
  const [skillMatchMode, setSkillMatchMode] = useState<"ANY" | "ALL">("ANY");
  const [excludedSkills, setExcludedSkills] = useState("");
  const [company, setCompany] = useState("");
  const [minMatchScore, setMinMatchScore] = useState("");
  const [savedOnly, setSavedOnly] = useState(false);
  const [recommendedOnly, setRecommendedOnly] = useState(true);
  const [broadenSearch, setBroadenSearch] = useState(false);
  const [relaxedFilters, setRelaxedFilters] = useState<string[]>([]);
  const [sortBy, setSortBy] = useState<
    "newest" | "highest_match" | "relevance" | "lowest_experience" | "experience_fit"
  >("newest");
  const [showAdvanced, setShowAdvanced] = useState(true);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const didMountRef = useRef(false);

  function parseExpPreset(preset: string): { experienceMin?: number; experienceMax?: number } {
    if (preset === "fresher") return { experienceMin: 0, experienceMax: 1 };
    if (preset === "junior") return { experienceMin: 1, experienceMax: 3 };
    if (preset === "mid") return { experienceMin: 3, experienceMax: 5 };
    if (preset === "senior") return { experienceMin: 5 };
    return {};
  }

  async function loadJobs(overrideRecommendedOnly?: boolean) {
    setErrorMsg(null);
    setLoading(true);
    const activeRecommended = overrideRecommendedOnly ?? (recommendedOnly && !broadenSearch);
    try {
      const exp = parseExpPreset(expPreset);
      const res = await apiFetch<{
        items: any[];
        relaxedFilters?: string[];
        externalSearches?: any[];
      }>("/jobs/search", {
        method: "POST",
        body: JSON.stringify({
          query: query || undefined,
          countryCode: countryCode || undefined,
          city: city || undefined,
          workMode: workMode || undefined,
          employmentType: employmentType || undefined,
          ...exp,
          postedWithinDays: postedWithinDays ? Number(postedWithinDays) : undefined,
          requiredSkills: requiredSkills
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          skillMatchMode,
          excludedSkills: excludedSkills
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          company: company || undefined,
          minMatchScore: minMatchScore ? Number(minMatchScore) : undefined,
          savedOnly,
          recommendedOnly: activeRecommended,
          broadenSearch,
          sortBy,
        }),
      });
      setJobs(res.items);
      setRelaxedFilters(res.relaxedFilters ?? []);
      setExternalSearches(res.externalSearches ?? []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to load jobs");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadJobs();
  }, []);

  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }
    const timer = setTimeout(() => {
      loadJobs();
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);

  function resetFilters() {
    setQuery("");
    setCountryCode("IN");
    setCity("");
    setWorkMode("");
    setEmploymentType("");
    setExpPreset("");
    setPostedWithinDays("");
    setRequiredSkills("");
    setSkillMatchMode("ANY");
    setExcludedSkills("");
    setCompany("");
    setMinMatchScore("");
    setSavedOnly(false);
    setRecommendedOnly(true);
    setBroadenSearch(false);
    setSortBy("newest");
  }

  async function handleToggleSave(jobId: string) {
    await apiFetch(`/jobs/${jobId}/save`, { method: "POST" });
    await loadJobs();
  }

  return (
    <AppShell>
      <div className="max-w-6xl mx-auto space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Find Jobs</h1>
            <p className="text-sm text-slate-500">
              Official employer links are free (₹0) to apply directly. Filter by experience,
              country, freshness, skills, work mode, and compatibility score.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowAdvanced((s) => !s)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium hover:bg-slate-50"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              {showAdvanced ? "Hide Filters" : "Show Filters"}
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-900">
            {errorMsg}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setBroadenSearch(false);
              setRecommendedOnly(true);
              loadJobs(true);
            }}
            className={`px-4 py-2 rounded-lg text-sm font-semibold border ${
              recommendedOnly && !broadenSearch
                ? "bg-emerald-600 text-white border-emerald-600"
                : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
            }`}
          >
            Recommended Jobs
          </button>
          <button
            type="button"
            onClick={() => {
              setRecommendedOnly(false);
              loadJobs(false);
            }}
            className={`px-4 py-2 rounded-lg text-sm font-semibold border ${
              !recommendedOnly || broadenSearch
                ? "bg-slate-900 text-white border-slate-900"
                : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
            }`}
          >
            All Matching Jobs
          </button>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-3">
          <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <input
              type="text"
              placeholder="Role, keywords, or description..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm lg:col-span-2"
            />
            <select
              value={countryCode}
              onChange={(e) => setCountryCode(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">All countries</option>
              <option value="IN">India (IN)</option>
              <option value="SG">Singapore (SG)</option>
              <option value="DE">Germany (DE)</option>
              <option value="GB">United Kingdom (GB)</option>
              <option value="US">United States (US)</option>
            </select>
            <select
              value={expPreset}
              onChange={(e) => setExpPreset(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">Any experience</option>
              <option value="fresher">Fresher / Entry (0–1 yrs)</option>
              <option value="junior">Junior (1–3 yrs)</option>
              <option value="mid">Mid-level (3–5 yrs)</option>
              <option value="senior">Senior (5+ yrs)</option>
            </select>
            <select
              value={postedWithinDays}
              onChange={(e) => setPostedWithinDays(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">Any freshness</option>
              <option value="1">Last 24 hours</option>
              <option value="3">Last 3 days</option>
              <option value="7">Last 7 days</option>
              <option value="30">Last 30 days</option>
            </select>
          </div>

          {showAdvanced && (
            <div className="grid sm:grid-cols-2 lg:grid-cols-6 gap-3 pt-2 border-t border-slate-100">
              <input
                type="text"
                placeholder="City (e.g. Bengaluru)"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <select
                value={workMode}
                onChange={(e) => setWorkMode(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">All work modes</option>
                <option value="REMOTE">Remote</option>
                <option value="HYBRID">Hybrid</option>
                <option value="ONSITE">On-site</option>
                <option value="UNKNOWN">Unknown</option>
              </select>
              <select
                value={employmentType}
                onChange={(e) => setEmploymentType(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">All types</option>
                <option value="FULL_TIME">Full-time</option>
                <option value="INTERNSHIP">Internship</option>
                <option value="CONTRACT">Contract</option>
                <option value="PART_TIME">Part-time</option>
              </select>
              <input
                type="text"
                placeholder="Include skills (TypeScript, React)"
                value={requiredSkills}
                onChange={(e) => setRequiredSkills(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="text"
                placeholder="Exclude skills (PHP, Java)"
                value={excludedSkills}
                onChange={(e) => setExcludedSkills(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="text"
                placeholder="Company name"
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <label className="flex items-center gap-1.5 text-slate-700">
                Min match %:
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={minMatchScore}
                  onChange={(e) => setMinMatchScore(e.target.value)}
                  placeholder="0"
                  className="w-16 rounded border border-slate-300 px-2 py-1 text-xs"
                />
              </label>
              <label className="flex items-center gap-1.5 text-slate-700">
                Sort:
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as any)}
                  className="rounded border border-slate-300 px-2 py-1 text-xs"
                >
                  <option value="newest">Newest / Fresh</option>
                  <option value="relevance">Best Persona Relevance</option>
                  <option value="highest_match">Highest Match Score</option>
                  <option value="experience_fit">Best Experience Fit</option>
                  <option value="lowest_experience">Lowest Experience First</option>
                </select>
              </label>
              <label className="flex items-center gap-1.5 text-slate-700">
                Skills mode:
                <select
                  value={skillMatchMode}
                  onChange={(e) => setSkillMatchMode(e.target.value as "ANY" | "ALL")}
                  className="rounded border border-slate-300 px-2 py-1 text-xs"
                >
                  <option value="ANY">ANY</option>
                  <option value="ALL">ALL</option>
                </select>
              </label>
              <label className="flex items-center gap-1.5 text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={recommendedOnly && !broadenSearch}
                  disabled={broadenSearch}
                  onChange={(e) => setRecommendedOnly(e.target.checked)}
                />
                Recommended (Eligible only)
              </label>
              <label className="flex items-center gap-1.5 text-amber-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={broadenSearch}
                  onChange={(e) => {
                    const next = e.target.checked;
                    setBroadenSearch(next);
                    if (next) setRecommendedOnly(false);
                  }}
                />
                Broaden search (relax role &amp; India defaults)
              </label>
              <label className="flex items-center gap-1.5 text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={savedOnly}
                  onChange={(e) => setSavedOnly(e.target.checked)}
                />
                Saved jobs only
              </label>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={resetFilters}
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={() => loadJobs()}
                className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-500"
              >
                Apply Filters
              </button>
            </div>
          </div>
        </div>

        {relaxedFilters.length > 0 && (
          <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
            Broadened search active — relaxed filters: {relaxedFilters.join(", ")}.
          </div>
        )}

        <div className="space-y-4">
          {jobs.map((job) => {
            const match = job.matchResults?.[0];
            const source = job.sources?.[0];
            const isSaved = job.savedBy?.length > 0;

            return (
              <div
                key={job.id}
                className="bg-white rounded-xl border border-slate-200 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/jobs/${job.id}`}
                      className="text-lg font-semibold text-slate-900 hover:text-emerald-700"
                    >
                      {job.title}
                    </Link>
                    {match && (
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        {match.score}% Compatibility
                      </span>
                    )}
                    {match?.eligibilityDecision && (
                      <span
                        className={`px-2 py-0.5 rounded text-xs font-medium ${
                          match.eligibilityDecision === "ELIGIBLE"
                            ? "bg-emerald-50 text-emerald-700"
                            : match.eligibilityDecision === "REVIEW"
                              ? "bg-blue-50 text-blue-700"
                              : "bg-red-50 text-red-700"
                        }`}
                      >
                        {match.breakdown?.matchTier === "STRONG_MATCH"
                          ? "Strong Match"
                          : match.breakdown?.matchTier === "GOOD_MATCH"
                            ? "Good Match"
                            : match.breakdown?.matchTier === "POTENTIAL_MATCH"
                              ? "Potential Match"
                              : match.eligibilityDecision}
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded text-xs bg-slate-100 text-slate-700">
                      {job.workMode}
                    </span>
                    <span className="px-2 py-0.5 rounded text-xs bg-slate-100 text-slate-700">
                      {job.employmentType}
                    </span>
                  </div>
                  <p className="text-sm text-slate-600">
                    {job.company} • {job.locationText}
                    {job.countryCode ? ` (${job.countryCode})` : ""}
                    {job.experienceMinYears !== null
                      ? ` • ${job.experienceMinYears}${job.experienceMaxYears ? `-${job.experienceMaxYears}` : "+"} yrs`
                      : ""}
                    {job.salaryMin
                      ? ` • ${job.salaryCurrency ?? ""} ${job.salaryMin.toLocaleString()}${job.salaryMax ? `–${job.salaryMax.toLocaleString()}` : ""}`
                      : ""}
                  </p>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {job.skills?.slice(0, 8).map((s: any) => (
                      <span
                        key={s.id}
                        className="px-2 py-0.5 rounded text-xs bg-slate-50 border border-slate-200 text-slate-700"
                      >
                        {s.skillName}
                      </span>
                    ))}
                  </div>
                  <p className="text-xs text-slate-400 pt-1">
                    Source: {source?.sourceName ?? "indianapi"} •{" "}
                    {job.postedAt
                      ? `Posted ${new Date(job.postedAt).toLocaleDateString()}`
                      : `First discovered ${new Date(job.discoveredAt).toLocaleDateString()}`}{" "}
                    • Verified {new Date(job.lastVerifiedAt).toLocaleDateString()}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    onClick={() => handleToggleSave(job.id)}
                    className={`p-2 rounded-lg border text-sm ${
                      isSaved
                        ? "bg-amber-50 border-amber-300 text-amber-700"
                        : "border-slate-300 text-slate-600 hover:bg-slate-50"
                    }`}
                    title="Save job"
                  >
                    <Bookmark className="w-4 h-4" />
                  </button>
                  {source?.sourceUrl && (
                    <a
                      href={source.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-500"
                    >
                      Apply on Official Site <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                  <Link
                    href={`/jobs/${job.id}`}
                    className="px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800"
                  >
                    Inspect & Match
                  </Link>
                </div>
              </div>
            );
          })}
          {loading && jobs.length === 0 && (
            <div className="space-y-3">
              {[1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className="bg-white rounded-xl border border-slate-200 p-5 animate-pulse space-y-2.5"
                >
                  <div className="h-5 w-1/3 bg-slate-200 rounded" />
                  <div className="h-4 w-1/2 bg-slate-100 rounded" />
                  <div className="h-4 w-2/3 bg-slate-100 rounded" />
                </div>
              ))}
            </div>
          )}
          {!loading && jobs.length === 0 && (
            <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
              No jobs matched your filters. Try resetting filters or broadening your search.
            </div>
          )}
        </div>

        {externalSearches.length > 0 && (
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                External Portal &amp; Company Career Searches
              </h2>
              <p className="text-xs text-slate-500">
                External search links only — these portals do not provide direct listing APIs and
                are not counted in your indexed job totals or match scores.
              </p>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {externalSearches.map((ext) => (
                <a
                  key={ext.sourceId}
                  href={ext.searchUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-between gap-2 p-3 rounded-lg border border-slate-200 hover:border-emerald-400 hover:bg-slate-50 transition-colors"
                >
                  <div>
                    <p className="text-sm font-medium text-slate-900">{ext.label}</p>
                    <p className="text-xs text-slate-500">{ext.note}</p>
                  </div>
                  <ExternalLink className="w-4 h-4 text-slate-400 shrink-0" />
                </a>
              ))}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
