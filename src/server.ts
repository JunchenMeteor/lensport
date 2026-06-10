/**
 * Lensport MCP server (stdio transport).
 *
 * v0.1 stub — full implementation in Phase 5.
 */
export async function startServer(): Promise<void> {
  const { serve } = await import("./mcp/serve.js");
  await serve();
}
