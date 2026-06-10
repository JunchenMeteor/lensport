#!/usr/bin/env node
import { randomUUID, createHash } from "node:crypto";
import { readFileSync, statSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { Command } from "commander";
import {
  getCaptureProvider,
} from "./capture/index.js";
import type { CaptureResult, CaptureProvider } from "./capture/index.js";
import {
  getLensportHome,
  getShotsDir,
  getMetadataPath,
  getRetentionConfig,
} from "./config.js";
import type { ConfigSummary } from "./config.js";
import { ensureDir } from "./platform/paths.js";
import { append, list, latest } from "./store/shot-store.js";
import type { ScreenshotRecord } from "./store/shot-store.js";
import { clean } from "./store/retention.js";
import { ScreenMcpError } from "./utils/errors.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function parseDuration(raw: string): number {
  // Accept "7d", "30d", "24h" — return days as a number.
  const trimmed = raw.trim();
  const match = trimmed.match(/^(\d+)\s*(d|h)$/i);
  if (!match) {
    throw new ScreenMcpError(
      "INVALID_ARGUMENT",
      `Invalid duration "${raw}". Expected format like "7d" or "24h".`,
    );
  }
  const value = Number.parseInt(match[1], 10);
  if (match[2].toLowerCase() === "h") {
    return value / 24;
  }
  return value;
}

function getPngDimensions(filePath: string): { width: number; height: number } | undefined {
  try {
    const buf = readFileSync(filePath);
    // PNG signature + IHDR: width at offset 16, height at offset 20
    if (
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47
    ) {
      return {
        width: buf.readUInt32BE(16),
        height: buf.readUInt32BE(20),
      };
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

function toRecord(
  id: string,
  outputPath: string,
  result: CaptureResult,
): ScreenshotRecord {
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

function printJson(data: unknown): void {
  process.stdout.write(JSON.stringify(data) + "\n");
}

function errorJson(code: string, message: string): void {
  printJson({ error: { code, message } });
}

// ---------------------------------------------------------------------------
// CLI definition
// ---------------------------------------------------------------------------

const program = new Command();

program
  .name("lensport")
  .description("Local screen context MCP server for AI coding agents.")
  .version("0.1.0");

// ---- server ---------------------------------------------------------------

program
  .command("server")
  .description("Start Lensport MCP server (stdio transport)")
  .action(async () => {
    // Dynamic import so the module can be missing during early development.
    try {
      const { startServer } = await import("./server.js");
      await startServer();
    } catch (err) {
      process.stderr.write(
        `Failed to start server: ${err instanceof Error ? err.message : String(err)}\n`,
      );
      process.exit(1);
    }
  });

// ---- capture --------------------------------------------------------------

program
  .command("capture")
  .description("Capture current screen")
  .option("--json", "Output as JSON")
  .action(async (opts: { json?: boolean }) => {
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

      if (opts.json) {
        printJson(record);
      } else {
        process.stdout.write(
          `Captured: ${record.path} (${(record.bytes / 1024).toFixed(1)} KB)\n`,
        );
      }
    } catch (err) {
      if (err instanceof ScreenMcpError) {
        if (opts.json) errorJson(err.code, err.message);
        else process.stderr.write(`Error: ${err.message}\n`);
        process.exit(1);
      }
      throw err;
    }
  });

// ---- latest ---------------------------------------------------------------

program
  .command("latest")
  .description("Show latest screenshot metadata")
  .option("--json", "Output as JSON")
  .action((opts: { json?: boolean }) => {
    const rec = latest();
    if (!rec) {
      if (opts.json) printJson(null);
      else process.stdout.write("No screenshots found.\n");
      return;
    }
    if (opts.json) {
      printJson(rec);
    } else {
      process.stdout.write(
        `${rec.id}\t${rec.createdAt}\t${(rec.bytes / 1024).toFixed(0)} KB\t${rec.path}\n`,
      );
    }
  });

// ---- list -----------------------------------------------------------------

function parseLimit(raw: string | undefined): number {
  const limit = Number(raw);
  if (!Number.isFinite(limit) || !Number.isInteger(limit) || limit < 1 || limit > 50) {
    throw new ScreenMcpError(
      "INVALID_ARGUMENT",
      `--limit must be an integer between 1 and 50, got "${raw}".`,
    );
  }
  return limit;
}

program
  .command("list")
  .description("List recent screenshots")
  .option("--limit <number>", "Max records to show (1-50)", "10")
  .option("--json", "Output as JSON")
  .action((opts: { limit?: string; json?: boolean }) => {
    try {
      const limit = parseLimit(opts.limit);
      const records = list({ limit });
      if (opts.json) {
        printJson(records);
      } else {
        if (records.length === 0) {
          process.stdout.write("No screenshots found.\n");
          return;
        }
        for (const r of records) {
          process.stdout.write(
            `${r.id}\t${r.createdAt}\t${(r.bytes / 1024).toFixed(0)} KB\t${r.path}\n`,
          );
        }
      }
    } catch (err) {
      if (err instanceof ScreenMcpError) {
        if (opts.json) errorJson(err.code, err.message);
        else process.stderr.write(`Error: ${err.message}\n`);
        process.exit(1);
      }
      throw err;
    }
  });

// ---- clean ----------------------------------------------------------------

function parseKeep(raw: string | undefined): number {
  const keep = Number(raw);
  if (!Number.isFinite(keep) || !Number.isInteger(keep) || keep < 0) {
    throw new ScreenMcpError(
      "INVALID_ARGUMENT",
      `--keep must be a non-negative integer, got "${raw}".`,
    );
  }
  return keep;
}

program
  .command("clean")
  .description("Clean old screenshots")
  .option("--older-than <duration>", 'Delete shots older than this (e.g., "7d"). Only applied when explicitly set.')
  .option("--keep <number>", "Keep latest N shots", "100")
  .option("--json", "Output as JSON")
  .action((opts: { olderThan?: string; keep?: string; json?: boolean }) => {
    try {
      const options: { olderThanDays?: number; keepLatest?: number } = {};
      if (opts.olderThan !== undefined) {
        options.olderThanDays = parseDuration(opts.olderThan);
      }
      const keepLatest = parseKeep(opts.keep);
      if (keepLatest > 0) {
        options.keepLatest = keepLatest;
      }
      const result = clean(options);
      if (opts.json) {
        printJson(result);
      } else {
        process.stdout.write(
          `Cleaned ${result.deleted} shot(s), ${result.kept} kept.\n`,
        );
      }
    } catch (err) {
      if (err instanceof ScreenMcpError) {
        if (opts.json) errorJson(err.code, err.message);
        else process.stderr.write(`Error: ${err.message}\n`);
        process.exit(1);
      }
      throw err;
    }
  });

// ---- doctor ---------------------------------------------------------------

async function verifyCapture(provider: CaptureProvider): Promise<{ verified: boolean; error?: string }> {
  try {
    const tmpDir = join(getLensportHome(), "tmp");
    ensureDir(tmpDir);
    const tmpPath = join(tmpDir, `doctor-verify-${randomUUID()}.png`);
    try {
      await provider.captureScreen({ outputPath: tmpPath });
      const stats = statSync(tmpPath);
      if (stats.size === 0) {
        return { verified: false, error: "capture produced empty file — check Screen Recording permission" };
      }
      return { verified: true };
    } finally {
      try { unlinkSync(tmpPath); } catch { /* best effort */ }
    }
  } catch (err) {
    return {
      verified: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

program
  .command("doctor")
  .description("Show Lensport status and configuration")
  .option("--json", "Output as JSON")
  .option("--verify-capture", "Actually attempt a screenshot to verify capture works (uses a temp file)")
  .action(async (opts: { json?: boolean; verifyCapture?: boolean }) => {
    const provider = getCaptureProvider();
    const commandAvailable = await provider.isAvailable().catch(() => false);

    let captureVerified: boolean | undefined;
    let captureError: string | undefined;
    if (opts.verifyCapture) {
      const result = await verifyCapture(provider);
      captureVerified = result.verified;
      captureError = result.error;
    }

    const summary: ConfigSummary = {
      lensportHome: getLensportHome(),
      shotsDir: getShotsDir(),
      metadataPath: getMetadataPath(),
      platform: process.platform,
      nodeVersion: process.version,
      retention: getRetentionConfig(),
    };

    const doctor = {
      ...summary,
      capture: {
        provider: provider.name,
        commandAvailable,
        ...(opts.verifyCapture ? { captureVerified, captureError: captureError ?? null } : {}),
      },
    };

    if (opts.json) {
      printJson(doctor);
    } else {
      process.stdout.write(`Lensport v0.1.0\n\n`);
      process.stdout.write(`  Platform:       ${doctor.platform}\n`);
      process.stdout.write(`  Node:           ${doctor.nodeVersion}\n`);
      process.stdout.write(`  Lensport Home:  ${doctor.lensportHome}\n`);
      process.stdout.write(`  Shots Dir:      ${doctor.shotsDir}\n`);
      process.stdout.write(`  Metadata:       ${doctor.metadataPath}\n`);
      process.stdout.write(`  Capture:        ${doctor.capture.provider}\n`);
      process.stdout.write(`    command available:  ${doctor.capture.commandAvailable}\n`);
      if (opts.verifyCapture) {
        process.stdout.write(`    capture verified:   ${captureVerified}\n`);
        if (captureError) {
          process.stdout.write(`    capture error:      ${captureError}\n`);
        }
      }
      const olderMsg = doctor.retention.olderThanDays != null
        ? `, older than ${doctor.retention.olderThanDays} days`
        : " (age-based deletion disabled by default)";
      process.stdout.write(`  Retention:      keep latest ${doctor.retention.keepLatest}${olderMsg}\n`);
    }
  });

// ---------------------------------------------------------------------------
// Parse
// ---------------------------------------------------------------------------

program.parse(process.argv);
