import { createHash } from "node:crypto";
import { EmploymentType, normalizeSkillList, WorkMode } from "@repo/contracts";
import { NormalizedJobRecord, RawJob } from "./types";

const SKILL_DICTIONARY = [
  "TypeScript",
  "JavaScript",
  "React",
  "Next.js",
  "Node.js",
  "NestJS",
  "Express",
  "Angular",
  "Vue",
  "Java",
  "Spring Boot",
  "Spring",
  "Python",
  "Django",
  "Flask",
  "FastAPI",
  "Go",
  "Rust",
  "C++",
  "C#",
  ".NET",
  "SQL",
  "PostgreSQL",
  "MySQL",
  "MongoDB",
  "Prisma",
  "Redis",
  "BullMQ",
  "Docker",
  "Kubernetes",
  "Tailwind CSS",
  "HTML",
  "CSS",
  "GraphQL",
  "REST API",
  "Microservices",
  "AWS",
  "Linux",
  "CI/CD",
  "Jenkins",
  "Terraform",
  "Git",
  "Vitest",
  "Playwright",
];

function stripHtml(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function inferCountryCode(locationText: string, sourceName?: string): string | null {
  const lower = locationText.toLowerCase();
  if (
    /\b(india|bengaluru|bangalore|hyderabad|pune|mumbai|delhi|new delhi|ncr|chennai|noida|gurgaon|gurugram|kolkata|ahmedabad|jaipur|kochi|cochin|chandigarh|indore|coimbatore|mysuru|mysore|visakhapatnam|vizag|thiruvananthapuram|trivandrum|bhubaneswar|nagpur|surat|lucknow|karnataka|maharashtra|tamil nadu|telangana|haryana|uttar pradesh|gujarat|west bengal|kerala|rajasthan)\b/.test(
      lower
    )
  ) {
    return "IN";
  }
  if (/\b(singapore)\b/.test(lower)) return "SG";
  if (/\b(germany|berlin|munich)\b/.test(lower)) return "DE";
  if (/\b(uk|united kingdom|london)\b/.test(lower)) return "GB";
  if (/\b(usa|united states|san francisco|new york|austin|seattle)\b/.test(lower)) return "US";
  if (sourceName === "indianapi") return "IN";
  return null;
}

function inferCity(locationText: string): string | null {
  const knownCities: Array<[string, string]> = [
    ["Bengaluru", "Bengaluru"],
    ["Bangalore", "Bengaluru"],
    ["Hyderabad", "Hyderabad"],
    ["Pune", "Pune"],
    ["Mumbai", "Mumbai"],
    ["Chennai", "Chennai"],
    ["New Delhi", "Delhi"],
    ["Delhi", "Delhi"],
    ["Noida", "Noida"],
    ["Gurugram", "Gurugram"],
    ["Gurgaon", "Gurugram"],
    ["Kolkata", "Kolkata"],
    ["Ahmedabad", "Ahmedabad"],
    ["Jaipur", "Jaipur"],
    ["Kochi", "Kochi"],
    ["Cochin", "Kochi"],
    ["Chandigarh", "Chandigarh"],
    ["Indore", "Indore"],
    ["Coimbatore", "Coimbatore"],
    ["Mysuru", "Mysuru"],
    ["Mysore", "Mysuru"],
    ["Visakhapatnam", "Visakhapatnam"],
    ["Vizag", "Visakhapatnam"],
    ["Thiruvananthapuram", "Thiruvananthapuram"],
    ["London", "London"],
    ["Berlin", "Berlin"],
    ["Singapore", "Singapore"],
    ["San Francisco", "San Francisco"],
    ["New York", "New York"],
  ];
  const lower = locationText.toLowerCase();
  for (const [pattern, canonical] of knownCities) {
    if (lower.includes(pattern.toLowerCase())) {
      return canonical;
    }
  }
  return null;
}

function inferWorkMode(raw: RawJob): WorkMode {
  const combined = `${raw.locationText} ${raw.title}`.toLowerCase();
  if (raw.isRemoteHint || /\bremote\b/.test(combined)) return "REMOTE";
  if (/\bhybrid\b/.test(combined)) return "HYBRID";
  if (/\bonsite|on-site|in-office\b/.test(combined)) return "ONSITE";
  return "UNKNOWN";
}

function inferEmploymentType(raw: RawJob): EmploymentType {
  const combined = `${raw.title} ${raw.employmentTypeHint ?? ""}`.toLowerCase();
  if (/\bintern\b|\binternship\b/.test(combined)) return "INTERNSHIP";
  if (/\bcontract\b/.test(combined)) return "CONTRACT";
  if (/\bpart[\s-]?time\b/.test(combined)) return "PART_TIME";
  return "FULL_TIME";
}

function inferExperienceRange(text: string): { min: number | null; max: number | null } {
  const rangeMatch = text.match(/(\d+)\s*(?:-|to)\s*(\d+)\s*\+?\s*years?/i);
  if (rangeMatch) {
    return { min: Number(rangeMatch[1]), max: Number(rangeMatch[2]) };
  }
  const minMatch = text.match(/(\d+)\s*\+?\s*years?\s*(?:of)?\s*experience/i);
  if (minMatch) {
    return { min: Number(minMatch[1]), max: null };
  }
  if (/\b(intern|fresher|entry[\s-]?level|graduate|junior)\b/i.test(text)) {
    return { min: 0, max: 2 };
  }
  return { min: null, max: null };
}

function inferSalaryRange(
  text: string,
  countryCode: string | null
): { min: number | null; max: number | null; currency: string | null } {
  if (/not\s+disclosed/i.test(text)) {
    return { min: null, max: null, currency: null };
  }

  // e.g. "6-10 LPA" or "6 to 10 LPA" or "8 LPA"
  const lpaRange = text.match(/(\d+(?:\.\d+)?)\s*(?:-|to)\s*(\d+(?:\.\d+)?)\s*lpa\b/i);
  if (lpaRange) {
    return {
      min: Math.round(Number(lpaRange[1]) * 100000),
      max: Math.round(Number(lpaRange[2]) * 100000),
      currency: "INR",
    };
  }
  const lpaSingle = text.match(/(\d+(?:\.\d+)?)\s*lpa\b/i);
  if (lpaSingle) {
    const val = Math.round(Number(lpaSingle[1]) * 100000);
    return { min: val, max: val, currency: "INR" };
  }

  // e.g. "₹8,00,000 - ₹12,00,000" or "INR 8,00,000 - 12,00,000" or monthly "₹40,000/month"
  const inrMatch = text.match(
    /(?:₹|inr|rs\.?)\s*([\d,]+)(?:\s*(?:-|to|–)\s*(?:₹|inr|rs\.?)?\s*([\d,]+))?(?:\s*\/?\s*(month|mo|annum|year|yr))?/i
  );
  if (inrMatch) {
    const rawMin = Number(inrMatch[1].replace(/,/g, ""));
    const rawMax = inrMatch[2] ? Number(inrMatch[2].replace(/,/g, "")) : rawMin;
    const isMonthly = Boolean(inrMatch[3] && /month|mo/i.test(inrMatch[3]));
    const multiplier = isMonthly ? 12 : 1;
    if (Number.isFinite(rawMin) && rawMin > 0) {
      return {
        min: Math.round(rawMin * multiplier),
        max: Math.round((Number.isFinite(rawMax) && rawMax >= rawMin ? rawMax : rawMin) * multiplier),
        currency: "INR",
      };
    }
  }

  return { min: null, max: null, currency: countryCode === "IN" ? null : null };
}

export function normalizeRawJob(raw: RawJob): NormalizedJobRecord {
  const description = stripHtml(raw.descriptionHtmlOrText);
  const fullCorpus = `${raw.title} ${description}`;
  const matchedSkills = SKILL_DICTIONARY.filter((skill) =>
    new RegExp(`\\b${skill.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(fullCorpus)
  );
  const normalizedUnique = normalizeSkillList(matchedSkills);
  const exp = inferExperienceRange(fullCorpus);
  const countryCode = inferCountryCode(raw.locationText, raw.sourceName);
  const city = inferCity(raw.locationText);
  const salary = inferSalaryRange(fullCorpus, countryCode);

  const fingerprint = createHash("sha256")
    .update(
      `${raw.company.toLowerCase().trim()}|${raw.title.toLowerCase().trim()}|${raw.locationText.toLowerCase().trim()}`
    )
    .digest("hex");

  return {
    title: raw.title.trim(),
    normalizedTitle: raw.title.trim().toLowerCase(),
    company: raw.company.trim(),
    description,
    requiredSkills: normalizedUnique.slice(0, 5),
    preferredSkills: normalizedUnique.slice(5),
    responsibilities: description
      .split(/[.!?]\s+/)
      .filter((s) => s.length > 25 && s.length < 180)
      .slice(0, 4),
    experienceMinYears: exp.min,
    experienceMaxYears: exp.max,
    employmentType: inferEmploymentType(raw),
    workMode: inferWorkMode(raw),
    locationText: raw.locationText,
    city,
    countryCode,
    salaryMin: salary.min,
    salaryMax: salary.max,
    salaryCurrency: salary.currency,
    postedAt: raw.postedAt && !Number.isNaN(Date.parse(raw.postedAt)) ? new Date(raw.postedAt) : null,
    sourceUpdatedAt:
      raw.updatedAt && !Number.isNaN(Date.parse(raw.updatedAt)) ? new Date(raw.updatedAt) : null,
    lastVerifiedAt: new Date(),
    sourceName: raw.sourceName,
    sourceJobId: raw.sourceJobId,
    sourceUrl: raw.sourceUrl,
    contentFingerprint: fingerprint,
  };
}

export function deduplicateNormalizedJobs(jobs: NormalizedJobRecord[]): Array<{
  primary: NormalizedJobRecord;
  additionalSources: Array<{ sourceName: string; sourceJobId: string; sourceUrl: string }>;
}> {
  const byFingerprint = new Map<
    string,
    {
      primary: NormalizedJobRecord;
      additionalSources: Array<{ sourceName: string; sourceJobId: string; sourceUrl: string }>;
    }
  >();

  for (const job of jobs) {
    const existing = byFingerprint.get(job.contentFingerprint);
    if (!existing) {
      byFingerprint.set(job.contentFingerprint, { primary: job, additionalSources: [] });
    } else if (
      existing.primary.sourceName !== job.sourceName ||
      existing.primary.sourceJobId !== job.sourceJobId
    ) {
      existing.additionalSources.push({
        sourceName: job.sourceName,
        sourceJobId: job.sourceJobId,
        sourceUrl: job.sourceUrl,
      });
    }
  }

  return Array.from(byFingerprint.values());
}
