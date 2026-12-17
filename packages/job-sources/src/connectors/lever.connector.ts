import { JobSourceConnector, RawJob } from "../types";

export class LeverConnector implements JobSourceConnector {
  readonly source = "lever";
  readonly capabilities = {
    searchKnownBoards: true,
    globalSearch: false,
    jobDetails: true,
    applicationSubmission: false,
    availabilityCheck: true,
  };

  async fetchBoard(input: { boardId: string; companyName?: string }): Promise<{ jobs: RawJob[] }> {
    const url = `https://api.lever.co/v0/postings/${encodeURIComponent(input.boardId)}?mode=json`;
    const res = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(12000),
    });

    if (!res.ok) {
      throw new Error(`Lever API returned ${res.status} for site "${input.boardId}"`);
    }

    const postings = (await res.json()) as Array<{
      id: string;
      text: string;
      hostedUrl: string;
      descriptionPlain?: string;
      description?: string;
      createdAt?: number;
      categories?: { location?: string; commitment?: string };
      workplaceType?: string;
    }>;

    const jobs: RawJob[] = postings.map((p) => ({
      sourceName: this.source,
      sourceJobId: p.id,
      sourceUrl: p.hostedUrl,
      title: p.text,
      company: input.companyName ?? input.boardId,
      descriptionHtmlOrText: p.descriptionPlain ?? p.description ?? "",
      locationText: p.categories?.location ?? "Unspecified",
      postedAt: p.createdAt ? new Date(p.createdAt).toISOString() : undefined,
      employmentTypeHint: p.categories?.commitment,
      isRemoteHint: p.workplaceType?.toLowerCase() === "remote",
    }));

    return { jobs };
  }
}
