export type ScreenMcpErrorCode =
  | "CAPTURE_UNSUPPORTED"
  | "CAPTURE_FAILED"
  | "STORE_UNAVAILABLE"
  | "SCREEN_PERMISSION_DENIED"
  | "SCREENSHOT_NOT_FOUND"
  | "INVALID_ARGUMENT";

export class ScreenMcpError extends Error {
  public readonly code: ScreenMcpErrorCode;

  constructor(code: ScreenMcpErrorCode, message: string) {
    super(message);
    this.name = "ScreenMcpError";
    this.code = code;
  }
}
