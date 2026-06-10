import { existsSync, statSync, writeFileSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import type { CaptureProvider, CaptureOptions, CaptureResult } from "./index.js";
import { execCommand } from "../platform/process.js";
import { ScreenMcpError } from "../utils/errors.js";

async function checkPowerShellAvailable(): Promise<boolean> {
  try {
    const result = await execCommand("powershell", ["-Command", "Write-Host 'ok'"]);
    return result.exitCode === 0;
  } catch {
    return false;
  }
}

const CAPTURE_SCRIPT = `
Add-Type -AssemblyName System.Windows.Forms,System.Drawing
$bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bitmap = New-Object System.Drawing.Bitmap $bounds.Width, $bounds.Height
$graphics = [System.Drawing.Graphics]::FromImage($bitmap)
$graphics.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size)
$bitmap.Save('__PATH__', [System.Drawing.Imaging.ImageFormat]::Png)
$graphics.Dispose()
$bitmap.Dispose()
`;

/**
 * Escape a path for use inside a PowerShell single-quoted string.
 * Inside PowerShell single quotes, the only special character is ' which
 * must be doubled: ' -> ''. Backslashes are literal and need no escaping.
 */
export function escapePowerShellSingleQuoted(value: string): string {
  return value.replace(/'/g, "''");
}

export async function captureWindows(outputPath: string): Promise<CaptureResult> {
  // Write PowerShell script to temp file
  const scriptPath = join(tmpdir(), `lensport-capture-${randomUUID()}.ps1`);
  const safePath = escapePowerShellSingleQuoted(outputPath);
  const script = CAPTURE_SCRIPT.replace("__PATH__", safePath);
  writeFileSync(scriptPath, script, "utf-8");

  try {
    const result = await execCommand("powershell", [
      "-ExecutionPolicy",
      "Bypass",
      "-File",
      scriptPath,
    ]);

    if (result.exitCode !== 0) {
      throw new ScreenMcpError(
        "CAPTURE_FAILED",
        `PowerShell capture failed with exit code ${result.exitCode}: ${result.stderr}`,
      );
    }

    if (!existsSync(outputPath)) {
      throw new ScreenMcpError(
        "CAPTURE_FAILED",
        "PowerShell capture did not produce an output file",
      );
    }

    const stats = statSync(outputPath);
    if (stats.size === 0) {
      throw new ScreenMcpError(
        "SCREEN_PERMISSION_DENIED",
        "PowerShell produced an empty file. Check display permissions.",
      );
    }

    return { path: outputPath, mimeType: "image/png" };
  } catch (err) {
    if (err instanceof ScreenMcpError) {
      throw err;
    }
    throw new ScreenMcpError(
      "CAPTURE_FAILED",
      `PowerShell capture failed: ${err instanceof Error ? err.message : String(err)}`,
    );
  } finally {
    // Clean up temp script
    try {
      unlinkSync(scriptPath);
    } catch {
      // Best effort
    }
  }
}

export const windowsProvider: CaptureProvider = {
  name: "windows-powershell",

  async isAvailable(): Promise<boolean> {
    return process.platform === "win32" && (await checkPowerShellAvailable());
  },

  async captureScreen(options: CaptureOptions): Promise<CaptureResult> {
    return captureWindows(options.outputPath);
  },
};
