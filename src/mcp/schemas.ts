import { z } from "zod";

/**
 * Input schemas for MCP tool parameters.
 */

export const DeleteScreenshotSchema = {
  id: z.string().describe("Screenshot record ID to delete"),
};

export const ListRecentSchema = {
  limit: z
    .number()
    .int()
    .min(1)
    .max(50)
    .default(10)
    .describe("Maximum number of screenshots to return (1-50)"),
};

/**
 * Output schema for ScreenshotRecord returned by tools.
 */
export const ScreenshotRecordSchema = z.object({
  id: z.string(),
  path: z.string(),
  createdAt: z.string(),
  source: z.enum(["screen", "window", "clipboard"]),
  display: z.string(),
  mimeType: z.literal("image/png"),
  bytes: z.number(),
  width: z.number().optional(),
  height: z.number().optional(),
  sha256: z.string().optional(),
});

export const CleanResultSchema = z.object({
  deleted: z.number(),
  kept: z.number(),
});

export const ConfigSummarySchema = z.object({
  lensportHome: z.string(),
  shotsDir: z.string(),
  metadataPath: z.string(),
  platform: z.string(),
  nodeVersion: z.string(),
  retention: z.object({
    keepLatest: z.number(),
    olderThanDays: z.number().nullable(),
  }),
  capture: z.object({
    provider: z.string(),
    available: z.boolean(),
  }),
});
