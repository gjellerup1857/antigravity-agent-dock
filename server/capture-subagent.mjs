#!/usr/bin/env node
/**
 * PostToolUse Hook for Agent Dock (`define_subagent|invoke_subagent|swarm`).
 * Captures subagent definitions and invocations immediately as they happen,
 * regardless of whether the subagent is still running, idle, done, errored, or killed later.
 * Always outputs `{}` so permission decisions are never altered.
 */

import os from "node:os";
import path from "node:path";
import { AgentDockManager, inferToolsFromDefineArgs, normalizeArgsObject } from "./core.mjs";

async function main() {
  let raw = "";
  for await (const chunk of process.stdin) raw += chunk;

  let payload = {};
  try {
    payload = raw.trim() ? JSON.parse(raw) : {};
  } catch {
    process.stdout.write("{}\n");
    return;
  }

  const tc = payload.toolCall || {};
  const toolName = String(tc.name || "").trim();
  const args = normalizeArgsObject(tc.args || {});
  const ws =
    (Array.isArray(payload.workspacePaths) && payload.workspacePaths[0]) ||
    payload.cwd ||
    "";
  const conversationId = String(payload.conversationId || "");
  const stepIdx = typeof payload.stepIdx === "number" ? payload.stepIdx : null;
  const errStr = String(payload.error || "");

  const dataDir =
    process.env.PLUGIN_DATA ||
    path.join(os.homedir(), ".gemini", "antigravity", "plugin_data", "agent-dock");
  const manager = new AgentDockManager({ dataDir });

  try {
    if (toolName === "define_subagent") {
      const typeName = String(args.Name || args.name || "").trim();
      if (typeName) {
        manager.recordSubagentEvent({
          source: "hook",
          kind: "define_subagent",
          conversationId,
          workspace: ws,
          stepIdx,
          typeName,
          role: typeName,
          description: String(args.Description || args.description || "").trim(),
          systemPrompt: String(args.SystemPrompt || args.systemPrompt || "").trim(),
          tools: inferToolsFromDefineArgs(args),
          status: errStr ? "error" : "defined",
          error: errStr,
        });
      }
    } else if (toolName === "invoke_subagent") {
      const typeName = String(args.TypeName || args.typeName || "subagent").trim();
      const role = String(args.Role || args.role || typeName).trim();
      manager.recordSubagentEvent({
        source: "hook",
        kind: "invoke_subagent",
        conversationId,
        workspace: ws,
        stepIdx,
        typeName,
        role,
        prompt: String(args.Prompt || args.prompt || "").trim(),
        model: String(args.Model || args.model || "inherit").trim() || "inherit",
        workspaceMode: String(args.Workspace || args.workspace || "inherit").trim(),
        status: errStr ? "error" : "invoked",
        error: errStr,
      });
    } else if (toolName === "swarm" && args.action === "add") {
      const wName = String(args.name || "swarm-worker").trim();
      manager.recordSubagentEvent({
        source: "hook",
        kind: "swarm_add",
        conversationId,
        workspace: ws,
        stepIdx,
        typeName: wName,
        role: wName,
        description: `Swarm worker: ${wName}`,
        prompt: String(args.brief || "").trim(),
        model: String(args.model || "inherit").trim() || "inherit",
        workspaceMode: String(args.workspace || "inherit").trim(),
        status: errStr ? "error" : "invoked",
        error: errStr,
      });
    }
  } catch {
    // Best-effort capture; never fail the hook
  }

  process.stdout.write("{}\n");
}

main().catch(() => {
  process.stdout.write("{}\n");
});
