# Lensport

<p align="center">
  <strong>AI 编程助手的本地屏幕上下文 MCP Server</strong>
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

Lensport 让支持 MCP 的 AI 编程助手（Claude Code、Cursor、Gemini CLI 等）能够**看见你的屏幕**。它在本地运行一个基于 stdio 的 MCP server——不上云、不采集数据、不后台录制。

## 目录

- [维护者](#维护者)
- [背景](#背景)
- [核心能力](#核心能力)
- [系统架构](#系统架构)
- [项目结构](#项目结构)
- [安装](#安装)
- [运行](#运行)
- [MCP 工具](#mcp-工具)
- [CLI 参考](#cli-参考)
- [MCP 客户端配置](#mcp-客户端配置)
- [隐私模型](#隐私模型)
- [故障排除](#故障排除)
- [对比](#对比)
- [开发](#开发)
- [平台支持](#平台支持)
- [验证](#验证)
- [Roadmap](#roadmap)

## 维护者

Lensport 由 **Meteor** 发起并维护。

项目的核心想法很简单：AI 编程助手在帮你调试 UI 或检查页面渲染时，应该能直接看到你的屏幕，而不是靠你截图粘贴。Lensport 通过 MCP 标准协议让这件事变得自然且隐私安全。

## 背景

目前 AI 编程助手在理解 UI 上下文时有几个痛点：

- **手动截图粘贴**：每次都要 `Cmd+Shift+4` 截图再拖入对话框，打断了工作流。
- **AgentShot 等工具**：提供了自动截图能力，但使用私有协议，只适配特定平台。
- **隐私担忧**：很多截图工具会上传云端，用户无法控制数据存储。

Lensport 从相反的方向出发：**MCP 开放标准 + 完全本地 + 显式触发**。

```mermaid
sequenceDiagram
    participant Agent as AI 编程助手
    participant MCP as Lensport MCP Server
    participant OS as 操作系统截图

    Agent->>MCP: 调用 capture_screen
    MCP->>OS: screencapture -x (macOS)<br/>或 PowerShell .NET (Windows)
    OS->>MCP: PNG 图片文件
    MCP->>MCP: 存储到 ~/.lensport/shots<br/>写入 JSONL 元数据
    MCP->>Agent: 返回元数据 + PNG 图片内容（base64）
    Agent->>Agent: 分析屏幕内容，继续工作
```

## 核心能力

- MCP 标准协议——任何支持 MCP 的 AI 助手都能接入
- 本地截图——macOS 用 `screencapture`，Windows 用 PowerShell .NET
- JSONL 本地存储——元数据写入 `~/.lensport/shots.jsonl`
- 保留策略——可配置保留最新 N 条，按时间删除需显式传 `--older-than`
- CLI 命令行工具——支持 `capture`、`latest`、`list`、`clean`、`doctor`、`server`
- 5 个 MCP 工具——`capture_screen` / `get_latest_screenshot` / `list_recent_screenshots` / `delete_screenshot` / `get_config`
- JSON 输出——所有 CLI 命令支持 `--json` 机器可读输出
- 环境变量覆盖——`LENSPORT_HOME` / `LENSPORT_DIR` 自定义存储路径
- Linux 明确报错——v0.1 不支持但给出清晰错误提示，不静默失败
- macOS 权限检测——截图文件为空时自动提示检查 Screen Recording 权限

## 系统架构

```mermaid
flowchart TB
    Agent[AI 编程助手<br/>Claude Code / Cursor / Gemini CLI]
    CLI[Lensport CLI<br/>lensport capture / latest / list / clean / doctor]

    subgraph MCP[MCP Server]
        Server[StdioServerTransport]
        Tools[Tool Handlers<br/>capture_screen / get_latest / list / delete / get_config]
    end

    subgraph Core[核心模块]
        Capture[Capture Providers<br/>macOS screencapture / Windows PowerShell]
        Store[Storage<br/>JSONL metadata + PNG files]
        Retention[Retention<br/>过期清理]
    end

    subgraph FS[本地文件系统]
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

职责边界：

- `src/cli.ts`：命令入口，解析参数，调度各模块。
- `src/mcp/`：MCP server 生命周期、tool 注册和 handler 实现。
- `src/capture/`：平台截图实现，统一 `CaptureProvider` 接口。
- `src/store/`：JSONL 持久化存储和保留策略清理。
- `src/platform/`：进程执行、文件路径工具。
- `src/utils/`：统一错误类型 `ScreenMcpError`。

## 项目结构

```text
lensport/
├── .github/workflows/
│   ├── ci.yml               Node 20/22 自动检查
│   └── release.yml          npm publish --provenance
├── src/
│   ├── cli.ts                命令入口（7 个命令）
│   ├── server.ts             MCP server 入口
│   ├── config.ts             路径配置、环境变量
│   ├── capture/
│   │   ├── index.ts          Provider 选择
│   │   ├── macos.ts          macOS screencapture
│   │   ├── windows.ts        Windows PowerShell
│   │   └── unsupported.ts    Linux 错误提示
│   ├── mcp/
│   │   ├── tools.ts          5 个 MCP tool handler
│   │   ├── schemas.ts        Zod 参数校验
│   │   └── serve.ts          StdioServerTransport
│   ├── store/
│   │   ├── shot-store.ts     JSONL 增删查
│   │   └── retention.ts      过期清理
│   ├── platform/
│   │   ├── paths.ts          目录创建
│   │   └── process.ts        子进程执行
│   └── utils/
│       └── errors.ts         ScreenMcpError
├── tests/                    5 个测试文件
├── README.md
├── README.zh-CN.md
├── LICENSE
└── SECURITY.md
```

## 安装

需要 **Node.js >= 20**。

```bash
npm install -g lensport
```

验证安装：

```bash
lensport doctor
```

## 运行

### CLI 命令

```bash
# 截图
lensport capture

# 查看最近截图
lensport latest

# 列出最近 10 条
lensport list --limit 10

# 保留最新 100 条（默认）
lensport clean

# 同时删除 7 天前的截图（需显式传 --older-than）
lensport clean --older-than 7d --keep 100

# 诊断信息
lensport doctor --json

# 启动 MCP server（给 AI 助手用）
lensport server
```

所有命令支持 `--json` 用于脚本集成。

### 开发运行

```bash
git clone https://github.com/JunchenMeteor/lensport.git
cd lensport
npm ci
npm run dev -- capture    # tsx 直接运行，无需 build
```

## MCP 工具

Lensport 向 AI 助手暴露 5 个工具：

| 工具 | 参数 | 说明 |
| ---- | ---- | ---- |
| `capture_screen` | 无 | 截取当前屏幕，返回元数据 + base64 PNG 图片内容 |
| `get_latest_screenshot` | 无 | 返回最新截图元数据，无记录时返回 null |
| `list_recent_screenshots` | `limit`（1-50，默认 10） | 返回最近截图列表，最新在前 |
| `delete_screenshot` | `id`（必填） | 按 ID 删除截图记录和图片文件 |
| `get_config` | 无 | 返回存储路径、平台、保留策略、隐私说明 |

## MCP 客户端配置

### Claude Code

`~/.claude/claude_desktop_config.json` 或项目下 `.mcp.json`：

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

### Cursor

`.cursor/mcp.json`：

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

### 其他 MCP 客户端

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

## 隐私模型

- **100% 本地。** 截图存储在 `~/.lensport/shots`，绝不离开你的机器。
- **零遥测。** 不采集使用数据、崩溃报告或任何分析信息。
- **零云上传。** 没有云端组件、没有同步、没有远程存储。
- **显式触发。** 只有在你（或你授权的 AI 助手）主动调用截图命令或工具时才截屏。
- **无后台进程。** Lensport 只在执行命令或 MCP 客户端连接时运行。
- **可控保留。** 默认保留最新 100 条截图。按时间删除需显式传参：`lensport clean --older-than 7d`。

### 环境变量

| 变量 | 默认值 | 说明 |
| ---- | ------ | ---- |
| `LENSPORT_HOME` | `~/.lensport` | Lensport 所有数据的根目录 |
| `LENSPORT_DIR` | `$LENSPORT_HOME/shots` | 截图图片文件目录 |

## 故障排除

### macOS：截图文件为空或提示"Screen Recording 权限"

打开 **系统设置 → 隐私与安全性 → 屏幕录制**，确保你的终端应用（终端、iTerm2、VS Code 等）已授权。

```bash
# 手动验证 screencapture 是否可用
screencapture -x /tmp/test.png && ls -la /tmp/test.png
```

### Windows：PowerShell 执行报错

确保 PowerShell 可用且允许脚本执行。Lensport 使用 `-ExecutionPolicy Bypass` 运行截图脚本。

### Linux：不支持

v0.1 不支持 Linux，会显示清晰的错误信息：

```
Screen capture is not supported on linux in Lensport v0.1.
```

### MCP server 连接失败

检查 `lensport` 是否全局安装或在 PATH 中可用。运行 `lensport doctor` 确认安装状态。

## 对比

### vs. 手动截图粘贴

手动截图粘贴适合一次性交互，但每次都要手动操作。Lensport 让 AI 助手在需要时**主动请求**屏幕内容——适合调试 UI、验证渲染结果、检查应用状态的场景。

### vs. AgentShot

| | Lensport | AgentShot |
| - | -------- | --------- |
| 协议 | MCP（开放标准） | 私有协议 |
| 客户端支持 | 所有支持 MCP 的 AI 助手 | 特定平台集成 |
| 隐私 | 完全本地，零云端 | — |
| 平台 | macOS、Windows | macOS |

## 开发

```bash
git clone https://github.com/JunchenMeteor/lensport.git
cd lensport
npm ci
npm run check        # typecheck + lint + test + build
```

### 脚本

| 脚本 | 说明 |
| ---- | ---- |
| `npm run build` | tsup 编译 TypeScript |
| `npm run dev` | tsx 直接运行，无需 build |
| `npm test` | vitest 运行测试 |
| `npm run typecheck` | TypeScript 类型检查 |
| `npm run lint` | ESLint 检查 |
| `npm run check` | 以上全部 + build |

## 平台支持

| 平台 | 状态 |
| ---- | ---- |
| macOS | ✅ 已支持（使用 `screencapture`） |
| Windows | ✅ 已支持（使用 PowerShell + .NET） |
| Linux | ⚠️ v0.1 不支持（给出明确错误提示） |

## 验证

```bash
npm run check       # 类型检查 + lint + 测试 + build
npm test            # 仅运行测试（35 个）
node dist/cli.js doctor --json   # 验证 CLI 可用
```

## Roadmap

```mermaid
flowchart LR
    MVP[MVP<br/>macOS/Windows 截图<br/>MCP stdio / CLI / JSONL 存储]
    Linux[Linux 支持<br/>GNOME / KDE / X11 截图]
    MultiDisplay[多显示器<br/>主屏 / 全部 / 窗口截图]
    Quality[质量提升<br/>CLI 交互模式 / 截图预览 / 更多输出格式]

    MVP --> Linux --> MultiDisplay --> Quality
```

### 技术演进

| 阶段 | 内容 | 状态 |
|------|------|------|
| **MVP** | macOS/Windows 截图、MCP stdio server、JSONL 存储、CLI 命令、CI/CD | ✅ 已交付 |
| **Linux 支持** | GNOME Screenshot / KDE Spectacle / X11 xwd 截图 | 📋 待排期 |
| **多显示器** | `display: all` 多屏截图、指定显示器、窗口选择 | 📋 待排期 |
| **质量提升** | 交互式 CLI、截图预览、JPEG/WebP 输出、daemon 模式 | 📋 待排期 |

> 注意：OCR 文字识别、后台 daemon、GUI 界面、自动录屏、云上传、telemetry 等功能在 MVP 阶段刻意不实现。这些是未来 roadmap 的选项，需经过 MVP 验证后再评估。
