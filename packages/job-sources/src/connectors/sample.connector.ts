import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { JobSourceConnector, RawJob } from "../types";

export class SampleBoardConnector implements JobSourceConnector {
  readonly source = "sample";
  readonly capabilities = {
    searchKnownBoards: true,
    globalSearch: false,
    jobDetails: false,
    applicationSubmission: false,
    availabilityCheck: true,
  };

  constructor(private readonly sampleFilePath?: string) {}

  private resolveSamplePath(): string {
    if (this.sampleFilePath) return this.sampleFilePath;
    for (const candidate of [
      resolve(process.cwd(), "sample-data/jobs/sample-boards.json"),
      resolve(process.cwd(), "../../sample-data/jobs/sample-boards.json"),
      resolve(__dirname, "../../../sample-data/jobs/sample-boards.json"),
    ]) {
      if (existsSync(candidate)) return candidate;
    }
    return resolve(process.cwd(), "sample-data/jobs/sample-boards.json");
  }

  async fetchBoard(input: { boardId: string; companyName?: string }): Promise<{ jobs: RawJob[] }> {
    const filePath = this.resolveSamplePath();
    const raw = await readFile(filePath, "utf8");
    const parsed = JSON.parse(raw) as Record<string, RawJob[]>;
    const jobs = parsed[input.boardId] ?? [];
    return { jobs };
  }
}
