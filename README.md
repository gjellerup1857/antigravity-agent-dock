# Agent Dock

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Node.js >= 18](https://img.shields.io/badge/Node.js-%3E%3D18-339933.svg)](https://nodejs.org/)
[![Platform: macOS | Windows | Linux](https://img.shields.io/badge/Platform-macOS%20%7C%20Windows%20%7C%20Linux-6e56cf.svg)](#安裝方式-installation)

> **跨平台、零執行期依賴的 Antigravity 原生 MCP App 外掛** — 讓你在對話視窗內直接建立永久自訂 Agent（`/new-agent`）、隨時捕獲並一鍵收錄任何狀態下的子代理（`/save-agent` ＋ 子代理雷達），並透過零常駐 Token 的 `@rules:agent-` 橋接規則在原生 `@` 選單即時呼叫或從側邊欄一鍵貼入 Context Pill 派工。
>
> **A cross-platform, zero-runtime-dependency native MCP App plugin for Google Antigravity** to create permanent custom agents inline in chat (`/new-agent`), capture any live or recent subagent in any state (`/save-agent` & Subagent Radar), and invoke them instantly via zero-token `@rules:agent-` mention bridges or one-click Context Pills.

---

## 為什麼需要 Agent Dock？Why Agent Dock?

Google Antigravity 支援透過 `.agents/agents/` 與 `~/.gemini/config/agents/` 定義永久自訂 Agent，但原生 App 介面目前尚未提供對話內建立表單、子代理收錄工具，也不在原生 `@` 選單列出自訂子代理。**Agent Dock** 用 100% 官方合法機制一次補齊這三塊拼圖：

![Agent Dock Workflow — Create Inline, Capture Any Subagent, Mention via @rules:agent-](./assets/screenshots/01-hero-workflow.png)

---

## 介面預覽 Screenshots

| 對話內聯建立表單（`/new-agent` · 工具白名單防呆） | 永久 Agents 管理面板（`@rules:agent-` 橋接 · 一鍵貼 Pill） |
| :---: | :---: |
| ![Inline Agent Creator](./assets/screenshots/02-inline-creator.png) | ![Permanent Agents Manager](./assets/screenshots/03-permanent-agents.png) |

### 子代理雷達（Subagent Radar — 雙擊／右鍵隨時收錄任何狀態子代理）

![Subagent Radar Live & Recent Capture](./assets/screenshots/04-subagent-radar.png)

---

## 核心功能 Highlights

- **對話視窗內聯建立永久 Agent（`/new-agent`）**：
  - 透過 Inline MCP App 直接在對話流內渲染互動式建表卡片，支援快速範本、專案級（`.agents/agents/<name>/agent.md`）與全域級（`~/.gemini/config/agents/<name>/agent.md`）、Model Tier（`inherit | flash | pro`）、命令執行策略（`sandbox | auto | eager | off`）與 System Prompt 編輯。
  - 內建 Antigravity 標準工具白名單 Chips 與未知工具名警告，主動防範拼錯工具名導致子代理掛起的已知問題。
  - YAML 序列化保留進階未知欄位（例如手寫的 `mcpServers`），絕不靜默遺失設定。
- **子代理雷達 — 隨時收錄任何狀態的子代理（`/save-agent` ＋ 側邊欄雷達）**：
  - 結合即時 **`PostToolUse` Hook**（監聽 `define_subagent | invoke_subagent | swarm`，永遠回傳 `{}` 不干預權限）與本機 **`transcript.jsonl` / `transcript_full.jsonl`** 雙源融合掃描。
  - 無論子代理正在執行（`running`）、閒置（`idle`）、已完成（`done`）、報錯（`error`）或被中止（`killed`），皆可**雙擊或右鍵卡片**一鍵提煉收錄為專案或全域永久 Agent。
- **雙軌快速提及與即時派工**：
  - **原生 `@` 選單綠框橋接（`@rules:agent-`）**：建立或收錄永久 Agent 時自動同步產生零常駐 Token 的 `trigger: manual` 規則檔（`agent-<name>.md`），利用 Antigravity 原生 `@[Agent Definition](...)` 動態引入最新 System Prompt，免開新對話即可立即委派、且支援單次多貼並行啟動！
  - **側邊欄一鍵貼 Context Pill 與派工（`/agent-dock`）**：點擊 `📎 Attach Pill`（`updateModelContext`）把 Agent 直接貼到輸入框上方，或點擊 `▶ Dispatch`（`sendMessage`）直接派工。
- **極致低 Token 與 100% 本機運行**：
  - 全外掛僅暴露 3 支輕量 model-visible 工具（`open_agent_dock`、`open_agent_creator`、`open_subagent_capture`），所有讀寫／掃描／切換均採 `visibility: ["app"]`（0 模型 Token 負擔）。
  - 預打包為零執行期依賴單檔 Node.js ESM，100% 本機運行、跨 macOS / Windows / Linux。

---

## 系統需求 Requirements

- **Google Antigravity**（支援 MCP Apps 與外掛系統之桌面版或 CLI）
- **Node.js ≥ 18.0.0**（macOS / Windows / Linux 皆支援）

---

## 安裝方式 Installation

### 方式一：透過 Antigravity CLI 直接從 GitHub 安裝（推薦）

```bash
agy plugin install https://github.com/gjellerup1857/agent-dock
```

### 方式二：下載本倉庫執行跨平台一鍵安裝腳本（免 npm）

**macOS / Linux：**
```bash
chmod +x ./install.sh
./install.sh
```

**Windows (PowerShell)：**
```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
.\install.ps1
```

### 方式三：從原始碼自行建置與測試（開發者）

```bash
git clone https://github.com/gjellerup1857/agent-dock.git
cd agent-dock
npm install
npm run build
npm test
agy plugin validate .
```

安裝完成後，在對話視窗輸入 **`/new-agent`**、**`/save-agent`** 或 **`/agent-dock`**，或從左側欄 **Plugins → Agent Dock** 開啟完整面板。

---

## Dock 系列外掛生態 Dock Plugin Family

| Plugin | Focus | Install Command |
| :--- | :--- | :--- |
| **[Skill Dock](https://github.com/gjellerup1857/skill-dock)** | Per-project Skills, Rules, Agents & MCP library manager + Skill Mixer | `agy plugin install https://github.com/gjellerup1857/skill-dock` |
| **[Agent Dock](https://github.com/gjellerup1857/agent-dock)** | Inline `/new-agent` builder, live Subagent Radar (`/save-agent`), and `@rules:agent-` mention bridge | `agy plugin install https://github.com/gjellerup1857/agent-dock` |
| **[MCP Dock](https://github.com/gjellerup1857/mcp-dock)** | Inline `/new-mcp` builder & JSON importer, live Stdio/HTTP connection probe, and 3-scope MCP manager | `agy plugin install https://github.com/gjellerup1857/mcp-dock` |

---

## 作者與授權 Author & License

- **Author**: [gjellerup1857](https://github.com/gjellerup1857)
- **Email**: [gjellerup1857@gmail.com](mailto:gjellerup1857@gmail.com)
- **LinkedIn**: [linkedin.com/in/gjellerup1857](https://www.linkedin.com/in/gjellerup1857)
- **License**: Released under the [MIT License](./LICENSE).
