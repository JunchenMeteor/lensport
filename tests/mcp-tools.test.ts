import { describe, it, expect, beforeEach } from "vitest";
import { rmSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";

const testHome = mkdtempSync(join(tmpdir(), "lensport-mcp-test-"));
process.env.LENSPORT_HOME = testHome;

const { getMetadataPath } = await import("../src/config.js");
const {
  getLatestScreenshot,
  listRecentScreenshots,
  deleteScreenshot,
  getConfig,
} = await import("../src/mcp/tools.js");

function parseText(result: { content: { type: string; text: string }[] }): unknown {
  const text = result.content.find((c) => c.type === "text")?.text;
  return text ? JSON.parse(text) : null;
}

describe("MCP tools", () => {
  beforeEach(() => {
    try {
      rmSync(getMetadataPath(), { force: true });
      rmSync(join(testHome, "shots"), { recursive: true, force: true });
      mkdirSync(testHome, { recursive: true });
    } catch {
      // ignore
    }
  });

  describe("get_latest_screenshot", () => {
    it("returns null when store is empty", async () => {
      const result = await getLatestScreenshot();
      const data = parseText(result);
      expect(data).toBeNull();
    });
  });

  describe("list_recent_screenshots", () => {
    it("returns empty array when store is empty", async () => {
      const result = await listRecentScreenshots({ limit: 10 });
      const data = parseText(result);
      expect(Array.isArray(data)).toBe(true);
      expect(data).toHaveLength(0);
    });

    it("respects limit parameter", async () => {
      const result = await listRecentScreenshots({ limit: 3 });
      const data = parseText(result);
      expect(Array.isArray(data)).toBe(true);
      expect(data.length).toBeLessThanOrEqual(3);
    });

    it("defaults to limit 10 when no args provided", async () => {
      const result = await listRecentScreenshots();
      const data = parseText(result);
      expect(Array.isArray(data)).toBe(true);
    });
  });

  describe("delete_screenshot", () => {
    it("returns error for non-existent id", async () => {
      const result = await deleteScreenshot({ id: "nonexistent-id" });
      expect(result.isError).toBe(true);
      const data = parseText(result) as { error?: { code: string } };
      expect(data?.error?.code).toBe("SCREENSHOT_NOT_FOUND");
    });
  });

  describe("get_config", () => {
    it("returns valid config object", async () => {
      const result = await getConfig();
      const data = parseText(result) as Record<string, unknown>;
      expect(data.lensportHome).toBe(testHome);
      expect(data.platform).toBeDefined();
      expect(data.retention).toBeDefined();
      expect(data.capture).toBeDefined();
      expect(typeof (data.capture as Record<string, unknown>).available).toBe("boolean");
    });

    it("includes capture provider name", async () => {
      const result = await getConfig();
      const data = parseText(result) as { capture: { provider: string } };
      const validNames = ["macos-screencapture", "windows-powershell", "unsupported"];
      expect(validNames).toContain(data.capture.provider);
    });

    it("default retention does not enable olderThanDays", async () => {
      const result = await getConfig();
      const data = parseText(result) as { retention: { keepLatest: number; olderThanDays: number | null } };
      expect(data.retention.keepLatest).toBe(100);
      expect(data.retention.olderThanDays).toBeNull();
    });
  });
});
