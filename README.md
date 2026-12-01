# Agent Dock

Cross-platform **Antigravity MCP App Plugin** for creating permanent custom agents directly inside chat, capturing any live or recent subagent into a reusable agent in one click, and invoking them via `@rules:agent-` or one-click Context Pills.

## Highlights

1. **Create Permanent Agents Inline in Chat (`/new-agent`)**
   - Renders an interactive Agent Builder card directly inside the conversation stream (not just a modal or config file).
   - Supports quick templates, project (`.agents/agents/<name>/agent.md`) and global (`~/.gemini/config/agents/<name>/agent.md`) scopes, model tier (`inherit` / `flash` / `pro`), execution policy, and validated built-in tool chips (warning on unknown tool names to guard against Antigravity's subagent hang issue).

2. **Subagent Radar — Capture Any Subagent in Any State (`/save-agent` or Side Panel)**
   - Combines a real-time `PostToolUse` hook (`define_subagent|invoke_subagent|swarm`) with local `transcript.jsonl` / `transcript_full.jsonl` scanning.
   - Captures subagents whether they are **running, idle, completed, errored, or killed**, automatically pairing `define_subagent` system prompts with `invoke_subagent` invocations.
   - **Double-click** or **right-click** any captured subagent card in the Radar tab to save it permanently into your project or global library.

3. **Dual-Track Fast Mention & Dispatch**
   - **Native `@` Menu Bridge (`@rules:agent-`)**: Optionally generates a zero-always-on-token `trigger: manual` rule (`agent-<name>.md`) using Antigravity's native `@[Agent Definition](...)` include syntax. Typing `@rules:agent-` in chat immediately lists all bridged agents inside Antigravity's native `@` completion popup — and works immediately even before restarting a conversation.
   - **One-Click Context Pill & Dispatch**: Click **Attach Pill** in the side panel or inline card to attach the agent directly above the chat input box via `updateModelContext()`, or click **Dispatch** to send a delegated task immediately.

## Install

```bash
# Option 1: Official Antigravity CLI
agy plugin install ./agent-dock

# Option 2: Cross-platform installer script (macOS / Linux)
./install.sh
```

```powershell
# Windows PowerShell
.\install.ps1
```

## Development

```bash
npm install
npm run build
npm test
agy plugin validate .
```
