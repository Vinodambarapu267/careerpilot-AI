import { Injectable } from "@nestjs/common";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

@Injectable()
export class PrivateStorageService {
  private readonly baseDir: string;

  constructor() {
    this.baseDir = resolve(
      process.cwd(),
      process.env.LOCAL_PRIVATE_STORAGE_PATH || "./.private-storage"
    );
  }

  private resolveSafePath(storageKey: string): string {
    const normalized = storageKey.replace(/^\/+/, "");
    const target = resolve(this.baseDir, normalized);
    if (!target.startsWith(this.baseDir)) {
      throw new Error("Invalid storage key path traversal attempt.");
    }
    return target;
  }

  async putObject(storageKey: string, buffer: Buffer): Promise<void> {
    const fullPath = this.resolveSafePath(storageKey);
    await mkdir(dirname(fullPath), { recursive: true });
    await writeFile(fullPath, buffer);
  }

  async getObject(storageKey: string): Promise<Buffer> {
    const fullPath = this.resolveSafePath(storageKey);
    return readFile(fullPath);
  }

  async deleteObject(storageKey: string): Promise<void> {
    const fullPath = this.resolveSafePath(storageKey);
    await rm(fullPath, { force: true });
  }
}
