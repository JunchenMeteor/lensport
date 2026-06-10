import { unlinkSync, existsSync } from "node:fs";
import { readFileSync, writeFileSync } from "node:fs";
import { getMetadataPath } from "../config.js";
import type { ScreenshotRecord } from "./shot-store.js";

function readAllRecords(metadataPath: string): ScreenshotRecord[] {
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
      // Skip corrupt lines
    }
  }
  return records;
}

function writeAllRecords(metadataPath: string, records: ScreenshotRecord[]): void {
  const lines = records.map((r) => JSON.stringify(r)).join("\n") + "\n";
  writeFileSync(metadataPath, lines, "utf-8");
}

export type CleanResult = {
  deleted: number;
  kept: number;
};

export function clean(options: { olderThanDays?: number; keepLatest?: number }): CleanResult {
  const metadataPath = getMetadataPath();
  const records = readAllRecords(metadataPath);

  if (records.length === 0) {
    return { deleted: 0, kept: 0 };
  }

  // Sort newest first
  const sorted = [...records].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );

  const toDelete = new Set<string>();
  const now = Date.now();

  // Apply olderThanDays (only when explicitly set to a number)
  if (options.olderThanDays != null) {
    const cutoff = now - options.olderThanDays * 24 * 60 * 60 * 1000;
    for (const r of sorted) {
      if (new Date(r.createdAt).getTime() < cutoff) {
        toDelete.add(r.id);
      }
    }
  }

  // Apply keepLatest (keep newest N, delete rest)
  if (options.keepLatest !== undefined && options.keepLatest > 0) {
    const keepIds = new Set(sorted.slice(0, options.keepLatest).map((r) => r.id));
    for (const r of sorted) {
      if (!keepIds.has(r.id)) {
        toDelete.add(r.id);
      }
    }
  }

  // Delete image files
  for (const id of toDelete) {
    const record = records.find((r) => r.id === id);
    if (record) {
      try {
        if (existsSync(record.path)) {
          unlinkSync(record.path);
        }
      } catch {
        // Best effort
      }
    }
  }

  // Write remaining records
  const kept = records.filter((r) => !toDelete.has(r.id));
  writeAllRecords(metadataPath, kept);

  return { deleted: toDelete.size, kept: kept.length };
}
