---
name: new-agent
description: >-
  Open an interactive inline form directly inside the Antigravity chat canvas to
  create a new permanent custom agent (.agents/agents/ or ~/.gemini/config/agents/)
  with validated tool allowlists and optional @rules:agent- mention bridge. Use when
  the user wants to create, build, or draft a custom agent in chat. Not for
  capturing an existing subagent from the conversation (use save-agent) or opening
  the full side-panel manager (use agent-dock).
---

# Create a New Permanent Agent in Chat (`/new-agent`)

When this skill is invoked:

1. If the user already described what kind of agent they want (for example, role,
   responsibilities, target scope, preferred model, or tools), draft concise,
   production-ready values for:
   - `prefillName` (lowercase `kebab-case`, e.g. `sql-perf-auditor`)
   - `prefillDescription` (1-2 clear sentences describing when to delegate to this agent)
   - `prefillScope` (`"project"` or `"global"`, default `"project"`)
   - `prefillModel` (`"inherit"`, `"flash"`, or `"pro"`)
   - `prefillTools` (only valid Antigravity tool names such as `read_file`, `edit_file`, `write_file`, `run_command`, `search_web`, `send_message`, `call_mcp_tool`)
   - `prefillSystemPrompt` (clear, actionable Markdown system prompt)
2. Call the MCP tool `open_agent_creator` on `agent-dock_agent-dock-server` (passing
   the drafted prefill arguments if available, or `{}` for a blank form).
3. Because `open_agent_creator` is an **inline MCP App**, Antigravity will render
   the interactive Agent Builder card directly inside this conversation. Keep your
   text reply brief: tell the user they can review or adjust the fields inside the
   card above and click **Save Agent** to persist it and optionally enable the
   `@rules:agent-<name>` mention bridge.
