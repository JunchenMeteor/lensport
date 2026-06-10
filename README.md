# Lensport

<p align="center">
  <strong>Local screen context MCP server for AI coding agents</strong>
</p>

<p align="center">
  <a href="https://nodejs.org"><img alt="Node.js" src="https://img.shields.io/badge/Node.js-%3E%3D20-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" /></a>
  <a href="https://www.typescriptlang.org"><img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-6.0-3178C6?style=for-the-badge&logo=typescript&logoColor=white" /></a>
  <a href="https://modelcontextprotocol.io"><img alt="MCP" src="https://img.shields.io/badge/MCP-1.29-FF6B6B?style=for-the-badge" /></a>
  <img alt="macOS" src="https://img.shields.io/badge/macOS-supported-000000?style=for-the-badge&logo=apple&logoColor=white" />
  <img alt="Windows" src="https://img.shields.io/badge/Windows-supported-0078D6?style=for-the-badge&logo=windows&logoColor=white" />
</p>

<p align="center">
  <a href="https://github.com/JunchenMeteor/lensport/issues"><img alt="Issues" src="https://img.shields.io/badge/Links-Issues-1F6FEB" /></a>
</p>

<p align="center">
  <a href="README.md"><img alt="Docs English" src="https://img.shields.io/badge/Docs-English-black" /></a>
  <a href="README.zh-CN.md"><img alt="Docs 中文" src="https://img.shields.io/badge/Docs-%E4%B8%AD%E6%96%87-red" /></a>
</p>

Lensport gives MCP-capable AI coding agents (Claude Code, Cursor, Gemini CLI, and others) the ability to **see your screen**. It runs a local MCP server over stdio — no cloud, no telemetry, no background recording.

## Table of Contents

- [Maintainer](#maintainer)
- [Background](#background)
- [Core Capabilities](#core-capabilities)
- [System Architecture](#system-architecture)
- [Project Structure](#project-structure)
- [Install](#install)
- [Run](#run)
- [MCP Tools](#mcp-tools)
- [CLI Reference](#cli-reference)
- [MCP Client Configuration](#mcp-client-configuration)
- [Privacy Model](#privacy-model)
- [Troubleshooting](#troubleshooting)
- [Comparison](#comparison)
- [Development](#development)
- [Supported Platforms](#supported-platforms)
- [Validation](#validation)
- [Roadmap](#roadmap)

## Maintainer

Lensport is initiated and maintained by **Meteor**.

The core idea is simple: when an AI coding agent helps you debug a UI or check a rendered page, it should be able to see your screen directly — without you having to screenshot and paste manually. Lensport makes this natural and privacy-safe through the MCP open standard.

## Background

AI coding agents today face several pain points when understanding UI context:

- **Manual screenshot pasting**: `Cmd+Shift+4` → drag into the chat window breaks the workflow.
- **Private protocols**: Tools like AgentShot offer auto-capture but use proprietary APIs tied to specific platforms.
- **Privacy concerns**: Many screenshot tools upload to the cloud with no user control over storage.

Lensport takes the opposite approach: **MCP open standard + fully local + explicit trigger**.

```mermaid
sequenceDiagram
    participant Agent as AI Coding Agent
    participant MCP as Lensport MCP Server
    participant OS as OS Screen Capture

    Agent->>MCP: Call capture_screen
    MCP->>OS: screencapture -x (macOS)<br/>or PowerShell .NET (Windows)
    OS->>MCP: PNG image file
    MCP->>MCP: Store to ~/.lensport/shots<br/>Write JSONL metadata
    MCP->>Agent: Return metadata + PNG image content (base64)
    Agent->>Agent: Analyze screen content, continue work
```

## Core Capabilities

- MCP standard protocol — any MCP-capable agent can connect
- Local screen capture — macOS via `screencapture`, Windows via PowerShell .NET
- JSONL local storage — metadata written to `~/.lensport/shots.jsonl`
- Retention policy — configurable keep-latest-N cleanup, with optional age-based expiry (opt-in via `--older-than`)
- CLI tool — `capture`, `latest`, `list`, `clean`, `doctor`, `server` commands
- 5 MCP tools — `capture_screen` / `get_latest_screenshot` / `list_recent_screenshots` / `delete_screenshot` / `get_config`
- JSON output — all CLI commands support `--json` for scripting
- Environment variable overrides — `LENSPORT_HOME` / `LENSPORT_DIR`
- Linux explicit error — clear unsupported message in v0.1, no silent failure
- macOS permission detection — empty screenshot file triggers a Screen Recording permission hint

## System Architecture

```mermaid
flowchart TB
    Agent[AI Coding Agent<br/>Claude Code / Cursor / Gemini CLI]
    CLI[Lensport CLI<br/>lensport capture / latest / list / clean / doctor]

    subgraph MCP[MCP Server]
        Server[StdioServerTransport]
        Tools[Tool Handlers<br/>capture_screen / get_latest / list / delete / get_config]
    end

    subgraph Core[Core Modules]
        Capture[Capture Providers<br/>macOS screencapture / Windows PowerShell]
        Store[Storage<br/>JSONL metadata + PNG files]
        Retention[Retention<br/>Expiry cleanup]
    end

    subgraph FS[Local Filesystem]
        Home[~/.lensport/]
        Shots[~/.lensport/shots/]
        Meta[~/.lensport/shots.jsonl]
    end

    Agent -->|MCP stdio| MCP
    CLI --> Core
    MCP --> Core
    Capture --> Shots
    Store --> Meta
    Store --> Shots
    Retention --> Meta
    Retention --> Shots
```

Responsibility boundaries:

- `src/cli.ts` — command entry point, argument parsing, module dispatch.
- `src/mcp/` — MCP server lifecycle, tool registration, and handler implementation.
- `src/capture/` — platform capture implementations behind a unified `CaptureProvider` interface.
- `src/store/` — JSONL persistence and retention policy cleanup.
- `src/platform/` — process execution and path utilities.
- `src/utils/` — unified `ScreenMcpError` error type.

## Project Structure

```text
lensport/
├── .github/workflows/
│   ├── ci.yml               Node 20/22 automated checks
│   └── release.yml          npm publish --provenance
├── src/
│   ├── cli.ts                Command entry (7 commands)
│   ├── server.ts             MCP server entry
│   ├── config.ts             Path config, environment variables
│   ├── capture/
│   │   ├── index.ts          Provider selection
│   │   ├── macos.ts          macOS screencapture
│   │   ├── windows.ts        Windows PowerShell
│   │   └── unsupported.ts    Linux error message
│   ├── mcp/
│   │   ├── tools.ts          5 MCP tool handlers
│   │   ├── schemas.ts        Zod parameter validation
│   │   └── serve.ts          StdioServerTransport
│   ├── store/
│   │   ├── shot-store.ts     JSONL CRUD
│   │   └── retention.ts      Expiry cleanup
│   ├── platform/
│   │   ├── paths.ts          Directory creation
│   │   └── process.ts        Child process execution
│   └── utils/
│       └── errors.ts         ScreenMcpError
├── tests/                    5 test files
├── README.md
├── README.zh-CN.md
├── LICENSE
└── SECURITY.md
```

## Install

Requires **Node.js >= 20**.

```bash
npm install -g lensport
```

Verify installation:

```bash
lensport doctor
```

## Run

### CLI Commands

```bash
# Capture your screen
lensport capture

# View the latest screenshot
lensport latest

# List recent 10 screenshots
lensport list --limit 10

# Keep latest 100 screenshots (default)
lensport clean

# Also delete screenshots older than 7 days
lensport clean --older-than 7d --keep 100

# Diagnostic information
lensport doctor --json

# Start MCP server (for AI agents)
lensport server
```

All commands support `--json` for machine-readable output.

### Development Run

```bash
git clone https://github.com/JunchenMeteor/lensport.git
cd lensport
npm ci
npm run dev -- capture    # run via tsx, no build needed
```

## MCP Tools

Lensport exposes 5 tools to AI agents:

| Tool | Parameters | Description |
| ---- | ---------- | ----------- |
| `capture_screen` | None | Capture current screen, return metadata + base64 PNG image content |
| `get_latest_screenshot` | None | Return most recent screenshot metadata, or null |
| `list_recent_screenshots` | `limit` (1–50, default 10) | Return recent screenshots, newest first |
| `delete_screenshot` | `id` (required) | Delete screenshot record and image file by ID |
| `get_config` | None | Return storage paths, platform, retention policy, privacy info |

## CLI Reference

```bash
# Capture screenshot
lensport capture [--json]

# Show latest screenshot
lensport latest [--json]

# List recent screenshots
lensport list [--limit 10] [--json]

# Keep latest 100 screenshots (default, no age-based deletion)
lensport clean [--keep 100] [--json]

# Also delete screenshots older than N days (opt-in)
lensport clean --older-than 7d [--keep 100] [--json]

# Diagnostic information
lensport doctor [--json]

# Start MCP server
lensport server
```

## MCP Client Configuration

### Claude Code (`~/.claude/claude_desktop_config.json` or project `.mcp.json`)

```json
{
  "mcpServers": {
    "lensport": {
      "command": "npx",
      "args": ["-y", "lensport", "server"]
    }
  }
}
```

### Cursor (`.cursor/mcp.json`)

```json
{
  "mcpServers": {
    "lensport": {
      "command": "npx",
      "args": ["-y", "lensport", "server"]
    }
  }
}
```

### Generic MCP Client

```json
{
  "mcpServers": {
    "lensport": {
      "command": "lensport",
      "args": ["server"]
    }
  }
}
```

## Privacy Model

- **100% local.** Screenshots are stored in `~/.lensport/shots` and never leave your machine.
- **No telemetry.** Lensport does not collect usage data, crash reports, or analytics.
- **No cloud upload.** There is no cloud component, no sync, no remote storage.
- **Explicit capture only.** Screenshots are only taken when you (or an AI agent you've authorized) call the capture command or tool.
- **No background daemon.** Lensport runs only when you invoke a command or connect an MCP client.
- **Retention control.** Default: keep latest 100 screenshots. Age-based deletion is opt-in — use `lensport clean --older-than 7d` to remove old ones.

### Environment Variables

| Variable | Default | Description |
| -------- | ------- | ----------- |
| `LENSPORT_HOME` | `~/.lensport` | Root directory for all Lensport data |
| `LENSPORT_DIR` | `$LENSPORT_HOME/shots` | Directory for screenshot image files |

## Troubleshooting

### macOS: empty screenshots or "Screen Recording permission" error

Open **System Settings → Privacy & Security → Screen Recording** and ensure your terminal app (Terminal.app, iTerm2, VS Code, etc.) has permission.

```bash
# Manually verify screencapture works
screencapture -x /tmp/test.png && ls -la /tmp/test.png
```

### Windows: PowerShell execution errors

Ensure PowerShell is available. Lensport uses `-ExecutionPolicy Bypass` for its capture script.

### Linux: unsupported

Linux is not supported in v0.1. You will see a clear error message:

```
Screen capture is not supported on linux in Lensport v0.1.
```

### MCP server not connecting

Verify `lensport` is installed globally or available in your PATH. Run `lensport doctor` to check.

## Comparison

### vs. Direct Image Paste

Pasting screenshots directly into chat works for one-off interactions but requires manual effort. Lensport lets the AI agent **request** a screenshot when it needs one — useful for debugging UI, verifying rendered output, or checking app state mid-task.

### vs. AgentShot

| | Lensport | AgentShot |
| - | -------- | --------- |
| Protocol | MCP (open standard) | Proprietary |
| Client support | Any MCP-capable agent | Specific integrations |
| Privacy | Fully local, no cloud | — |
| Platforms | macOS, Windows | macOS |

## Development

```bash
git clone https://github.com/JunchenMeteor/lensport.git
cd lensport
npm ci
npm run check        # typecheck + lint + test + build
```

### Scripts

| Script | Description |
| ------ | ----------- |
| `npm run build` | Compile TypeScript via tsup |
| `npm run dev` | Run CLI directly via tsx |
| `npm test` | Run tests via vitest |
| `npm run typecheck` | TypeScript type checking |
| `npm run lint` | ESLint |
| `npm run check` | All of the above + build |

## Supported Platforms

| Platform | Status |
| -------- | ------ |
| macOS | ✅ Supported (uses `screencapture`) |
| Windows | ✅ Supported (uses PowerShell + .NET) |
| Linux | ⚠️ Unsupported in v0.1 (clear error message) |

## Validation

```bash
npm run check       # typecheck + lint + test + build
npm test            # run tests only (35 tests)
node dist/cli.js doctor --json   # verify CLI works
```

## Roadmap

```mermaid
flowchart LR
    MVP[MVP<br/>macOS/Windows capture<br/>MCP stdio / CLI / JSONL storage]
    Linux[Linux Support<br/>GNOME / KDE / X11 capture]
    MultiDisplay[Multi-Display<br/>Primary / All / Window capture]
    Quality[Quality<br/>Interactive CLI / Screenshot preview / More formats]

    MVP --> Linux --> MultiDisplay --> Quality
```

### Technical Evolution

| Phase | Description | Status |
|-------|-------------|--------|
| **MVP** | macOS/Windows capture, MCP stdio server, JSONL storage, CLI commands, CI/CD | ✅ Delivered |
| **Linux support** | GNOME Screenshot / KDE Spectacle / X11 xwd capture providers | 📋 Planned |
| **Multi-display** | `display: all` multi-screen, display selection, window capture | 📋 Planned |
| **Quality** | Interactive CLI, screenshot preview, JPEG/WebP output, daemon mode | 📋 Planned |

> Note: OCR, background daemon, GUI, automatic recording, cloud upload, and telemetry are intentionally excluded from MVP. These are future roadmap candidates to evaluate after MVP validation.

## License

MIT © JunchenMeteor
