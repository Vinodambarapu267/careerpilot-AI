import { createHash } from "node:crypto";

export interface ApprovalPayloadInput {
  userId: string;
  jobId: string;
  sourceUrl: string;
  resumeVersionId: string;
  coverLetter?: string | null;
  answers: Array<{ question: string; answer: string }>;
}

export function computeApprovalPayloadHash(input: ApprovalPayloadInput): string {
  const normalizedAnswers = [...input.answers]
    .map((a) => ({
      question: a.question.trim(),
      answer: a.answer.trim(),
    }))
    .sort((a, b) => a.question.localeCompare(b.question));

  const canonical = JSON.stringify({
    userId: input.userId,
    jobId: input.jobId,
    sourceUrl: input.sourceUrl.trim(),
    resumeVersionId: input.resumeVersionId,
    coverLetter: (input.coverLetter ?? "").trim(),
    answers: normalizedAnswers,
  });

  return createHash("sha256").update(canonical).digest("hex");
}
