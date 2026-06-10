import {
  appendFileSync,
  readFileSync,
  writeFileSync,
  unlinkSync,
  existsSync,
} from "node:fs";
import { getMetadataPath } from "../config.js";
import { ensureDir } from "../platform/paths.js";
import { dirname } from "node:path";

export type ScreenshotRecord = {
  id: string;
  path: string;
  createdAt: string;
  source: "screen" | "window" | "clipboard";
  display: "main" | "all" | string;
  mimeType: "image/png";
  bytes: number;
  width?: number;
  height?: number;
  sha256?: string;
};

function readRecords(metadataPath: string): ScreenshotRecord[] {
  if (!existsSync(metadataPath)) {
    return [];
  }
  const content = readFileSync(metadataPath, "utf-8");
  const records: ScreenshotRecord[] = [];
  for (const line of content.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      records.push(JSON.parse(trimmed) as ScreenshotRecord);
    } catch {
      // Skip corrupt lines — logged at CLI level
    }
  }
  return records;
}

function writeRecords(metadataPath: string, records: ScreenshotRecord[]): void {
  ensureDir(dirname(metadataPath));
  const lines = records.map((r) => JSON.stringify(r)).join("\n") + "\n";
  writeFileSync(metadataPath, lines, "utf-8");
}

export function append(record: ScreenshotRecord): void {
  const metadataPath = getMetadataPath();
  ensureDir(dirname(metadataPath));
  appendFileSync(metadataPath, JSON.stringify(record) + "\n", "utf-8");
}

export function list(options: { limit?: number } = {}): ScreenshotRecord[] {
  const records = readRecords(getMetadataPath());
  // Sort newest first
  records.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  const limit = options.limit ?? records.length;
  return records.slice(0, limit);
}

export function latest(): ScreenshotRecord | null {
  const records = list({ limit: 1 });
  return records[0] ?? null;
}

export function deleteById(id: string): boolean {
  const metadataPath = getMetadataPath();
  const records = readRecords(metadataPath);
  const target = records.find((r) => r.id === id);
  if (!target) {
    return false;
  }
  // Remove the record from the list
  const filtered = records.filter((r) => r.id !== id);
  writeRecords(metadataPath, filtered);
  // Best-effort delete the image file
  try {
    if (existsSync(target.path)) {
      unlinkSync(target.path);
    }
  } catch {
    // Ignore file deletion errors
  }
  return true;
}
