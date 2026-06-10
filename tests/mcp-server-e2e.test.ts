import { describe, it, expect, afterAll } from "vitest";
import { spawn, ChildProcess } from "node:child_process";
import { tmpdir } from "node:os";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { createInterface, Interface } from "node:readline";

const testHome = mkdtempSync(join(tmpdir(), "lensport-e2e-"));
const CLI = join(__dirname, "..", "dist", "cli.js");

function startServer(): { proc: ChildProcess; rl: Interface; pending: Map<number, (msg: unknown) => void> } {
  const pending = new Map<number, (msg: unknown) => void>();
  const proc = spawn("node", [CLI, "server"], {
    env: { ...process.env, LENSPORT_HOME: testHome },
    stdio: ["pipe", "pipe", "pipe"],
  });

  const rl = createInterface({ input: proc.stdout! });
  let buffer = "";

  proc.stdout!.on("data", (chunk: Buffer) => {
    buffer += chunk.toString();
    // MCP JSON-RPC messages are newline-delimited
    while (buffer.includes("\n")) {
      const idx = buffer.indexOf("\n");
      const line = buffer.slice(0, idx).trim();
      buffer = buffer.slice(idx + 1);
      if (!line) continue;
      try {
        const msg = JSON.parse(line);
        if (msg.id !== undefined && pending.has(msg.id)) {
          pending.get(msg.id)!(msg);
          pending.delete(msg.id);
        }
      } catch {
        // Skip non-JSON lines (stderr, etc.)
      }
    }
  });

  return { proc, rl, pending };
}

function send(proc: ChildProcess, msg: object): void {
  proc.stdin!.write(JSON.stringify(msg) + "\n");
}

function sendAndWait(
  proc: ChildProcess,
  pending: Map<number, (msg: unknown) => void>,
  msg: object & { id: number },
): Promise<unknown> {
  return new Promise((resolve, reject) => {
    pending.set(msg.id, resolve);
    proc.stdin!.write(JSON.stringify(msg) + "\n");
    // Timeout after 5 seconds
    setTimeout(() => {
      if (pending.has(msg.id)) {
        pending.delete(msg.id);
        reject(new Error(`Timeout waiting for response to id=${msg.id}`));
      }
    }, 5000);
  });
}

describe("MCP server e2e", () => {
  afterAll(() => {
    try { rmSync(testHome, { recursive: true, force: true }); } catch { /* ignore */ }
  });

  it("starts and responds to initialize", async () => {
    const { proc, pending, rl } = startServer();

    try {
      const initResponse = await sendAndWait(proc, pending, {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-03-26",
          capabilities: {},
          clientInfo: { name: "test", version: "1.0" },
        },
      });

      const ir = initResponse as { result?: { serverInfo?: { name: string } } };
      expect(ir.result?.serverInfo?.name).toBe("lensport");
    } finally {
      proc.kill();
      rl.close();
    }
  });

  it("lists tools after initialization", async () => {
    const { proc, pending, rl } = startServer();

    try {
      // Initialize first
      await sendAndWait(proc, pending, {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-03-26",
          capabilities: {},
          clientInfo: { name: "test", version: "1.0" },
        },
      });

      // Send initialized notification
      send(proc, { jsonrpc: "2.0", method: "notifications/initialized" });

      // List tools
      const toolsResponse = await sendAndWait(proc, pending, {
        jsonrpc: "2.0",
        id: 2,
        method: "tools/list",
        params: {},
      });

      const tr = toolsResponse as { result?: { tools?: { name: string }[] } };
      const toolNames = tr.result?.tools?.map((t) => t.name).sort();
      expect(toolNames).toContain("capture_screen");
      expect(toolNames).toContain("get_latest_screenshot");
      expect(toolNames).toContain("list_recent_screenshots");
      expect(toolNames).toContain("delete_screenshot");
      expect(toolNames).toContain("get_config");
    } finally {
      proc.kill();
      rl.close();
    }
  });

  it("calls get_config tool and returns valid data", async () => {
    const { proc, pending, rl } = startServer();

    try {
      await sendAndWait(proc, pending, {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-03-26",
          capabilities: {},
          clientInfo: { name: "test", version: "1.0" },
        },
      });

      send(proc, { jsonrpc: "2.0", method: "notifications/initialized" });

      const callResponse = await sendAndWait(proc, pending, {
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: { name: "get_config", arguments: {} },
      });

      const cr = callResponse as { result?: { content?: { type: string; text: string }[] } };
      expect(cr.result?.content).toBeDefined();
      const text = cr.result?.content?.find((c) => c.type === "text")?.text;
      expect(text).toBeDefined();
      const config = JSON.parse(text!);
      expect(config.platform).toBeDefined();
      expect(config.capture).toBeDefined();
    } finally {
      proc.kill();
      rl.close();
    }
  });

  it("calls get_latest_screenshot and returns null initially", async () => {
    const { proc, pending, rl } = startServer();

    try {
      await sendAndWait(proc, pending, {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-03-26",
          capabilities: {},
          clientInfo: { name: "test", version: "1.0" },
        },
      });

      send(proc, { jsonrpc: "2.0", method: "notifications/initialized" });

      const callResponse = await sendAndWait(proc, pending, {
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: { name: "get_latest_screenshot", arguments: {} },
      });

      const cr = callResponse as { result?: { content?: { type: string; text: string }[] } };
      const text = cr.result?.content?.find((c) => c.type === "text")?.text;
      expect(text).toBeDefined();
      expect(JSON.parse(text!)).toBeNull();
    } finally {
      proc.kill();
      rl.close();
    }
  });
});
