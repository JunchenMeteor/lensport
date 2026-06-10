import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { join } from "node:path";

const CLI = join(__dirname, "..", "dist", "cli.js");

describe("CLI entry", () => {
  it("--help prints usage and lists all commands", () => {
    const { status, stdout } = spawnSync("node", [CLI, "--help"], { encoding: "utf-8" });
    expect(status).toBe(0);
    expect(stdout).toContain("lensport");
    expect(stdout).toContain("server");
    expect(stdout).toContain("capture");
    expect(stdout).toContain("latest");
    expect(stdout).toContain("list");
    expect(stdout).toContain("clean");
    expect(stdout).toContain("doctor");
  });

  it("--version prints version", () => {
    const { status, stdout } = spawnSync("node", [CLI, "--version"], { encoding: "utf-8" });
    expect(status).toBe(0);
    expect(stdout).toMatch(/^\d+\.\d+\.\d+/);
  });

  it("doctor --json returns valid config", () => {
    const { status, stdout } = spawnSync("node", [CLI, "doctor", "--json"], { encoding: "utf-8" });
    expect(status).toBe(0);
    const output = JSON.parse(stdout);
    expect(output.lensportHome).toContain(".lensport");
    expect(output.platform).toBeDefined();
    expect(output.capture.commandAvailable).toBeTypeOf("boolean");
    // Default retention: olderThanDays must be null (opt-in only)
    expect(output.retention.keepLatest).toBe(100);
    expect(output.retention.olderThanDays).toBeNull();
  });

  it("latest --json returns null when store is empty", () => {
    const { status, stdout } = spawnSync("node", [CLI, "latest", "--json"], {
      encoding: "utf-8",
      env: { ...process.env, LENSPORT_HOME: join(__dirname, "..", "tmp-empty-store") },
    });
    expect(status).toBe(0);
    expect(JSON.parse(stdout)).toBeNull();
  });

  it("list --json returns array", () => {
    const { status, stdout } = spawnSync("node", [CLI, "list", "--json"], {
      encoding: "utf-8",
      env: { ...process.env, LENSPORT_HOME: join(__dirname, "..", "tmp-empty-store") },
    });
    expect(status).toBe(0);
    expect(Array.isArray(JSON.parse(stdout))).toBe(true);
  });

  it("clean --json returns counts", () => {
    const { status, stdout } = spawnSync("node", [CLI, "clean", "--json"], {
      encoding: "utf-8",
      env: { ...process.env, LENSPORT_HOME: join(__dirname, "..", "tmp-empty-store") },
    });
    expect(status).toBe(0);
    const output = JSON.parse(stdout);
    expect(output.deleted).toBeTypeOf("number");
    expect(output.kept).toBeTypeOf("number");
  });

  it("clean with --older-than 7d applies age-based deletion", () => {
    const { status, stdout } = spawnSync("node", [CLI, "clean", "--older-than", "7d", "--json"], {
      encoding: "utf-8",
      env: { ...process.env, LENSPORT_HOME: join(__dirname, "..", "tmp-empty-store") },
    });
    expect(status).toBe(0);
    const output = JSON.parse(stdout);
    expect(output.deleted).toBeTypeOf("number");
    expect(output.kept).toBeTypeOf("number");
  });

  it("list rejects invalid --limit", () => {
    const { status, stdout } = spawnSync("node", [CLI, "list", "--limit", "abc", "--json"], {
      encoding: "utf-8",
      env: { ...process.env, LENSPORT_HOME: join(__dirname, "..", "tmp-empty-store") },
    });
    expect(status).not.toBe(0);
    // With --json, errors are written to stdout
    expect(stdout).toContain("INVALID_ARGUMENT");
  });

  it("clean rejects invalid --keep", () => {
    const { status, stdout } = spawnSync("node", [CLI, "clean", "--keep", "-5", "--json"], {
      encoding: "utf-8",
      env: { ...process.env, LENSPORT_HOME: join(__dirname, "..", "tmp-empty-store") },
    });
    expect(status).not.toBe(0);
    expect(stdout).toContain("INVALID_ARGUMENT");
  });

  it("doctor --verify-capture includes capture verification", () => {
    const { status, stdout } = spawnSync("node", [CLI, "doctor", "--verify-capture", "--json"], {
      encoding: "utf-8",
    });
    expect(status).toBe(0);
    const output = JSON.parse(stdout);
    expect(output.capture.commandAvailable).toBeTypeOf("boolean");
    expect(output.capture.captureVerified).toBeTypeOf("boolean");
    expect(output.capture).toHaveProperty("captureError");
  });
});
