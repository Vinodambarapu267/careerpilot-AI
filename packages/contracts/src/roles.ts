export type RoleFamily =
  | "JAVA_BACKEND"
  | "BACKEND"
  | "FRONTEND"
  | "FULLSTACK"
  | "MOBILE"
  | "DATA_ML"
  | "DEVOPS_CLOUD"
  | "QA_TEST"
  | "PRODUCT_DESIGN"
  | "MECHANICAL_CORE"
  | "GENERAL_SOFTWARE"
  | "OTHER";

const ROLE_FAMILY_PATTERNS: Array<{ family: RoleFamily; pattern: RegExp }> = [
  {
    family: "JAVA_BACKEND",
    pattern: /\b(java|spring\s*boot|j2ee|hibernate|microservices.*java)\b/i,
  },
  {
    family: "FRONTEND",
    pattern: /\b(front[\s-]?end|react(\.js)?|angular|vue(\.js)?|next\.js|ui\s+developer|web\s+designer)\b/i,
  },
  {
    family: "FULLSTACK",
    pattern: /\b(full[\s-]?stack|mern|mean|software\s+development\s+engineer|sde)\b/i,
  },
  {
    family: "BACKEND",
    pattern: /\b(back[\s-]?end|node\.js|nestjs|django|flask|fastapi|golang|php|laravel|ruby\s+on\s+rails|api\s+developer|\.net)\b/i,
  },
  {
    family: "MOBILE",
    pattern: /\b(android|ios|swift|kotlin|flutter|react\s+native|mobile\s+(app\s+)?developer)\b/i,
  },
  {
    family: "DATA_ML",
    pattern: /\b(data\s+scientist|data\s+analyst|data\s+engineer|machine\s+learning|ml\s+engineer|ai\s+engineer|deep\s+learning|nlp|bi\s+analyst)\b/i,
  },
  {
    family: "DEVOPS_CLOUD",
    pattern: /\b(devops|sre|site\s+reliability|cloud\s+engineer|platform\s+engineer|kubernetes|terraform|aws\s+engineer)\b/i,
  },
  {
    family: "QA_TEST",
    pattern: /\b(qa|quality\s+assurance|sdet|test\s+engineer|automation\s+tester|manual\s+testing|selenium|playwright)\b/i,
  },
  {
    family: "PRODUCT_DESIGN",
    pattern: /\b(ui\/ux|ux\s+designer|ui\s+designer|product\s+designer|graphic\s+designer|product\s+manager)\b/i,
  },
  {
    family: "MECHANICAL_CORE",
    pattern: /\b(mechanical|automobile|civil|electrical|mechatronics|cad|solidworks|catia|apprentice\s+trainee)\b/i,
  },
  {
    family: "GENERAL_SOFTWARE",
    pattern: /\b(software\s+engineer|software\s+developer|programmer|graduate\s+engineer\s+trainee|associate\s+engineer)\b/i,
  },
];

const COMPATIBLE_ROLE_FAMILIES: Record<RoleFamily, RoleFamily[]> = {
  JAVA_BACKEND: ["JAVA_BACKEND", "BACKEND", "FULLSTACK", "GENERAL_SOFTWARE"],
  BACKEND: ["BACKEND", "JAVA_BACKEND", "FULLSTACK", "GENERAL_SOFTWARE"],
  FRONTEND: ["FRONTEND", "FULLSTACK", "GENERAL_SOFTWARE"],
  FULLSTACK: ["FULLSTACK", "BACKEND", "FRONTEND", "JAVA_BACKEND", "GENERAL_SOFTWARE"],
  MOBILE: ["MOBILE", "GENERAL_SOFTWARE"],
  DATA_ML: ["DATA_ML"],
  DEVOPS_CLOUD: ["DEVOPS_CLOUD", "BACKEND"],
  QA_TEST: ["QA_TEST"],
  PRODUCT_DESIGN: ["PRODUCT_DESIGN", "FRONTEND"],
  MECHANICAL_CORE: ["MECHANICAL_CORE"],
  GENERAL_SOFTWARE: ["GENERAL_SOFTWARE", "BACKEND", "FRONTEND", "FULLSTACK", "JAVA_BACKEND"],
  OTHER: ["OTHER"],
};

export function inferRoleFamily(text: string): RoleFamily {
  const cleaned = text.trim();
  if (!cleaned) return "OTHER";
  for (const entry of ROLE_FAMILY_PATTERNS) {
    if (entry.pattern.test(cleaned)) {
      return entry.family;
    }
  }
  return "OTHER";
}

export interface RoleCompatibilityResult {
  compatible: boolean;
  candidateRoleFamily: RoleFamily | null;
  jobRoleFamily: RoleFamily;
  score: number;
  reason: string;
}

export function evaluateRoleCompatibility(input: {
  primaryTargetRole?: string;
  acceptedAlternativeRoles?: string[];
  roleFamily?: string;
  targetRoles?: string[];
  headline?: string;
  jobTitle: string;
  jobDescription?: string;
}): RoleCompatibilityResult {
  const candidateRoles = [
    input.primaryTargetRole,
    ...(input.acceptedAlternativeRoles ?? []),
    ...(input.targetRoles ?? []),
  ]
    .map((r) => r?.trim())
    .filter((r): r is string => Boolean(r));

  const jobFamily = inferRoleFamily(`${input.jobTitle} ${(input.jobDescription ?? "").slice(0, 300)}`);

  if (candidateRoles.length === 0 && !input.roleFamily && !input.headline) {
    return {
      compatible: true,
      candidateRoleFamily: null,
      jobRoleFamily: jobFamily,
      score: 60,
      reason: "Candidate target role not specified; role compatibility marked neutral.",
    };
  }

  const candidateFamilies = new Set<RoleFamily>();
  if (input.roleFamily && input.roleFamily in COMPATIBLE_ROLE_FAMILIES) {
    candidateFamilies.add(input.roleFamily as RoleFamily);
  }
  for (const r of candidateRoles) {
    candidateFamilies.add(inferRoleFamily(r));
  }
  if (candidateFamilies.size === 0 && input.headline) {
    candidateFamilies.add(inferRoleFamily(input.headline));
  }

  const primaryFamily =
    (input.roleFamily as RoleFamily | undefined) ??
    (candidateRoles[0] ? inferRoleFamily(candidateRoles[0]) : inferRoleFamily(input.headline ?? ""));

  // Direct title phrase match against target roles
  const lowerJobTitle = input.jobTitle.toLowerCase();
  const exactRoleMatch = candidateRoles.some((r) => {
    const lr = r.toLowerCase();
    return lowerJobTitle.includes(lr) || lr.includes(lowerJobTitle);
  });

  if (exactRoleMatch) {
    return {
      compatible: true,
      candidateRoleFamily: primaryFamily,
      jobRoleFamily: jobFamily,
      score: 100,
      reason: `Job title "${input.jobTitle}" directly matches target role.`,
    };
  }

  if (candidateFamilies.has(jobFamily)) {
    return {
      compatible: true,
      candidateRoleFamily: primaryFamily,
      jobRoleFamily: jobFamily,
      score: 90,
      reason: `Job role family (${jobFamily}) matches candidate target role family.`,
    };
  }

  const compatible = Array.from(candidateFamilies).some((cf) =>
    COMPATIBLE_ROLE_FAMILIES[cf]?.includes(jobFamily)
  );

  if (compatible) {
    return {
      compatible: true,
      candidateRoleFamily: primaryFamily,
      jobRoleFamily: jobFamily,
      score: 70,
      reason: `Job role family (${jobFamily}) is adjacent/compatible with ${primaryFamily}.`,
    };
  }

  return {
    compatible: false,
    candidateRoleFamily: primaryFamily,
    jobRoleFamily: jobFamily,
    score: 10,
    reason: `Role family mismatch: job is ${jobFamily} ("${input.jobTitle}"), candidate targets ${Array.from(candidateFamilies).join(", ")}.`,
  };
}
