# Agent Dock

[![M8ven Verified](https://m8ven.ai/badge/mcp/gjellerup1857/antigravity-agent-dock)](https://m8ven.ai/mcp/gjellerup1857/antigravity-agent-dock?s=readme)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Node.js >= 18](https://img.shields.io/badge/Node.js-%3E%3D18-339933.svg)](https://nodejs.org/)
[![Platform: macOS | Windows | Linux](https://img.shields.io/badge/Platform-macOS%20%7C%20Windows%20%7C%20Linux-6e56cf.svg)](#安裝方式-installation)

> **Turn any one-off Antigravity subagent or workflow into a reusable permanent Agent in 10 seconds — and dispatch multiple specialists in parallel via `@rules:agent-` with 0 idle token overhead.**
>
> **10 秒把任何一次性的 Antigravity 子代理轉成可複用永久 Agent，並透過零常駐 Token 的 `@rules:agent-` 橋接規則在原生 `@` 選單即時並行派工**——省去手寫 YAML 踩坑與拼錯工具名導致子代理掛起的反覆試錯。

---

## 解決什麼問題與產品價值 What Problem It Solves & Value Delivered

- **解決什麼問題（Problem Solved）**：解決手寫 `.agents/agents/<name>/agent.md` YAML 繁瑣且工具白名單拼錯會導致子代理無聲掛起、對話中動態打造的優質子代理用完即逝、以及原生 `@` 選單無法直接點名與並行委派自訂代理的痛點。
- **產生什麼價值（Value Delivered）**：透過 `/new-agent` 工具白名單防呆表單與 `/save-agent` 雙源 Subagent Radar（融合 `PostToolUse` 帳本與本機 Transcript），10 秒將任何狀態的臨時子代理晉升為永久專家；獨創零常駐 Token 的 `@rules:agent-` 橋接規則實現原生 `@` 選單多代理並行派工，並支援無損保留進階 YAML 與 `0600`/`0700` 本地安全強化（11/11 測試通過）。

---

## Before vs. After Agent Dock

| Workflow | Before (Manual Antigravity Setup) | After (With Agent Dock) |
| :--- | :--- | :--- |
| **Creating Custom Agents** | Hand-editing `.agents/agents/<name>/agent.md` YAML frontmatter; a single typo in `tools:` can cause subagents to hang silently. | Type `/new-agent` in chat for a guided inline form with templates, validated built-in tool chips, and unknown-tool warnings. |
| **Saving Good Subagents** | Great ad-hoc subagents built during a task disappear once the conversation ends. | Run `/save-agent` or double-click any card in **Subagent Radar** (`PostToolUse` + transcript fusion) to promote it in any state (`running` / `idle` / `done` / `error`). |
| **Invoking Custom Agents** | Native `@` menu does not list custom subagents; you have to re-describe roles manually in every chat. | Auto-generates zero-token `trigger: manual` bridges (`@rules:agent-<name>`) that appear right in the native `@` menu and support parallel multi-agent dispatch. |
| **Reusing Across Projects** | Manually copying markdown files between `.agents/agents/` and `~/.gemini/config/agents/`. | One-click copy between Project and Global scopes, plus instant `Attach Pill` and `Dispatch` from the side panel. |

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

## 相容性與系統需求 Compatibility & Requirements

| Host / Platform | Support | Available Capabilities |
| :--- | :---: | :--- |
| **Antigravity Desktop App (2.0+)** | ✅ Full | Inline Chat Cards (`/new-agent`, `/save-agent`), Side Panel (`aux_pane`), Left Sidebar (`global`), `@rules:agent-` bridges & `PostToolUse` Subagent Radar |
| **Antigravity IDE** | ✅ Full | Inline Chat Cards, Side Panel (`aux_pane`), `@rules:agent-` mention bridges & live subagent capture hooks |
| **Antigravity CLI (`agy`)** | ✅ Supported | `agy plugin install/enable/validate`, permanent `.agents/agents/` & `@rules:agent-` files, `PostToolUse` capture hook (interactive UI cards require Desktop/IDE) |
| **Operating Systems** | ✅ Cross-Platform | **macOS**, **Windows**, and **Linux** (requires **Node.js ≥ 18.0.0**, zero external runtime dependencies) |

---

## 安裝方式 Installation

### 方式一：透過 Antigravity CLI 直接從 GitHub 安裝（推薦）

```bash
agy plugin install https://github.com/gjellerup1857/antigravity-agent-dock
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
git clone https://github.com/gjellerup1857/antigravity-agent-dock.git
cd antigravity-agent-dock
npm install
npm run build
npm test
agy plugin validate .
```

安裝完成後，在對話視窗輸入 **`/new-agent`**、**`/save-agent`** 或 **`/agent-dock`**，或從左側欄 **Plugins → Agent Dock** 開啟完整面板。

---

## Antigravity 外掛生態系 Antigravity Plugin Ecosystem

| Plugin | Focus | Install Command |
| :--- | :--- | :--- |
| **[Ora](https://github.com/gjellerup1857/antigravity-ora)** | Dual k-hop code/feature graphs, CaptureOnce secret firewall, bilingual BM25 traces & evidence-gated DAG autopilot | `agy plugin install https://github.com/gjellerup1857/antigravity-ora` |
| **[Context Dock](https://github.com/gjellerup1857/antigravity-context-dock)** | 5-dimension context health monitor, color-coded Turn Minimap, 0-token chat health bars & 1-click Smart Handoff | `agy plugin install https://github.com/gjellerup1857/antigravity-context-dock` |
| **[Skill Dock](https://github.com/gjellerup1857/antigravity-skill-dock)** | Per-project Skills, Rules, Agents & MCP library manager + Skill Mixer dedup & 2-way diff sync | `agy plugin install https://github.com/gjellerup1857/antigravity-skill-dock` |
| **[Agent Dock](https://github.com/gjellerup1857/antigravity-agent-dock)** | Inline `/new-agent` builder, live Subagent Radar (`/save-agent`), and `@rules:agent-` mention bridge | `agy plugin install https://github.com/gjellerup1857/antigravity-agent-dock` |
| **[MCP Dock](https://github.com/gjellerup1857/antigravity-mcp-dock)** | Inline `/new-mcp` builder & JSON importer, live SSRF-safe Stdio/HTTP probe, and 3-scope MCP manager | `agy plugin install https://github.com/gjellerup1857/antigravity-mcp-dock` |

---

## 作者與授權 Author & License

- **Author**: [gjellerup1857](https://github.com/gjellerup1857)
- **Email**: [gjellerup1857@gmail.com](mailto:gjellerup1857@gmail.com)
- **LinkedIn**: [linkedin.com/in/gjellerup1857](https://www.linkedin.com/in/gjellerup1857)
- **License**: Released under the [MIT License](./LICENSE).
