import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { buildTemplateResumeDocx } from "../../packages/document/src/docx-editor";

async function main() {
  const outDir = resolve(process.cwd(), "sample-data/resumes");
  await mkdir(outDir, { recursive: true });

  const fresher = await buildTemplateResumeDocx({
    fullName: "Aarav Sharma (Synthetic Fresher)",
    headline: "B.E. Computer Science Graduate | TypeScript, React & Node.js",
    tailoredSummary:
      "Recent Computer Science graduate with internship experience building React dashboards, TypeScript REST APIs, and PostgreSQL data models.",
    emphasizedKeywords: ["TypeScript", "React", "Next.js", "Node.js", "PostgreSQL", "Tailwind CSS", "Git"],
    experiences: [
      {
        employer: "FinPulse Technologies",
        title: "Software Engineering Intern",
        startDate: "2026-01",
        endDate: "2026-06",
        isCurrent: false,
        isInternship: true,
        bullets: [
          "Built modular React and TypeScript analytics views for customer onboarding metrics.",
          "Implemented paginated Node.js REST endpoints backed by PostgreSQL queries, reducing dashboard load latency by 25%.",
        ],
        evidenceIds: [],
        verified: true,
        provenance: "USER_ENTERED",
      },
    ],
    projects: [
      {
        name: "CampusTrack",
        description: "Full-stack placement preparation tracker using Next.js, Prisma, and PostgreSQL.",
        technologies: ["Next.js", "TypeScript", "Prisma", "PostgreSQL"],
        evidenceIds: [],
        verified: true,
        provenance: "USER_ENTERED",
      },
    ],
    education: [
      {
        institution: "BMS College of Engineering, Bengaluru",
        qualification: "B.E. in Computer Science and Engineering",
        dates: "2022 - 2026",
        verified: true,
        provenance: "USER_ENTERED",
      },
    ],
  });

  const senior = await buildTemplateResumeDocx({
    fullName: "Priya Nair (Synthetic Senior)",
    headline: "Senior Full-Stack Engineer | TypeScript, NestJS, PostgreSQL & Docker",
    tailoredSummary:
      "5+ years designing multi-tenant SaaS backends and React applications in fintech and developer tooling.",
    emphasizedKeywords: ["TypeScript", "NestJS", "Next.js", "React", "PostgreSQL", "Redis", "Docker", "Prisma"],
    experiences: [
      {
        employer: "PayGrid Solutions",
        title: "Senior Software Engineer",
        startDate: "2023-04",
        endDate: null,
        isCurrent: true,
        isInternship: false,
        bullets: [
          "Architected NestJS and PostgreSQL invoicing APIs handling 120k daily transactions with idempotent webhook processing.",
          "Introduced BullMQ background queues for PDF statement rendering, reducing p95 API latency by 42%.",
        ],
        evidenceIds: [],
        verified: true,
        provenance: "USER_ENTERED",
      },
    ],
    projects: [],
    education: [
      {
        institution: "NIT Calicut",
        qualification: "B.Tech in Information Technology",
        dates: "2016 - 2020",
        verified: true,
        provenance: "USER_ENTERED",
      },
    ],
  });

  await writeFile(resolve(outDir, "synthetic-fresher-aarav.docx"), fresher.buffer);
  await writeFile(resolve(outDir, "synthetic-senior-priya.docx"), senior.buffer);
  console.log("Generated synthetic sample DOCX resumes in sample-data/resumes/");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
