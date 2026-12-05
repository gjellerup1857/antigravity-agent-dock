#!/usr/bin/env node
/**
 * Agent Dock MCP App Server (stdio)
 *
 * Surfaces:
 *  1. ui://agent-dock/panel.html  -> Side Panel (`aux_pane`) + Left Sidebar (`global`) via `open_agent_dock`
 *  2. ui://agent-dock/inline.html -> Inline Chat Cards (no entrypoints!) via `open_agent_creator` & `open_subagent_capture`
 *
 * Token-efficient design:
 *  - Only 3 lightweight model-visible tools (`open_agent_dock`, `open_agent_creator`, `open_subagent_capture`)
 *  - All high-frequency CRUD, radar refresh, bridge toggle & promotion tools are strictly `visibility: ["app"]`
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  RESOURCE_MIME_TYPE,
  registerAppResource,
  registerAppTool,
} from "@modelcontextprotocol/ext-apps/server";
import {
  AGENT_TEMPLATES,
  AgentDockManager,
  KNOWN_AGENT_TOOLS,
  TOOL_PRESETS,
  VALID_EXEC_POLICIES,
  VALID_MODELS,
} from "./core.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = path.resolve(__dirname, "..");
const PANEL_URI = "ui://agent-dock/panel.html";
const INLINE_URI = "ui://agent-dock/inline.html";

function parseCliArgs(argv) {
  let dataDir = process.env.PLUGIN_DATA || "";
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--data-dir=")) dataDir = a.slice("--data-dir=".length);
    else if (a === "--data-dir" && argv[i + 1]) dataDir = argv[++i];
  }
  return { dataDir };
}

function loadBundledHtml(filename, envVar) {
  const candidates = [
    process.env[envVar],
    path.join(__dirname, filename),
    path.join(PLUGIN_ROOT, "dist", filename),
  ].filter(Boolean);
  for (const p of candidates) {
    if (fs.existsSync(p)) return fs.readFileSync(p, "utf8");
  }
  throw new Error(`Agent Dock UI bundle "${filename}" not found. Run 'npm run build'.`);
}

function okResult(text, structuredContent) {
  return {
    content: [{ type: "text", text }],
    structuredContent,
  };
}

function errResult(err) {
  const msg = err instanceof Error ? err.message : String(err);
  const code = err && typeof err === "object" && err.code ? String(err.code) : undefined;
  return {
    isError: true,
    content: [{ type: "text", text: `Error: ${msg}` }],
    structuredContent: { ok: false, error: msg, ...(code ? { code } : {}) },
  };
}

async function main() {
  const { dataDir } = parseCliArgs(process.argv.slice(2));
  const manager = new AgentDockManager({ dataDir });

  const server = new McpServer(
    { name: "agent-dock", version: "1.0.2" },
    { capabilities: { resources: {}, tools: {} } }
  );

  async function detectWorkspace(explicitWorkspace = "") {
    let mcpRoots = [];
    try {
      const caps = server.server.getClientCapabilities();
      if (caps?.roots) {
        const res = await server.server.listRoots();
        if (Array.isArray(res?.roots)) mcpRoots = res.roots;
      }
    } catch {}
    return manager.resolveWorkspace(explicitWorkspace, mcpRoots);
  }

  function buildBootstrapPayload(workspace, extra = {}) {
    const agentsData = manager.listAgents(workspace);
    const radarData = manager.listCapturedSubagents({ workspace, limit: 40 });
    const recentWorkspaces = manager.discoverRecentWorkspaces(workspace);
    return {
      ok: true,
      workspace,
      recentWorkspaces,
      agentsData,
      radarData,
      meta: {
        knownTools: KNOWN_AGENT_TOOLS,
        toolPresets: TOOL_PRESETS,
        templates: AGENT_TEMPLATES,
        validModels: VALID_MODELS,
        validExecPolicies: VALID_EXEC_POLICIES,
        globalAgentsDir: manager.getGlobalAgentsDir(),
        globalRulesDir: manager.getGlobalRulesDir(),
      },
      ...extra,
    };
  }

  // ── UI Resources ─────────────────────────────────────────────

  registerAppResource(
    server,
    "Agent Dock Panel UI",
    PANEL_URI,
    {
      description: "Side panel and full-page UI for managing permanent agents and capturing subagents.",
      mimeType: RESOURCE_MIME_TYPE,
    },
    async () => ({
      contents: [
        {
          uri: PANEL_URI,
          mimeType: RESOURCE_MIME_TYPE,
          text: loadBundledHtml("panel.html", "AGENT_DOCK_PANEL_HTML"),
          _meta: { ui: { prefersBorder: false } },
        },
      ],
    })
  );

  registerAppResource(
    server,
    "Agent Dock Inline UI",
    INLINE_URI,
    {
      description: "Inline chat card UI for creating permanent agents or capturing subagents directly inside conversation.",
      mimeType: RESOURCE_MIME_TYPE,
    },
    async () => ({
      contents: [
        {
          uri: INLINE_URI,
          mimeType: RESOURCE_MIME_TYPE,
          text: loadBundledHtml("inline.html", "AGENT_DOCK_INLINE_HTML"),
          _meta: { ui: { prefersBorder: true } },
        },
      ],
    })
  );

  // ── Model-Visible Tools (3 lightweight entrypoints) ──────────

  registerAppTool(
    server,
    "open_agent_dock",
    {
      title: "Agent Dock",
      description:
        "Open the Agent Dock side panel to manage project & global permanent custom agents, capture any live or recent subagent, toggle @rules:agent- mention bridges, and attach agents to chat.",
      inputSchema: {
        workspace: z.string().optional().describe("Optional absolute workspace path."),
        tab: z.enum(["agents", "radar"]).optional().describe("Initial tab to focus ('agents' or 'radar')."),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      _meta: {
        ui: { resourceUri: PANEL_URI },
        "com.google.antigravity/ui": {
          entrypoints: [
            { type: "aux_pane", title: "Agent Dock" },
            { type: "global", title: "Agent Dock" },
          ],
        },
      },
    },
    async (args = {}) => {
      try {
        const ws = await detectWorkspace(args.workspace || "");
        const payload = buildBootstrapPayload(ws, { initialTab: args.tab || "agents" });
        const c = payload.agentsData.counts;
        return okResult(
          `Agent Dock opened (workspace: ${ws || "global only"}, permanent agents: ${c.total}, captured subagents: ${payload.radarData.total}).`,
          payload
        );
      } catch (err) {
        return errResult(err);
      }
    }
  );

  // Inline chat card: Create / Draft Agent directly in conversation stream
  registerAppTool(
    server,
    "open_agent_creator",
    {
      title: "Create Permanent Agent (Inline)",
      description:
        "Render an interactive Agent Builder card inline inside the chat conversation so the user can create a permanent custom agent and optionally generate a zero-token @rules:agent- mention bridge.",
      inputSchema: {
        workspace: z.string().optional().describe("Optional absolute workspace path."),
        prefillName: z.string().optional().describe("Suggested lowercase kebab-case agent name."),
        prefillDescription: z.string().optional().describe("Suggested concise agent description."),
        prefillSystemPrompt: z.string().optional().describe("Suggested Markdown system prompt."),
        prefillScope: z.enum(["project", "global"]).optional().describe("Target scope ('project' or 'global')."),
        prefillModel: z.enum(["inherit", "flash", "pro"]).optional().describe("Suggested model tier."),
        prefillTools: z.array(z.string()).optional().describe("Suggested tool allowlist."),
        prefillCommandExecutionPolicy: z.enum(["sandbox", "auto", "eager", "off"]).optional(),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      _meta: {
        ui: { resourceUri: INLINE_URI },
      },
    },
    async (args = {}) => {
      try {
        const ws = await detectWorkspace(args.workspace || "");
        const payload = buildBootstrapPayload(ws, {
          mode: "create",
          prefill: {
            name: args.prefillName || "",
            description: args.prefillDescription || "",
            systemPrompt: args.prefillSystemPrompt || "",
            scope: args.prefillScope || (ws ? "project" : "global"),
            model: args.prefillModel || "inherit",
            tools: Array.isArray(args.prefillTools) ? args.prefillTools : [],
            commandExecutionPolicy: args.prefillCommandExecutionPolicy || "sandbox",
          },
        });
        return okResult(
          `Inline Agent Creator card is ready in chat (workspace: ${ws || "global"}). The user can review or adjust the fields and save directly from the card.`,
          payload
        );
      } catch (err) {
        return errResult(err);
      }
    }
  );

  // Inline chat card: Capture & Promote any Live or Recent Subagent
  registerAppTool(
    server,
    "open_subagent_capture",
    {
      title: "Capture Subagent as Permanent Agent (Inline)",
      description:
        "Render an interactive Subagent Capture card inline in chat listing subagents captured via hooks and conversation transcripts (in any state) so the user can promote any of them to a permanent agent in one click.",
      inputSchema: {
        workspace: z.string().optional().describe("Optional absolute workspace path."),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      _meta: {
        ui: { resourceUri: INLINE_URI },
      },
    },
    async (args = {}) => {
      try {
        const ws = await detectWorkspace(args.workspace || "");
        const payload = buildBootstrapPayload(ws, { mode: "capture" });
        return okResult(
          `Inline Subagent Capture card is ready in chat (${payload.radarData.total} captured subagent record(s) found).`,
          payload
        );
      } catch (err) {
        return errResult(err);
      }
    }
  );

  // ── App-Only Tools (`visibility: ["app"]`, 0 model token cost) ──

  const APP_ONLY = { ui: { visibility: ["app"] } };

  registerAppTool(
    server,
    "ad_get_state",
    {
      title: "Get Agent Dock State",
      description: "Refresh workspace agents, captured subagent radar, and recent workspaces.",
      inputSchema: {
        workspace: z.string().optional(),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      _meta: APP_ONLY,
    },
    async (args = {}) => {
      try {
        const ws = await detectWorkspace(args.workspace || "");
        return okResult("State refreshed.", buildBootstrapPayload(ws));
      } catch (err) {
        return errResult(err);
      }
    }
  );

  registerAppTool(
    server,
    "ad_save_agent",
    {
      title: "Save Permanent Agent",
      description: "Create or update a permanent custom agent markdown file and optionally sync its @rules:agent- bridge.",
      inputSchema: {
        name: z.string(),
        previousName: z.string().optional(),
        sourceScope: z.enum(["project", "global", "plugin"]).optional(),
        sourceName: z.string().optional(),
        sourcePluginName: z.string().optional(),
        overwrite: z.boolean().optional(),
        scope: z.enum(["project", "global"]),
        workspace: z.string().optional(),
        description: z.string(),
        systemPrompt: z.string(),
        model: z.enum(["inherit", "flash", "pro"]).optional(),
        commandExecutionPolicy: z.enum(["sandbox", "auto", "eager", "off"]).optional(),
        mainAgent: z.boolean().optional(),
        subagent: z.boolean().optional(),
        tools: z.array(z.string()).optional(),
        skills: z.array(z.string()).optional(),
        plugins: z.array(z.string()).optional(),
        enableMentionBridge: z.boolean().optional(),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      _meta: APP_ONLY,
    },
    async (args) => {
      try {
        const ws = await detectWorkspace(args.workspace || "");
        const saved = manager.saveAgent({ ...args, workspace: ws });
        const state = buildBootstrapPayload(ws);
        return okResult(`Saved agent "${saved.name}" (${saved.scope}).`, {
          ...saved,
          state,
        });
      } catch (err) {
        return errResult(err);
      }
    }
  );

  registerAppTool(
    server,
    "ad_delete_agent",
    {
      title: "Delete Permanent Agent",
      description: "Delete a permanent project or global agent and clean up its managed @rules:agent- bridge.",
      inputSchema: {
        name: z.string(),
        scope: z.enum(["project", "global"]),
        workspace: z.string().optional(),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
      _meta: APP_ONLY,
    },
    async (args) => {
      try {
        const ws = await detectWorkspace(args.workspace || "");
        const res = manager.deleteAgent({ ...args, workspace: ws });
        const state = buildBootstrapPayload(ws);
        return okResult(`Deleted agent "${args.name}".`, { ...res, state });
      } catch (err) {
        return errResult(err);
      }
    }
  );

  registerAppTool(
    server,
    "ad_toggle_bridge",
    {
      title: "Toggle @rules:agent- Bridge",
      description: "Enable or disable the zero-token trigger:manual rule bridge for an agent.",
      inputSchema: {
        name: z.string(),
        scope: z.enum(["project", "global"]),
        workspace: z.string().optional(),
        enabled: z.boolean(),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      _meta: APP_ONLY,
    },
    async (args) => {
      try {
        const ws = await detectWorkspace(args.workspace || "");
        const res = manager.toggleMentionBridge({ ...args, workspace: ws });
        const state = buildBootstrapPayload(ws);
        return okResult(
          `Mention bridge for "${args.name}" is now ${args.enabled ? "enabled" : "disabled"}.`,
          { ...res, state }
        );
      } catch (err) {
        return errResult(err);
      }
    }
  );

  registerAppTool(
    server,
    "ad_copy_agent_scope",
    {
      title: "Copy or Move Agent Scope",
      description: "Copy or move an agent between project, global, or plugin (copy-only) scopes.",
      inputSchema: {
        name: z.string(),
        fromScope: z.enum(["project", "global", "plugin"]),
        toScope: z.enum(["project", "global"]),
        workspace: z.string().optional(),
        pluginName: z.string().optional(),
        move: z.boolean().optional(),
        overwrite: z.boolean().optional(),
        enableMentionBridge: z.boolean().optional(),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
      },
      _meta: APP_ONLY,
    },
    async (args) => {
      try {
        const ws = await detectWorkspace(args.workspace || "");
        const res = manager.copyAgentScope({ ...args, workspace: ws });
        const state = buildBootstrapPayload(ws);
        return okResult(`Copied agent "${args.name}" to ${args.toScope}.`, { ...res, state });
      } catch (err) {
        return errResult(err);
      }
    }
  );

  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  process.stderr.write(`[agent-dock] fatal: ${err instanceof Error ? err.stack : String(err)}\n`);
  process.exit(1);
});
