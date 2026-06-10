import { randomUUID, createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { getCaptureProvider } from "../capture/index.js";
import type { CaptureResult } from "../capture/index.js";
import {
  getLensportHome,
  getShotsDir,
  getMetadataPath,
  getRetentionConfig,
} from "../config.js";
import type { ConfigSummary } from "../config.js";
import { ensureDir } from "../platform/paths.js";
import { append, list, latest, deleteById } from "../store/shot-store.js";
import type { ScreenshotRecord } from "../store/shot-store.js";
import { ScreenMcpError } from "../utils/errors.js";

// ---------------------------------------------------------------------------
// Helpers (shared with CLI — kept separate to avoid circular deps)
// ---------------------------------------------------------------------------

function getPngDimensions(filePath: string): { width: number; height: number } | undefined {
  try {
    const buf = readFileSync(filePath);
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
      return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
    }
  } catch {
    // best effort
  }
  return undefined;
}

function sha256(filePath: string): string {
  const buf = readFileSync(filePath);
  return createHash("sha256").update(buf).digest("hex");
}

function toRecord(id: string, outputPath: string, result: CaptureResult): ScreenshotRecord {
  const stats = statSync(outputPath);
  const dims = getPngDimensions(outputPath);
  return {
    id,
    path: outputPath,
    createdAt: new Date().toISOString(),
    source: "screen",
    display: "main",
    mimeType: result.mimeType,
    bytes: stats.size,
    width: dims?.width,
    height: dims?.height,
    sha256: sha256(outputPath),
  };
}

function jsonContent(data: unknown): CallToolResult {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(data) }],
  };
}

function errorContent(error: ScreenMcpError): CallToolResult {
  return {
    content: [{ type: "text" as const, text: JSON.stringify({ error: { code: error.code, message: error.message } }) }],
    isError: true,
  };
}

// ---------------------------------------------------------------------------
// Tool handlers
// ---------------------------------------------------------------------------

export async function captureScreen(): Promise<CallToolResult> {
  try {
    const provider = getCaptureProvider();

    if (!(await provider.isAvailable())) {
      throw new ScreenMcpError(
        "CAPTURE_UNSUPPORTED",
        `Screen capture is not available on ${process.platform} via ${provider.name}.`,
      );
    }

    const shotsDir = getShotsDir();
    ensureDir(shotsDir);

    const id = randomUUID();
    const outputPath = join(shotsDir, `${id}.png`);

    const result = await provider.captureScreen({ outputPath });
    const record = toRecord(id, outputPath, result);
    append(record);

    // Return JSON metadata + base64 image for universal agent consumption
    const imageBuf = readFileSync(outputPath);
    const base64 = imageBuf.toString("base64");

    return {
      content: [
        { type: "text" as const, text: JSON.stringify(record) },
        { type: "image" as const, data: base64, mimeType: "image/png" },
      ],
    };
  } catch (err) {
    if (err instanceof ScreenMcpError) return errorContent(err);
    return errorContent(
      new ScreenMcpError(
        "CAPTURE_FAILED",
        `Unexpected error: ${err instanceof Error ? err.message : String(err)}`,
      ),
    );
  }
}

export async function getLatestScreenshot(): Promise<CallToolResult> {
  const rec = latest();
  return jsonContent(rec);
}

export async function listRecentScreenshots(args?: { limit?: number }): Promise<CallToolResult> {
  const limit = Math.min(args?.limit ?? 10, 50);
  const records = list({ limit });
  return jsonContent(records);
}

export async function deleteScreenshot(args: { id: string }): Promise<CallToolResult> {
  try {
    const deleted = deleteById(args.id);
    if (!deleted) {
      throw new ScreenMcpError(
        "SCREENSHOT_NOT_FOUND",
        `No screenshot found with id "${args.id}".`,
      );
    }
    return jsonContent({ deleted: true, id: args.id });
  } catch (err) {
    if (err instanceof ScreenMcpError) return errorContent(err);
    return errorContent(
      new ScreenMcpError(
        "STORE_UNAVAILABLE",
        `Unexpected error: ${err instanceof Error ? err.message : String(err)}`,
      ),
    );
  }
}

export async function getConfig(): Promise<CallToolResult> {
  const provider = getCaptureProvider();
  const available = await provider.isAvailable().catch(() => false);

  const config: ConfigSummary & { capture: { provider: string; available: boolean } } = {
    lensportHome: getLensportHome(),
    shotsDir: getShotsDir(),
    metadataPath: getMetadataPath(),
    platform: process.platform,
    nodeVersion: process.version,
    retention: getRetentionConfig(),
    capture: {
      provider: provider.name,
      available,
    },
  };

  return jsonContent(config);
}
