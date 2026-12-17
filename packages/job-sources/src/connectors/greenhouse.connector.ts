import { JobSourceConnector, RawJob } from "../types";

export class GreenhouseConnector implements JobSourceConnector {
  readonly source = "greenhouse";
  readonly capabilities = {
    searchKnownBoards: true,
    globalSearch: false,
    jobDetails: true,
    applicationSubmission: false,
    availabilityCheck: true,
  };

  async fetchBoard(input: { boardId: string; companyName?: string }): Promise<{ jobs: RawJob[] }> {
    const url = `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(input.boardId)}/jobs?content=true`;
    const res = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(12000),
    });

    if (!res.ok) {
      throw new Error(`Greenhouse API returned ${res.status} for board "${input.boardId}"`);
    }

    const body = (await res.json()) as {
      jobs?: Array<{
        id: number;
        title: string;
        absolute_url: string;
        content?: string;
        updated_at?: string;
        location?: { name?: string };
      }>;
    };

    const jobs: RawJob[] = (body.jobs ?? []).map((j) => ({
      sourceName: this.source,
      sourceJobId: String(j.id),
      sourceUrl: j.absolute_url,
      title: j.title,
      company: input.companyName ?? input.boardId,
      descriptionHtmlOrText: j.content ?? "",
      locationText: j.location?.name ?? "Unspecified",
      updatedAt: j.updated_at,
    }));

    return { jobs };
  }

  async getJob(boardId: string, sourceJobId: string): Promise<RawJob | null> {
    const url = `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(boardId)}/jobs/${encodeURIComponent(sourceJobId)}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`Greenhouse getJob failed: ${res.status}`);
    const j = (await res.json()) as {
      id: number;
      title: string;
      absolute_url: string;
      content?: string;
      updated_at?: string;
      location?: { name?: string };
    };
    return {
      sourceName: this.source,
      sourceJobId: String(j.id),
      sourceUrl: j.absolute_url,
      title: j.title,
      company: boardId,
      descriptionHtmlOrText: j.content ?? "",
      locationText: j.location?.name ?? "Unspecified",
      updatedAt: j.updated_at,
    };
  }
}
