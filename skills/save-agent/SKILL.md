---
name: save-agent
description: >-
  Open an interactive inline capture card in chat listing live and recent subagents
  from the current or recent conversations so the user can save any subagent as a
  permanent reusable agent in one click. Use when the user asks to save, capture,
  promote, or archive a subagent into a permanent agent. Not for creating a brand-new
  agent from scratch (use new-agent).
---

# Capture & Save a Subagent as a Permanent Agent (`/save-agent`)

When this skill is invoked:

1. Call the MCP tool `open_subagent_capture` on `agent-dock_agent-dock-server`
   (pass `workspace` if known, or `{}` to auto-detect the active workspace and
   conversation).
2. Antigravity will render the interactive **Subagent Capture** inline card inside
   the conversation stream, listing subagents captured via hooks and local
   conversation transcripts (in any state: running, idle, done, error, or killed).
3. Keep your reply concise: guide the user to pick any subagent in the card,
   optionally adjust its name/scope/prompt, and click **Save as Permanent Agent**
   (which also optionally creates the zero-overhead `@rules:agent-<name>` mention
   bridge).
