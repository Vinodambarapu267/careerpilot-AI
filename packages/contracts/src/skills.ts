const SKILL_ALIASES: Record<string, string> = {
  js: "javascript",
  "javascript (es6+)": "javascript",
  ecmascript: "javascript",
  ts: "typescript",
  node: "node.js",
  nodejs: "node.js",
  "node js": "node.js",
  reactjs: "react",
  "react.js": "react",
  nextjs: "next.js",
  "next js": "next.js",
  nestjs: "nest.js",
  "nest js": "nest.js",
  postgres: "postgresql",
  pg: "postgresql",
  mongo: "mongodb",
  py: "python",
  k8s: "kubernetes",
  "aws": "amazon web services",
  gcp: "google cloud platform",
  tailwind: "tailwindcss",
  "tailwind css": "tailwindcss",
  html5: "html",
  css3: "css",
  "rest api": "rest apis",
  restful: "rest apis",
  "ci/cd": "ci-cd",
  cicd: "ci-cd",
  git: "git",
  docker: "docker",
  prisma: "prisma",
  redis: "redis",
  graphql: "graphql",
  sql: "sql",
  express: "express.js",
  expressjs: "express.js",
  springboot: "spring boot",
  "spring-boot": "spring boot",
  "core java": "java",
  "java 8": "java",
  "java 17": "java",
  "java 21": "java",
  "spring mvc": "spring mvc",
  "spring security": "spring security",
  hibernate: "hibernate",
  jpa: "jpa",
  mysql: "mysql",
  mssql: "sql server",
  golang: "go",
  "c#": "csharp",
  ".net": "dotnet",
  dotnet: "dotnet",
  azure: "microsoft azure",
  "apache kafka": "kafka",
  kafka: "kafka",
  rabbitmq: "rabbitmq",
  microservices: "microservices",
  rest: "rest apis",
};

export function normalizeSkillName(raw: string): string {
  const cleaned = raw.trim().toLowerCase().replace(/\s+/g, " ");
  return SKILL_ALIASES[cleaned] ?? cleaned;
}

export function normalizeSkillList(skills: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const skill of skills) {
    const norm = normalizeSkillName(skill);
    if (norm && !seen.has(norm)) {
      seen.add(norm);
      result.push(norm);
    }
  }
  return result;
}
