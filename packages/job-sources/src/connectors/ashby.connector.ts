import { JobSourceConnector, RawJob } from "../types";

export class AshbyConnector implements JobSourceConnector {
  readonly source = "ashby";
  readonly capabilities = {
    searchKnownBoards: true,
    globalSearch: false,
    jobDetails: false,
    applicationSubmission: false,
    availabilityCheck: true,
  };

  async fetchBoard(input: { boardId: string; companyName?: string }): Promise<{ jobs: RawJob[] }> {
    const url = `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(input.boardId)}`;
    const res = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(12000),
    });

    if (!res.ok) {
      throw new Error(`Ashby API returned ${res.status} for board "${input.boardId}"`);
    }

    const body = (await res.json()) as {
      jobs?: Array<{
        id: string;
        title: string;
        jobUrl: string;
        descriptionPlain?: string;
        descriptionHtml?: string;
        location?: string;
        isRemote?: boolean;
        employmentType?: string;
        publishedAt?: string;
      }>;
    };

    const jobs: RawJob[] = (body.jobs ?? []).map((j) => ({
      sourceName: this.source,
      sourceJobId: j.id,
      sourceUrl: j.jobUrl,
      title: j.title,
      company: input.companyName ?? input.boardId,
      descriptionHtmlOrText: j.descriptionPlain ?? j.descriptionHtml ?? "",
      locationText: j.location ?? "Unspecified",
      postedAt: j.publishedAt,
      employmentTypeHint: j.employmentType,
      isRemoteHint: j.isRemote,
    }));

    return { jobs };
  }
}
