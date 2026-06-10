import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  captureScreen,
  getLatestScreenshot,
  listRecentScreenshots,
  deleteScreenshot,
  getConfig,
} from "./tools.js";
import { DeleteScreenshotSchema, ListRecentSchema } from "./schemas.js";

/**
 * Start the Lensport MCP server on stdio transport.
 *
 * This function blocks until the transport closes.
 */
export async function serve(): Promise<void> {
  const server = new McpServer({
    name: "lensport",
    version: "0.1.0",
  });

  // ---- capture_screen ----------------------------------------------------
  server.registerTool(
    "capture_screen",
    {
      description:
        "Capture the current screen and store the screenshot locally. Returns screenshot metadata including the local file path.",
    },
    async () => captureScreen(),
  );

  // ---- get_latest_screenshot ----------------------------------------------
  server.registerTool(
    "get_latest_screenshot",
    {
      description:
        "Return the most recent screenshot metadata, or null if no screenshots have been captured.",
    },
    async () => getLatestScreenshot(),
  );

  // ---- list_recent_screenshots --------------------------------------------
  server.registerTool(
    "list_recent_screenshots",
    {
      description:
        "Return the most recent screenshots, newest first. Maximum 50 records.",
      inputSchema: ListRecentSchema,
    },
    async (args) => listRecentScreenshots(args),
  );

  // ---- delete_screenshot --------------------------------------------------
  server.registerTool(
    "delete_screenshot",
    {
      description:
        "Delete a screenshot record and its image file by ID.",
      inputSchema: DeleteScreenshotSchema,
    },
    async (args) => deleteScreenshot(args),
  );

  // ---- get_config ---------------------------------------------------------
  server.registerTool(
    "get_config",
    {
      description:
        "Return Lensport configuration: storage paths, platform, retention policy, and privacy summary.",
    },
    async () => getConfig(),
  );

  const transport = new StdioServerTransport();
  await server.connect(transport);

  // The server stays alive until the transport closes (client disconnects).
  // Keep the process alive without busy-waiting.
  await new Promise<void>((resolve) => {
    transport.onclose = () => resolve();
  });
}
