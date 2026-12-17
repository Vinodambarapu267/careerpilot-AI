"use client";

import { useEffect, useState } from "react";
import { Check, Download, FileUp, Plus, RefreshCw, Save, Trash2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { apiFetch, getApiDownloadUrl, getStoredToken } from "@/lib/api";

export default function ProfilePage() {
  const [profile, setProfile] = useState<any>(null);
  const [documents, setDocuments] = useState<any[]>([]);
  const [extractionReview, setExtractionReview] = useState<{
    documentId: string;
    data: any;
  } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [savingPersona, setSavingPersona] = useState(false);

  // Persona form state
  const [fullName, setFullName] = useState("");
  const [headline, setHeadline] = useState("");
  const [summary, setSummary] = useState("");
  const [targetRolesText, setTargetRolesText] = useState("");
  const [primaryTargetRole, setPrimaryTargetRole] = useState("");
  const [acceptedAltRolesText, setAcceptedAltRolesText] = useState("");
  const [roleFamily, setRoleFamily] = useState("");
  const [seniorityLevel, setSeniorityLevel] = useState("UNKNOWN");
  const [currentCity, setCurrentCity] = useState("");
  const [currentCountry, setCurrentCountry] = useState("IN");
  const [targetCountriesText, setTargetCountriesText] = useState("IN");
  const [targetLocationsText, setTargetLocationsText] = useState("");
  const [workAuthText, setWorkAuthText] = useState("IN");
  const [totalExperienceYears, setTotalExperienceYears] = useState("0");
  const [isFresher, setIsFresher] = useState(false);
  const [noticePeriodDays, setNoticePeriodDays] = useState("");
  const [preferredWorkModes, setPreferredWorkModes] = useState<string[]>(["REMOTE", "HYBRID"]);
  const [preferredEmploymentTypes, setPreferredEmploymentTypes] = useState<string[]>(["FULL_TIME"]);
  const [expectedSalaryMin, setExpectedSalaryMin] = useState("");
  const [expectedSalaryMax, setExpectedSalaryMax] = useState("");
  const [salaryCurrency, setSalaryCurrency] = useState("INR");
  const [excludedSkillsText, setExcludedSkillsText] = useState("");
  const [excludedCompaniesText, setExcludedCompaniesText] = useState("");
  const [githubUrl, setGithubUrl] = useState("");
  const [linkedinUrl, setLinkedinUrl] = useState("");
  const [portfolioUrl, setPortfolioUrl] = useState("");

  // Sub-item add forms
  const [newSkill, setNewSkill] = useState("");
  const [expEmployer, setExpEmployer] = useState("");
  const [expTitle, setExpTitle] = useState("");
  const [expStart, setExpStart] = useState("2025-01");
  const [expEnd, setExpEnd] = useState("");
  const [expInternship, setExpInternship] = useState(false);
  const [expBullets, setExpBullets] = useState("");

  const [eduInst, setEduInst] = useState("");
  const [eduQual, setEduQual] = useState("");
  const [eduDates, setEduDates] = useState("");

  const [projName, setProjName] = useState("");
  const [projDesc, setProjDesc] = useState("");
  const [projTech, setProjTech] = useState("");

  function hydrateForm(p: any) {
    setFullName(p.user?.fullName ?? "");
    setHeadline(p.headline ?? "");
    setSummary(p.summary ?? "");
    setTargetRolesText((p.targetRoles ?? []).join(", "));
    setPrimaryTargetRole(p.primaryTargetRole ?? "");
    setAcceptedAltRolesText((p.acceptedAlternativeRoles ?? []).join(", "));
    setRoleFamily(p.roleFamily ?? "");
    setSeniorityLevel(p.seniorityLevel ?? "UNKNOWN");
    setCurrentCity(p.currentCity ?? "");
    setCurrentCountry(p.currentCountry ?? "IN");
    setTargetCountriesText((p.targetCountries ?? ["IN"]).join(", "));
    setTargetLocationsText((p.targetLocations ?? []).join(", "));
    setWorkAuthText((p.workAuthorizationCountries ?? ["IN"]).join(", "));
    setTotalExperienceYears(String(p.totalExperienceYears ?? 0));
    setIsFresher(Boolean(p.isFresher));
    setNoticePeriodDays(p.noticePeriodDays !== null && p.noticePeriodDays !== undefined ? String(p.noticePeriodDays) : "");
    setPreferredWorkModes(p.preferredWorkModes ?? ["REMOTE", "HYBRID"]);
    setPreferredEmploymentTypes(p.preferredEmploymentTypes ?? ["FULL_TIME"]);
    setExpectedSalaryMin(p.expectedSalaryMin ? String(p.expectedSalaryMin) : "");
    setExpectedSalaryMax(p.expectedSalaryMax ? String(p.expectedSalaryMax) : "");
    setSalaryCurrency(p.salaryCurrency ?? "INR");
    setExcludedSkillsText((p.excludedSkills ?? []).join(", "));
    setExcludedCompaniesText((p.excludedCompanies ?? []).join(", "));
    setGithubUrl(p.githubUrl ?? "");
    setLinkedinUrl(p.linkedinUrl ?? "");
    setPortfolioUrl(p.portfolioUrl ?? "");
  }

  async function loadAll() {
    const [p, d] = await Promise.all([apiFetch("/profile"), apiFetch("/documents")]);
    setProfile(p);
    setDocuments(d);
    hydrateForm(p);
  }

  useEffect(() => {
    loadAll().catch((err) => setErrMsg(err instanceof Error ? err.message : "Failed to load"));
  }, []);

  function splitCsv(val: string): string[] {
    return val
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }

  function toggleArrayItem(list: string[], setList: (v: string[]) => void, item: string) {
    setList(list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
  }

  async function handleSavePersona(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    setErrMsg(null);
    setSavingPersona(true);
    try {
      await apiFetch("/profile", {
        method: "PATCH",
        body: JSON.stringify({
          fullName,
          headline: headline || undefined,
          summary: summary || undefined,
          targetRoles: splitCsv(targetRolesText),
          primaryTargetRole: primaryTargetRole || undefined,
          acceptedAlternativeRoles: splitCsv(acceptedAltRolesText),
          roleFamily: roleFamily || undefined,
          seniorityLevel,
          currentCity: currentCity || undefined,
          currentCountry: currentCountry.toUpperCase().slice(0, 2) || "IN",
          targetCountries: splitCsv(targetCountriesText).map((c) => c.toUpperCase().slice(0, 2)),
          targetLocations: splitCsv(targetLocationsText),
          workAuthorizationCountries: splitCsv(workAuthText).map((c) =>
            c.toUpperCase().slice(0, 2)
          ),
          totalExperienceYears: Number(totalExperienceYears) || 0,
          isFresher,
          noticePeriodDays: noticePeriodDays ? Number(noticePeriodDays) : null,
          preferredWorkModes,
          preferredEmploymentTypes,
          expectedSalaryMin: expectedSalaryMin ? Number(expectedSalaryMin) : null,
          expectedSalaryMax: expectedSalaryMax ? Number(expectedSalaryMax) : null,
          salaryCurrency: salaryCurrency || "INR",
          excludedSkills: splitCsv(excludedSkillsText),
          excludedCompanies: splitCsv(excludedCompaniesText),
          githubUrl: githubUrl || "",
          linkedinUrl: linkedinUrl || "",
          portfolioUrl: portfolioUrl || "",
        }),
      });
      const recalc = await apiFetch<{ recalculated: number }>("/matches/recalculate", {
        method: "POST",
      });
      setMsg(
        `Persona saved (new canonical profile version created) and ${recalc.recalculated} job compatibility scores recalculated.`
      );
      await loadAll();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : "Failed to save persona");
    } finally {
      setSavingPersona(false);
    }
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setMsg(null);
    setErrMsg(null);
    const form = new FormData();
    form.append("file", file);
    try {
      const doc = await apiFetch<any>("/documents", {
        method: "POST",
        headers: { "Idempotency-Key": `${file.name}-${file.size}-${Date.now()}` },
        body: form,
      });
      setMsg(
        `Uploaded "${doc.filename}" and extracting all resume details for review...`
      );
      await loadAll();
      await handleExtract(doc.id);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : "Upload failed");
    }
  }

  async function handleExtract(documentId: string) {
    setMsg(null);
    setErrMsg(null);
    try {
      const ext = await apiFetch<any>(`/documents/${documentId}/extract`, { method: "POST" });
      setExtractionReview({ documentId, data: ext.extractedData });
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : "Extraction failed");
    }
  }

  async function handleConfirmExtraction() {
    if (!extractionReview) return;
    await apiFetch(`/documents/${extractionReview.documentId}/confirm-extraction`, {
      method: "POST",
      body: JSON.stringify(extractionReview.data),
    });
    await apiFetch("/matches/recalculate", { method: "POST" }).catch(() => undefined);
    setExtractionReview(null);
    setMsg(
      "All extracted details (summary/objective, location, links, skills, experience, education, projects) merged into your persona and job matches updated."
    );
    await loadAll();
  }

  async function handleAddSkill(e: React.FormEvent) {
    e.preventDefault();
    if (!newSkill.trim()) return;
    await apiFetch("/profile/skills", {
      method: "POST",
      body: JSON.stringify({ name: newSkill.trim(), verified: true, provenance: "USER_ENTERED" }),
    });
    setNewSkill("");
    await loadAll();
  }

  async function handleDeleteSkill(id: string) {
    await apiFetch(`/profile/skills/${id}`, { method: "DELETE" });
    await loadAll();
  }

  async function handleAddExperience(e: React.FormEvent) {
    e.preventDefault();
    if (!expEmployer.trim() || !expTitle.trim()) return;
    await apiFetch("/profile/experience", {
      method: "POST",
      body: JSON.stringify({
        employer: expEmployer.trim(),
        title: expTitle.trim(),
        startDate: expStart.trim() || "2025-01",
        endDate: expEnd.trim() || null,
        isCurrent: !expEnd.trim(),
        isInternship: expInternship,
        bullets: expBullets
          .split("\n")
          .map((b) => b.trim())
          .filter(Boolean),
        verified: true,
        provenance: "USER_ENTERED",
      }),
    });
    setExpEmployer("");
    setExpTitle("");
    setExpEnd("");
    setExpBullets("");
    await loadAll();
  }

  async function handleDeleteExperience(id: string) {
    await apiFetch(`/profile/experience/${id}`, { method: "DELETE" });
    await loadAll();
  }

  async function handleAddEducation(e: React.FormEvent) {
    e.preventDefault();
    if (!eduInst.trim() || !eduQual.trim()) return;
    await apiFetch("/profile/education", {
      method: "POST",
      body: JSON.stringify({
        institution: eduInst.trim(),
        qualification: eduQual.trim(),
        dates: eduDates.trim() || undefined,
        verified: true,
        provenance: "USER_ENTERED",
      }),
    });
    setEduInst("");
    setEduQual("");
    setEduDates("");
    await loadAll();
  }

  async function handleDeleteEducation(id: string) {
    await apiFetch(`/profile/education/${id}`, { method: "DELETE" });
    await loadAll();
  }

  async function handleAddProject(e: React.FormEvent) {
    e.preventDefault();
    if (!projName.trim() || !projDesc.trim()) return;
    await apiFetch("/profile/projects", {
      method: "POST",
      body: JSON.stringify({
        name: projName.trim(),
        description: projDesc.trim(),
        technologies: splitCsv(projTech),
        verified: true,
        provenance: "USER_ENTERED",
      }),
    });
    setProjName("");
    setProjDesc("");
    setProjTech("");
    await loadAll();
  }

  async function handleDeleteProject(id: string) {
    await apiFetch(`/profile/projects/${id}`, { method: "DELETE" });
    await loadAll();
  }

  async function handleDownloadDoc(docId: string, filename: string) {
    const token = getStoredToken();
    const res = await fetch(getApiDownloadUrl(`/documents/${docId}/download`), {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      credentials: "include",
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleSetPrimary(docId: string, filename: string) {
    setMsg(null);
    setErrMsg(null);
    await apiFetch(`/documents/${docId}/set-primary`, { method: "POST" });
    setMsg(`Set "${filename}" as primary resume.`);
    await loadAll();
  }

  async function handleDeleteDoc(docId: string, filename: string) {
    setMsg(null);
    setErrMsg(null);
    try {
      await apiFetch(`/documents/${docId}`, { method: "DELETE" });
      if (extractionReview?.documentId === docId) {
        setExtractionReview(null);
      }
      setMsg(`Deleted resume "${filename}".`);
      await loadAll();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : "Failed to delete resume");
    }
  }

  return (
    <AppShell>
      <div className="max-w-5xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Candidate Persona & Documents</h1>
          <p className="text-sm text-slate-500">
            Edit your name, target roles, experience, location, work authorization, skills, and
            projects. Saving recalculates job compatibility scores against your verified profile.
          </p>
        </div>

        {msg && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-900">
            {msg}
          </div>
        )}
        {errMsg && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-900">
            {errMsg}
          </div>
        )}

        <form
          onSubmit={handleSavePersona}
          className="bg-white rounded-xl border border-slate-200 p-6 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h2 className="font-semibold text-slate-900">
                Core Persona Details {profile ? `(Version ${profile.activeVersionNumber})` : ""}
              </h2>
              <p className="text-xs text-slate-500">
                Target roles, work authorization, experience, and preferences directly improve match
                accuracy.
              </p>
            </div>
            <button
              type="submit"
              disabled={savingPersona}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-500 disabled:opacity-50"
            >
              {savingPersona ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              {savingPersona ? "Saving..." : "Save Persona & Recalculate Matches"}
            </button>
          </div>

          <div className="grid sm:grid-cols-2 gap-4 text-sm">
            <div>
              <label className="block text-xs font-medium text-slate-700">Full Name</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Headline</label>
              <input
                type="text"
                placeholder="e.g. Full Stack TypeScript & React Developer"
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700">
                Professional Summary
              </label>
              <textarea
                rows={3}
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Primary Target Role
              </label>
              <input
                type="text"
                placeholder="e.g. Java Backend Developer"
                value={primaryTargetRole}
                onChange={(e) => setPrimaryTargetRole(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Accepted Alternative Roles (comma-separated)
              </label>
              <input
                type="text"
                placeholder="Backend Developer, Java Software Engineer"
                value={acceptedAltRolesText}
                onChange={(e) => setAcceptedAltRolesText(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700">Role Family</label>
                <select
                  value={roleFamily}
                  onChange={(e) => setRoleFamily(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="">Auto-detect from target role</option>
                  <option value="JAVA_BACKEND">Java Backend</option>
                  <option value="BACKEND">Backend</option>
                  <option value="FRONTEND">Frontend</option>
                  <option value="FULLSTACK">Fullstack</option>
                  <option value="GENERAL_SOFTWARE">General Software</option>
                  <option value="DATA_ML">Data / ML</option>
                  <option value="DEVOPS_CLOUD">DevOps / Cloud</option>
                  <option value="QA_TEST">QA / Test</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Seniority Level</label>
                <select
                  value={seniorityLevel}
                  onChange={(e) => setSeniorityLevel(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="UNKNOWN">Unspecified</option>
                  <option value="INTERN">Intern</option>
                  <option value="FRESHER">Fresher (0-1 yrs)</option>
                  <option value="JUNIOR">Junior (1-3 yrs)</option>
                  <option value="MID">Mid-level (3-5 yrs)</option>
                  <option value="SENIOR">Senior (5+ yrs)</option>
                  <option value="LEAD">Lead / Staff</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Target Roles (comma-separated)
              </label>
              <input
                type="text"
                placeholder="Software Engineer, Full Stack Developer"
                value={targetRolesText}
                onChange={(e) => setTargetRolesText(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Total Experience (Years)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  max={50}
                  value={totalExperienceYears}
                  onChange={(e) => setTotalExperienceYears(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Notice Period (Days)
                </label>
                <input
                  type="number"
                  min={0}
                  max={365}
                  placeholder="0 = Immediate"
                  value={noticePeriodDays}
                  onChange={(e) => setNoticePeriodDays(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Current City</label>
              <input
                type="text"
                placeholder="Bengaluru"
                value={currentCity}
                onChange={(e) => setCurrentCity(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Current Country (ISO-2)
                </label>
                <input
                  type="text"
                  maxLength={2}
                  value={currentCountry}
                  onChange={(e) => setCurrentCountry(e.target.value.toUpperCase())}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Work Auth Countries
                </label>
                <input
                  type="text"
                  placeholder="IN, SG"
                  value={workAuthText}
                  onChange={(e) => setWorkAuthText(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Target Countries (comma-separated ISO-2)
              </label>
              <input
                type="text"
                placeholder="IN, SG, DE"
                value={targetCountriesText}
                onChange={(e) => setTargetCountriesText(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Target Cities / Locations
              </label>
              <input
                type="text"
                placeholder="Bengaluru, Hyderabad, Remote"
                value={targetLocationsText}
                onChange={(e) => setTargetLocationsText(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Preferred Work Modes
              </label>
              <div className="flex flex-wrap gap-3 text-xs">
                {["REMOTE", "HYBRID", "ONSITE", "FLEXIBLE"].map((wm) => (
                  <label key={wm} className="flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={preferredWorkModes.includes(wm)}
                      onChange={() =>
                        toggleArrayItem(preferredWorkModes, setPreferredWorkModes, wm)
                      }
                    />
                    {wm}
                  </label>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Preferred Employment Types
              </label>
              <div className="flex flex-wrap gap-3 text-xs">
                {["FULL_TIME", "INTERNSHIP", "CONTRACT", "PART_TIME"].map((et) => (
                  <label key={et} className="flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={preferredEmploymentTypes.includes(et)}
                      onChange={() =>
                        toggleArrayItem(preferredEmploymentTypes, setPreferredEmploymentTypes, et)
                      }
                    />
                    {et}
                  </label>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-700">Min Salary</label>
                <input
                  type="number"
                  value={expectedSalaryMin}
                  onChange={(e) => setExpectedSalaryMin(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Max Salary</label>
                <input
                  type="number"
                  value={expectedSalaryMax}
                  onChange={(e) => setExpectedSalaryMax(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Currency</label>
                <input
                  type="text"
                  value={salaryCurrency}
                  onChange={(e) => setSalaryCurrency(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                />
              </div>
            </div>

            <div className="flex items-center pt-4">
              <label className="flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isFresher}
                  onChange={(e) => setIsFresher(e.target.checked)}
                />
                Fresher / Entry-level candidate (uses internship & project-friendly matching)
              </label>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                Excluded Skills (never match)
              </label>
              <input
                type="text"
                placeholder="PHP, COBOL"
                value={excludedSkillsText}
                onChange={(e) => setExcludedSkillsText(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Excluded Companies</label>
              <input
                type="text"
                value={excludedCompaniesText}
                onChange={(e) => setExcludedCompaniesText(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="sm:col-span-2 grid sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700">GitHub URL</label>
                <input
                  type="url"
                  placeholder="https://github.com/..."
                  value={githubUrl}
                  onChange={(e) => setGithubUrl(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">LinkedIn URL</label>
                <input
                  type="url"
                  placeholder="https://linkedin.com/in/..."
                  value={linkedinUrl}
                  onChange={(e) => setLinkedinUrl(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Portfolio URL</label>
                <input
                  type="url"
                  placeholder="https://..."
                  value={portfolioUrl}
                  onChange={(e) => setPortfolioUrl(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>
          </div>
        </form>

        {/* Skills */}
        {profile && (
          <section className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
            <h2 className="font-semibold text-slate-900">Verified Skills</h2>
            <form onSubmit={handleAddSkill} className="flex gap-2 max-w-md">
              <input
                type="text"
                placeholder="Add skill (e.g. Docker, TypeScript)"
                value={newSkill}
                onChange={(e) => setNewSkill(e.target.value)}
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium"
              >
                <Plus className="w-4 h-4" /> Add
              </button>
            </form>
            <div className="flex flex-wrap gap-2">
              {profile.skills?.map((sk: any) => (
                <span
                  key={sk.id}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-slate-100 text-slate-800 border border-slate-200"
                >
                  {sk.name}
                  <button
                    onClick={() => handleDeleteSkill(sk.id)}
                    className="text-slate-400 hover:text-red-600"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          </section>
        )}

        {/* Experience */}
        {profile && (
          <section className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
            <h2 className="font-semibold text-slate-900">Work Experience & Internships</h2>
            <div className="space-y-3">
              {profile.experiences?.map((exp: any) => (
                <div
                  key={exp.id}
                  className="p-3.5 rounded-lg border border-slate-200 flex justify-between gap-3 text-sm"
                >
                  <div>
                    <p className="font-semibold text-slate-900">
                      {exp.title} — {exp.employer}{" "}
                      {exp.isInternship && (
                        <span className="ml-1 px-2 py-0.5 text-[10px] rounded bg-blue-50 text-blue-700">
                          Internship
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-slate-500">
                      {exp.startDate} – {exp.isCurrent ? "Present" : exp.endDate ?? ""}
                    </p>
                    <ul className="list-disc pl-5 mt-1 text-xs text-slate-700">
                      {exp.bullets?.map((b: any) => (
                        <li key={b.id}>{b.text}</li>
                      ))}
                    </ul>
                  </div>
                  <button
                    onClick={() => handleDeleteExperience(exp.id)}
                    className="text-slate-400 hover:text-red-600 self-start"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>

            <form
              onSubmit={handleAddExperience}
              className="grid sm:grid-cols-2 gap-3 pt-3 border-t border-slate-100 text-xs"
            >
              <input
                type="text"
                placeholder="Company / Employer"
                value={expEmployer}
                onChange={(e) => setExpEmployer(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2"
              />
              <input
                type="text"
                placeholder="Job Title"
                value={expTitle}
                onChange={(e) => setExpTitle(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2"
              />
              <input
                type="text"
                placeholder="Start Date (YYYY-MM)"
                value={expStart}
                onChange={(e) => setExpStart(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2"
              />
              <input
                type="text"
                placeholder="End Date (leave blank if current)"
                value={expEnd}
                onChange={(e) => setExpEnd(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2"
              />
              <textarea
                rows={2}
                placeholder="Achievement bullets (one per line)"
                value={expBullets}
                onChange={(e) => setExpBullets(e.target.value)}
                className="sm:col-span-2 rounded-lg border border-slate-300 px-3 py-2"
              />
              <div className="sm:col-span-2 flex items-center justify-between">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={expInternship}
                    onChange={(e) => setExpInternship(e.target.checked)}
                  />
                  Mark as Internship
                </label>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 px-4 py-2 rounded-lg bg-slate-900 text-white font-medium"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Experience
                </button>
              </div>
            </form>
          </section>
        )}

        {/* Education & Projects */}
        {profile && (
          <div className="grid md:grid-cols-2 gap-6">
            <section className="bg-white rounded-xl border border-slate-200 p-6 space-y-3">
              <h2 className="font-semibold text-slate-900">Education</h2>
              {profile.education?.map((ed: any) => (
                <div
                  key={ed.id}
                  className="p-2.5 rounded-lg border border-slate-200 flex justify-between text-xs"
                >
                  <div>
                    <p className="font-semibold">{ed.qualification}</p>
                    <p className="text-slate-500">
                      {ed.institution} {ed.dates ? `(${ed.dates})` : ""}
                    </p>
                  </div>
                  <button
                    onClick={() => handleDeleteEducation(ed.id)}
                    className="text-slate-400 hover:text-red-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
              <form onSubmit={handleAddEducation} className="space-y-2 pt-2 text-xs">
                <input
                  type="text"
                  placeholder="Institution"
                  value={eduInst}
                  onChange={(e) => setEduInst(e.target.value)}
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5"
                />
                <input
                  type="text"
                  placeholder="Degree / Qualification"
                  value={eduQual}
                  onChange={(e) => setEduQual(e.target.value)}
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5"
                />
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Dates (2022 - 2026)"
                    value={eduDates}
                    onChange={(e) => setEduDates(e.target.value)}
                    className="flex-1 rounded border border-slate-300 px-2.5 py-1.5"
                  />
                  <button
                    type="submit"
                    className="px-3 py-1.5 rounded bg-slate-900 text-white font-medium"
                  >
                    Add
                  </button>
                </div>
              </form>
            </section>

            <section className="bg-white rounded-xl border border-slate-200 p-6 space-y-3">
              <h2 className="font-semibold text-slate-900">Projects</h2>
              {profile.projects?.map((p: any) => (
                <div
                  key={p.id}
                  className="p-2.5 rounded-lg border border-slate-200 flex justify-between text-xs"
                >
                  <div>
                    <p className="font-semibold">{p.name}</p>
                    <p className="text-slate-600">{p.description}</p>
                    <p className="text-slate-400">{p.technologies?.join(", ")}</p>
                  </div>
                  <button
                    onClick={() => handleDeleteProject(p.id)}
                    className="text-slate-400 hover:text-red-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
              <form onSubmit={handleAddProject} className="space-y-2 pt-2 text-xs">
                <input
                  type="text"
                  placeholder="Project Name"
                  value={projName}
                  onChange={(e) => setProjName(e.target.value)}
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5"
                />
                <input
                  type="text"
                  placeholder="Short description"
                  value={projDesc}
                  onChange={(e) => setProjDesc(e.target.value)}
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5"
                />
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Tech (Next.js, Prisma)"
                    value={projTech}
                    onChange={(e) => setProjTech(e.target.value)}
                    className="flex-1 rounded border border-slate-300 px-2.5 py-1.5"
                  />
                  <button
                    type="submit"
                    className="px-3 py-1.5 rounded bg-slate-900 text-white font-medium"
                  >
                    Add
                  </button>
                </div>
              </form>
            </section>
          </div>
        )}

        {/* Documents */}
        <section className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-semibold text-slate-900">Uploaded Original Resumes</h2>
            <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium cursor-pointer hover:bg-slate-800">
              <FileUp className="w-4 h-4" /> Upload DOCX or PDF
              <input type="file" accept=".docx,.pdf" onChange={handleFileUpload} className="hidden" />
            </label>
          </div>

          <div className="space-y-2.5">
            {documents.map((doc) => (
              <div
                key={doc.id}
                className="p-3.5 rounded-lg border border-slate-200 flex flex-wrap items-center justify-between gap-3 text-sm"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <p className="font-medium text-slate-900">{doc.filename}</p>
                    {doc.isPrimary && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 text-emerald-800">
                        Primary
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded text-[10px] bg-slate-100 text-slate-600">
                      {doc.mimeType?.includes("wordprocessingml") ? "DOCX" : "PDF"}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500">
                    {(doc.sizeBytes / 1024).toFixed(1)} KB • Status: {doc.status} • SHA-256:{" "}
                    {doc.checksumSha256.slice(0, 12)}...
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {!doc.isPrimary && (
                    <button
                      onClick={() => handleSetPrimary(doc.id, doc.filename)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Set Primary
                    </button>
                  )}
                  <button
                    onClick={() => handleExtract(doc.id)}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-500"
                  >
                    Extract & Review
                  </button>
                  <button
                    onClick={() => handleDownloadDoc(doc.id, doc.filename)}
                    className="p-1.5 rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-50"
                    title="Download original resume"
                  >
                    <Download className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => handleDeleteDoc(doc.id, doc.filename)}
                    className="p-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50"
                    title="Delete resume"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
            {documents.length === 0 && (
              <p className="text-xs text-slate-500">
                No documents uploaded yet. Upload a synthetic .docx or .pdf from sample-data/resumes/.
              </p>
            )}
          </div>

          {extractionReview && (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 space-y-3 text-xs">
              <h3 className="font-semibold text-sm text-amber-950">
                Review Extracted Resume Details Before Updating Persona
              </h3>
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-medium text-amber-900">Full Name</label>
                  <input
                    type="text"
                    value={extractionReview.data.fullName ?? ""}
                    onChange={(e) =>
                      setExtractionReview({
                        ...extractionReview,
                        data: { ...extractionReview.data, fullName: e.target.value },
                      })
                    }
                    className="mt-1 w-full rounded border border-amber-300 bg-white px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="font-medium text-amber-900">Headline</label>
                  <input
                    type="text"
                    value={extractionReview.data.headline ?? ""}
                    onChange={(e) =>
                      setExtractionReview({
                        ...extractionReview,
                        data: { ...extractionReview.data, headline: e.target.value },
                      })
                    }
                    className="mt-1 w-full rounded border border-amber-300 bg-white px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="font-medium text-amber-900">City</label>
                  <input
                    type="text"
                    value={extractionReview.data.currentCity ?? ""}
                    onChange={(e) =>
                      setExtractionReview({
                        ...extractionReview,
                        data: { ...extractionReview.data, currentCity: e.target.value },
                      })
                    }
                    className="mt-1 w-full rounded border border-amber-300 bg-white px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="font-medium text-amber-900">Country (ISO-2)</label>
                  <input
                    type="text"
                    maxLength={2}
                    value={extractionReview.data.currentCountry ?? ""}
                    onChange={(e) =>
                      setExtractionReview({
                        ...extractionReview,
                        data: {
                          ...extractionReview.data,
                          currentCountry: e.target.value.toUpperCase(),
                        },
                      })
                    }
                    className="mt-1 w-full rounded border border-amber-300 bg-white px-2.5 py-1.5"
                  />
                </div>
              </div>
              <div>
                <label className="font-medium text-amber-900">
                  Professional Summary (extracted from Summary / Objective / About)
                </label>
                <textarea
                  rows={3}
                  value={extractionReview.data.summary ?? ""}
                  onChange={(e) =>
                    setExtractionReview({
                      ...extractionReview,
                      data: { ...extractionReview.data, summary: e.target.value },
                    })
                  }
                  className="mt-1 w-full rounded border border-amber-300 bg-white px-3 py-2"
                />
              </div>
              <div className="grid sm:grid-cols-2 gap-2 text-amber-900">
                <p>
                  <strong>Skills ({extractionReview.data.skills?.length ?? 0}):</strong>{" "}
                  {extractionReview.data.skills?.map((s: any) => s.name).join(", ") || "None"}
                </p>
                <p>
                  <strong>Links:</strong>{" "}
                  {[
                    extractionReview.data.links?.githubUrl,
                    extractionReview.data.links?.linkedinUrl,
                    extractionReview.data.links?.portfolioUrl,
                  ]
                    .filter(Boolean)
                    .join(" | ") || "None"}
                </p>
                <p>
                  <strong>Experience ({extractionReview.data.experiences?.length ?? 0}):</strong>{" "}
                  {extractionReview.data.experiences
                    ?.map((e: any) => `${e.title} @ ${e.employer}`)
                    .join("; ") || "None"}
                </p>
                <p>
                  <strong>Education ({extractionReview.data.education?.length ?? 0}):</strong>{" "}
                  {extractionReview.data.education
                    ?.map((ed: any) => `${ed.qualification} (${ed.institution})`)
                    .join("; ") || "None"}
                </p>
                <p>
                  <strong>Projects ({extractionReview.data.projects?.length ?? 0}):</strong>{" "}
                  {extractionReview.data.projects?.map((p: any) => p.name).join(", ") || "None"}
                </p>
                <p>
                  <strong>Certifications ({extractionReview.data.certifications?.length ?? 0}):</strong>{" "}
                  {extractionReview.data.certifications?.map((c: any) => c.name).join(", ") ||
                    "None"}
                </p>
              </div>
              <button
                onClick={handleConfirmExtraction}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-500"
              >
                <Check className="w-3.5 h-3.5" /> Confirm & Update Entire Persona
              </button>
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
