import { homedir } from "node:os";
import { join } from "node:path";

export function getLensportHome(): string {
  return process.env.LENSPORT_HOME || join(homedir(), ".lensport");
}

export function getShotsDir(): string {
  const home = getLensportHome();
  return process.env.LENSPORT_DIR || join(home, "shots");
}

export function getMetadataPath(): string {
  return join(getLensportHome(), "shots.jsonl");
}

export function getRetentionConfig(): RetentionConfig {
  return {
    keepLatest: 100,
    olderThanDays: null,
  };
}

export type RetentionConfig = {
  keepLatest: number;
  /** Age-based deletion is opt-in. null means not enabled by default. */
  olderThanDays: number | null;
};

export type ConfigSummary = {
  lensportHome: string;
  shotsDir: string;
  metadataPath: string;
  platform: string;
  nodeVersion: string;
  retention: RetentionConfig;
};
