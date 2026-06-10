import { existsSync, statSync } from "node:fs";
import type { CaptureProvider, CaptureOptions, CaptureResult } from "./index.js";
import { execCommand } from "../platform/process.js";
import { ScreenMcpError } from "../utils/errors.js";

async function checkScreencaptureAvailable(): Promise<boolean> {
  try {
    const result = await execCommand("which", ["screencapture"]);
    return result.exitCode === 0 && result.stdout.trim().length > 0;
  } catch {
    return false;
  }
}

export async function captureMacOs(outputPath: string): Promise<CaptureResult> {
  let result;
  try {
    result = await execCommand("screencapture", ["-x", outputPath]);
  } catch (err) {
    throw new ScreenMcpError(
      "CAPTURE_FAILED",
      `Failed to run screencapture: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  if (result.exitCode !== 0) {
    throw new ScreenMcpError(
      "CAPTURE_FAILED",
      `screencapture failed with exit code ${result.exitCode}: ${result.stderr}`,
    );
  }

  if (!existsSync(outputPath)) {
    throw new ScreenMcpError("CAPTURE_FAILED", "screencapture did not produce an output file");
  }

  const stats = statSync(outputPath);
  if (stats.size === 0) {
    throw new ScreenMcpError(
      "SCREEN_PERMISSION_DENIED",
      "screencapture produced an empty file. Check Screen Recording permission in System Settings.",
    );
  }

  return { path: outputPath, mimeType: "image/png" };
}

export const macOsProvider: CaptureProvider = {
  name: "macos-screencapture",

  async isAvailable(): Promise<boolean> {
    return process.platform === "darwin" && (await checkScreencaptureAvailable());
  },

  async captureScreen(options: CaptureOptions): Promise<CaptureResult> {
    return captureMacOs(options.outputPath);
  },
};
