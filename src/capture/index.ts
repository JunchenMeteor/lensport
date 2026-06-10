export type CaptureOptions = {
  display?: "main" | "all";
  outputPath: string;
};

export type CaptureResult = {
  path: string;
  mimeType: "image/png";
};

export interface CaptureProvider {
  readonly name: string;
  isAvailable(): Promise<boolean>;
  captureScreen(options: CaptureOptions): Promise<CaptureResult>;
}

import { macOsProvider } from "./macos.js";
import { windowsProvider } from "./windows.js";
import { unsupportedProvider } from "./unsupported.js";

export function getCaptureProvider(): CaptureProvider {
  switch (process.platform) {
    case "darwin":
      return macOsProvider;
    case "win32":
      return windowsProvider;
    default:
      return unsupportedProvider;
  }
}
