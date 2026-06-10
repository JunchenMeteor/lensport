import { describe, it, expect, vi, beforeEach } from "vitest";
import { writeFileSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getCaptureProvider } from "../src/capture/index.js";
import { unsupportedProvider } from "../src/capture/unsupported.js";
import { ScreenMcpError } from "../src/utils/errors.js";

describe("capture provider selection", () => {
  it("getCaptureProvider returns a provider with correct interface", () => {
    const provider = getCaptureProvider();
    expect(provider).toBeDefined();
    expect(typeof provider.name).toBe("string");
    expect(typeof provider.isAvailable).toBe("function");
    expect(typeof provider.captureScreen).toBe("function");
  });

  it("getCaptureProvider returns a valid provider on current platform", () => {
    const provider = getCaptureProvider();
    const validNames = ["macos-screencapture", "windows-powershell", "unsupported"];
    expect(validNames).toContain(provider.name);
  });
});

describe("unsupported provider", () => {
  it("isAvailable returns false", async () => {
    const available = await unsupportedProvider.isAvailable();
    expect(available).toBe(false);
  });

  it("captureScreen throws CAPTURE_UNSUPPORTED", async () => {
    await expect(
      unsupportedProvider.captureScreen({ outputPath: "/tmp/test.png" }),
    ).rejects.toThrow(ScreenMcpError);
    await expect(
      unsupportedProvider.captureScreen({ outputPath: "/tmp/test.png" }),
    ).rejects.toMatchObject({
      code: "CAPTURE_UNSUPPORTED",
    });
  });
});

describe("macOS capture error handling", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("captureMacOs wraps execCommand errors as ScreenMcpError", async () => {
    const processMod = await import("../src/platform/process.js");
    vi.spyOn(processMod, "execCommand").mockRejectedValue(new Error("command not found"));

    const { captureMacOs } = await import("../src/capture/macos.js");
    await expect(captureMacOs("/tmp/test.png")).rejects.toThrow(ScreenMcpError);
  });

  it("captureMacOs throws CAPTURE_FAILED on non-zero exit", async () => {
    const processMod = await import("../src/platform/process.js");
    vi.spyOn(processMod, "execCommand").mockResolvedValue({
      exitCode: 1,
      stdout: "",
      stderr: "screencapture: cannot capture",
    });

    const { captureMacOs } = await import("../src/capture/macos.js");
    await expect(captureMacOs("/tmp/test.png")).rejects.toMatchObject({
      code: "CAPTURE_FAILED",
    });
  });

  it("captureMacOs throws CAPTURE_FAILED when no output file is produced", async () => {
    const processMod = await import("../src/platform/process.js");
    vi.spyOn(processMod, "execCommand").mockResolvedValue({
      exitCode: 0,
      stdout: "",
      stderr: "",
    });

    const { captureMacOs } = await import("../src/capture/macos.js");
    // Pass a path that doesn't exist — screencapture "succeeds" but file is missing
    await expect(captureMacOs("/tmp/nonexistent-lensport-test.png")).rejects.toMatchObject({
      code: "CAPTURE_FAILED",
    });
  });

  it("captureMacOs throws SCREEN_PERMISSION_DENIED on empty output file", async () => {
    const processMod = await import("../src/platform/process.js");
    vi.spyOn(processMod, "execCommand").mockResolvedValue({
      exitCode: 0,
      stdout: "",
      stderr: "",
    });

    // Create an actual empty file
    const emptyFile = join(tmpdir(), "lensport-empty-test.png");
    writeFileSync(emptyFile, "");

    try {
      const { captureMacOs } = await import("../src/capture/macos.js");
      await expect(captureMacOs(emptyFile)).rejects.toMatchObject({
        code: "SCREEN_PERMISSION_DENIED",
      });
    } finally {
      try {
        unlinkSync(emptyFile);
      } catch {
        // ignore
      }
    }
  });
});

describe("Windows capture error handling", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("captureWindows throws CAPTURE_FAILED on non-zero exit", async () => {
    const processMod = await import("../src/platform/process.js");
    vi.spyOn(processMod, "execCommand").mockResolvedValue({
      exitCode: 1,
      stdout: "",
      stderr: "PowerShell error",
    });

    const { captureWindows } = await import("../src/capture/windows.js");
    await expect(captureWindows("/tmp/test.png")).rejects.toMatchObject({
      code: "CAPTURE_FAILED",
    });
  });

  it("escapePowerShellSingleQuoted escapes single quotes correctly", async () => {
    const { escapePowerShellSingleQuoted } = await import("../src/capture/windows.js");

    // Normal path — unchanged
    expect(escapePowerShellSingleQuoted("C:\\Users\\test.png")).toBe("C:\\Users\\test.png");

    // Path with single quote — doubled
    expect(escapePowerShellSingleQuoted("C:\\Users\\O'Brien\\test.png")).toBe(
      "C:\\Users\\O''Brien\\test.png",
    );

    // Multiple single quotes
    expect(escapePowerShellSingleQuoted("It's O'Brien's file.png")).toBe(
      "It''s O''Brien''s file.png",
    );

    // No single quotes — unchanged
    expect(escapePowerShellSingleQuoted("/home/user/file.png")).toBe("/home/user/file.png");
  });
});
