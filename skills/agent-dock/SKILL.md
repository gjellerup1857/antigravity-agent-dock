---
name: agent-dock
description: >-
  Open the full Agent Dock management panel in the side pane to browse, edit,
  delete, copy between project and global scope, toggle @rules:agent- mention
  bridges, monitor the live/recent subagent radar, and attach or dispatch permanent
  agents into the chat box. Use when the user wants to open Agent Dock or manage
  existing custom agents. Not for quick single-agent creation inline (use new-agent).
---

# Open Agent Dock Panel (`/agent-dock`)

When this skill is invoked:

1. Call the MCP tool `open_agent_dock` on `agent-dock_agent-dock-server` (pass
   `workspace` if known, or `{}` to auto-detect).
2. Antigravity will open the full **Agent Dock** panel in the side pane where the
   user can manage permanent project/global/plugin agents, promote any captured
   subagent from the Subagent Radar, toggle `@rules:agent-` mention bridges, or
   attach an agent directly to the next chat message as a context pill.
3. Reply briefly confirming the panel is open.
