#!/usr/bin/env node
/**
 * SessionStart & PreInvocation Hook for Agent Dock.
 * Records the active workspace, conversationId, and transcriptPath to PLUGIN_DATA
 * so the Agent Dock panel and inline cards always auto-target the right project & session.
 * Always exits 0 and outputs `{}` to never disrupt the agent loop.
 */

import fs from "node:fs";
import path from "node:path";
import os from "node:os";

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

  const ws =
    (Array.isArray(payload.workspacePaths) && payload.workspacePaths[0]) ||
    payload.cwd ||
    "";

  const dataDir =
    process.env.PLUGIN_DATA ||
    path.join(os.homedir(), ".gemini", "antigravity", "plugin_data", "agent-dock");

  try {
    fs.mkdirSync(dataDir, { recursive: true });
    const outPath = path.join(dataDir, "active-session.json");
    const tmpPath = `${outPath}.tmp-${process.pid}`;
    const record = {
      workspace: ws && fs.existsSync(ws) ? path.resolve(ws) : "",
      conversationId: String(payload.conversationId || ""),
      transcriptPath: String(payload.transcriptPath || ""),
      hookEvent: String(payload.hookEventName || "PreInvocation"),
      updatedAt: new Date().toISOString(),
    };
    fs.writeFileSync(tmpPath, JSON.stringify(record, null, 2) + "\n", "utf8");
    fs.renameSync(tmpPath, outPath);
  } catch {
    // Best-effort only; never interrupt Antigravity execution
  }

  process.stdout.write("{}\n");
}

main().catch(() => {
  process.stdout.write("{}\n");
});
