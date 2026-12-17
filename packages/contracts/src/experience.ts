export type DatePrecision = "MONTH" | "YEAR";

export interface ParsedResumeDate {
  year: number;
  month: number; // 1..12
  precision: DatePrecision;
}

export interface ExperienceIntervalInput {
  startDate: string;
  endDate?: string | null;
  isCurrent?: boolean;
  isInternship?: boolean;
  verified?: boolean;
}

export interface ExperienceCalculationResult {
  verifiedProfessionalMonths: number;
  verifiedProfessionalYears: number;
  verifiedYearsPart: number;
  verifiedMonthsPart: number;
  unverifiedProfessionalMonths: number;
  internshipMonths: number;
  hasYearOnlyPrecision: boolean;
  invalidOrMissingDatesCount: number;
}

const MONTH_MAP: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

/**
 * Parses common resume date formats without inventing missing months.
 * Supports: YYYY-MM, MM/YYYY, Mon YYYY, Mon -YYYY, Month YYYY, and YYYY.
 */
export function parseResumeDate(
  raw: string | null | undefined,
  isEnd = false
): ParsedResumeDate | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || /^(present|current|now|till\s*date)$/i.test(trimmed)) {
    return null;
  }

  // YYYY-MM or YYYY/MM
  const isoMonth = trimmed.match(/^(\d{4})[-/](\d{1,2})(?:[-/]\d{1,2})?$/);
  if (isoMonth) {
    const year = Number(isoMonth[1]);
    const month = Number(isoMonth[2]);
    if (year >= 1950 && year <= 2100 && month >= 1 && month <= 12) {
      return { year, month, precision: "MONTH" };
    }
  }

  // MM/YYYY or MM-YYYY
  const slashMonth = trimmed.match(/^(\d{1,2})[-/](\d{4})$/);
  if (slashMonth) {
    const month = Number(slashMonth[1]);
    const year = Number(slashMonth[2]);
    if (year >= 1950 && year <= 2100 && month >= 1 && month <= 12) {
      return { year, month, precision: "MONTH" };
    }
  }

  // Mon YYYY, Mon -YYYY, Month YYYY
  const namedMonth = trimmed.match(/^([A-Za-z]+)\s*[-,]?\s*(\d{4})$/);
  if (namedMonth) {
    const month = MONTH_MAP[namedMonth[1].toLowerCase()];
    const year = Number(namedMonth[2]);
    if (month && year >= 1950 && year <= 2100) {
      return { year, month, precision: "MONTH" };
    }
  }

  // Year-only YYYY (preserve YEAR precision; do not invent a specific month)
  const yearOnly = trimmed.match(/^(\d{4})$/);
  if (yearOnly) {
    const year = Number(yearOnly[1]);
    if (year >= 1950 && year <= 2100) {
      return { year, month: isEnd ? 12 : 1, precision: "YEAR" };
    }
  }

  return null;
}

function toMonthIndex(year: number, month: number): number {
  return year * 12 + (month - 1);
}

function mergeMonthIntervals(intervals: Array<[number, number]>): number {
  if (intervals.length === 0) return 0;
  const sorted = [...intervals].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged: Array<[number, number]> = [sorted[0]];

  for (let i = 1; i < sorted.length; i++) {
    const [start, end] = sorted[i];
    const last = merged[merged.length - 1];
    if (start <= last[1] + 1) {
      last[1] = Math.max(last[1], end);
    } else {
      merged.push([start, end]);
    }
  }

  return merged.reduce((total, [s, e]) => total + (e - s + 1), 0);
}

/**
 * Calculates verified professional experience by merging overlapping intervals,
 * keeping internships separate, and preserving year-only precision flags.
 */
export function calculateVerifiedExperience(
  experiences: ExperienceIntervalInput[],
  referenceDate: Date = new Date()
): ExperienceCalculationResult {
  const refYear = referenceDate.getUTCFullYear();
  const refMonth = referenceDate.getUTCMonth() + 1;
  const refIdx = toMonthIndex(refYear, refMonth);

  const verifiedProfIntervals: Array<[number, number]> = [];
  const unverifiedProfIntervals: Array<[number, number]> = [];
  const internshipIntervals: Array<[number, number]> = [];
  let hasYearOnlyPrecision = false;
  let invalidOrMissingDatesCount = 0;

  for (const exp of experiences) {
    const start = parseResumeDate(exp.startDate, false);
    if (!start) {
      invalidOrMissingDatesCount++;
      continue;
    }

    let endIdx: number;
    if (exp.isCurrent || /^(present|current|now|till\s*date)$/i.test((exp.endDate ?? "").trim())) {
      endIdx = refIdx;
    } else if (!exp.endDate || !exp.endDate.trim()) {
      invalidOrMissingDatesCount++;
      continue;
    } else {
      const parsedEnd = parseResumeDate(exp.endDate, true);
      if (!parsedEnd) {
        invalidOrMissingDatesCount++;
        continue;
      }
      if (parsedEnd.precision === "YEAR") {
        hasYearOnlyPrecision = true;
      }
      endIdx = toMonthIndex(parsedEnd.year, parsedEnd.month);
    }

    if (start.precision === "YEAR") {
      hasYearOnlyPrecision = true;
    }

    const startIdx = toMonthIndex(start.year, start.month);
    if (endIdx < startIdx) {
      invalidOrMissingDatesCount++;
      continue;
    }

    if (exp.isInternship) {
      if (exp.verified !== false) {
        internshipIntervals.push([startIdx, endIdx]);
      }
    } else if (exp.verified) {
      verifiedProfIntervals.push([startIdx, endIdx]);
    } else {
      unverifiedProfIntervals.push([startIdx, endIdx]);
    }
  }

  const verifiedProfessionalMonths = mergeMonthIntervals(verifiedProfIntervals);
  const unverifiedProfessionalMonths = mergeMonthIntervals(unverifiedProfIntervals);
  const internshipMonths = mergeMonthIntervals(internshipIntervals);

  return {
    verifiedProfessionalMonths,
    verifiedProfessionalYears: Number((verifiedProfessionalMonths / 12).toFixed(2)),
    verifiedYearsPart: Math.floor(verifiedProfessionalMonths / 12),
    verifiedMonthsPart: verifiedProfessionalMonths % 12,
    unverifiedProfessionalMonths,
    internshipMonths,
    hasYearOnlyPrecision,
    invalidOrMissingDatesCount,
  };
}
