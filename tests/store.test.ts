import { describe, it, expect, beforeEach } from "vitest";
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

// We set env before importing so that config uses the test dir
const testHome = mkdtempSync(join(tmpdir(), "lensport-test-"));
process.env.LENSPORT_HOME = testHome;

// Dynamic import so env is set first
const { append, list, latest, deleteById } = await import("../src/store/shot-store.js");
const { getMetadataPath } = await import("../src/config.js");

function makeRecord(id: string, overrides: Partial<Parameters<typeof makeRecord>[1]> = {}) {
  const now = new Date().toISOString();
  return {
    id,
    path: join(testHome, "shots", `${id}.png`),
    createdAt: overrides.createdAt ?? now,
    source: (overrides.source as "screen") ?? "screen",
    display: (overrides.display as "main") ?? "main",
    mimeType: "image/png" as const,
    bytes: overrides.bytes ?? 1024,
    width: overrides.width,
    height: overrides.height,
    sha256: overrides.sha256,
  };
}

describe("shot-store", () => {
  beforeEach(() => {
    // Ensure test home exists (previous test may have deleted it)
    try {
      mkdirSync(testHome, { recursive: true });
    } catch {
      // ignore
    }
    // Reset metadata file
    try {
      rmSync(getMetadataPath(), { force: true });
      rmSync(join(testHome, "shots"), { recursive: true, force: true });
    } catch {
      // ignore
    }
  });

  it("append stores a record and list returns it", () => {
    const record = makeRecord("shot-1");
    append(record);

    const records = list();
    expect(records).toHaveLength(1);
    expect(records[0].id).toBe("shot-1");
  });

  it("list returns newest first", () => {
    const older = makeRecord("older", { createdAt: "2024-01-01T00:00:00.000Z" });
    const newer = makeRecord("newer", { createdAt: "2024-06-01T00:00:00.000Z" });
    append(older);
    append(newer);

    const records = list();
    expect(records).toHaveLength(2);
    expect(records[0].id).toBe("newer");
    expect(records[1].id).toBe("older");
  });

  it("list respects limit", () => {
    for (let i = 0; i < 10; i++) {
      append(makeRecord(`shot-${i}`, { createdAt: `2024-01-${String(i + 1).padStart(2, "0")}T00:00:00.000Z` }));
    }
    const records = list({ limit: 3 });
    expect(records).toHaveLength(3);
  });

  it("latest returns newest record", () => {
    expect(latest()).toBeNull();

    append(makeRecord("first", { createdAt: "2024-01-01T00:00:00.000Z" }));
    append(makeRecord("second", { createdAt: "2024-06-01T00:00:00.000Z" }));

    const result = latest();
    expect(result).not.toBeNull();
    expect(result!.id).toBe("second");
  });

  it("latest returns null when store is empty", () => {
    expect(latest()).toBeNull();
  });

  it("deleteById removes record", () => {
    append(makeRecord("shot-1"));
    append(makeRecord("shot-2"));

    const deleted = deleteById("shot-1");
    expect(deleted).toBe(true);

    const records = list();
    expect(records).toHaveLength(1);
    expect(records[0].id).toBe("shot-2");
  });

  it("deleteById returns false for non-existent id", () => {
    const deleted = deleteById("nonexistent");
    expect(deleted).toBe(false);
  });

  it("handles empty metadata file gracefully", () => {
    writeFileSync(getMetadataPath(), "", "utf-8");
    const records = list();
    expect(records).toHaveLength(0);
  });

  it("skips corrupt JSONL lines", () => {
    writeFileSync(getMetadataPath(), "this is not json\n", "utf-8");
    const record = makeRecord("valid");
    append(record);

    const records = list();
    expect(records).toHaveLength(1);
    expect(records[0].id).toBe("valid");
  });
});
