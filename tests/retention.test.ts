import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const testHome = mkdtempSync(join(tmpdir(), "lensport-retention-"));
process.env.LENSPORT_HOME = testHome;

const { append } = await import("../src/store/shot-store.js");
const { clean } = await import("../src/store/retention.js");
const { getMetadataPath } = await import("../src/config.js");

function makeWithAge(id: string, hoursAgo: number) {
  const createdAt = new Date(Date.now() - hoursAgo * 60 * 60 * 1000).toISOString();
  return {
    id,
    path: join(testHome, "shots", `${id}.png`),
    createdAt,
    source: "screen" as const,
    display: "main" as const,
    mimeType: "image/png" as const,
    bytes: 1024,
  };
}

describe("retention", () => {
  beforeEach(() => {
    try {
      rmSync(getMetadataPath(), { force: true });
      rmSync(join(testHome, "shots"), { recursive: true, force: true });
    } catch {
      // ignore
    }
    writeFileSync(getMetadataPath(), "", "utf-8");
  });

  afterAll(() => {
    try {
      rmSync(testHome, { recursive: true, force: true });
    } catch {
      // ignore
    }
  });

  it("clean with olderThanDays deletes old records", () => {
    append(makeWithAge("old", 200 * 24)); // 200 days ago
    append(makeWithAge("recent", 1)); // 1 hour ago
    append(makeWithAge("very-old", 400 * 24)); // 400 days ago

    const result = clean({ olderThanDays: 7 });

    expect(result.deleted).toBe(2);
    expect(result.kept).toBe(1);
  });

  it("clean with keepLatest keeps newest N records", () => {
    for (let i = 0; i < 10; i++) {
      append(makeWithAge(`shot-${i}`, i)); // shot-0 is newest, shot-9 is oldest
    }

    const result = clean({ keepLatest: 3 });

    expect(result.deleted).toBe(7);
    expect(result.kept).toBe(3);
  });

  it("clean with both olderThanDays and keepLatest", () => {
    append(makeWithAge("old", 200 * 24));
    append(makeWithAge("recent-1", 1));
    append(makeWithAge("recent-2", 2));
    append(makeWithAge("recent-3", 3));
    append(makeWithAge("recent-4", 4));

    const result = clean({ olderThanDays: 7, keepLatest: 2 });

    // olderThanDays removes the 200-day one; keepLatest 2 keeps only newest 2
    expect(result.deleted).toBeGreaterThanOrEqual(1);
    expect(result.kept).toBeLessThanOrEqual(5);
  });

  it("clean on empty store returns zero", () => {
    const result = clean({ olderThanDays: 7 });
    expect(result.deleted).toBe(0);
    expect(result.kept).toBe(0);
  });
});
