import type { CaptureProvider, CaptureOptions, CaptureResult } from "./index.js";
import { ScreenMcpError } from "../utils/errors.js";

export const unsupportedProvider: CaptureProvider = {
  name: "unsupported",

  async isAvailable(): Promise<boolean> {
    return false;
  },

  async captureScreen(_options: CaptureOptions): Promise<CaptureResult> {
    throw new ScreenMcpError(
      "CAPTURE_UNSUPPORTED",
      `Screen capture is not supported on ${process.platform} in Lensport v0.1. Use macOS or Windows, or contribute a provider for your platform.`,
    );
  },
};
