import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  AgentDockManager,
  MANAGED_BRIDGE_PREFIX,
  parseAgentMarkdown,
  serializeAgentMarkdown,
  slugifyAgentName,
  unwrapTranscriptArg,
  validateAgentName,
  validateToolsList,
} from "../server/core.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = path.resolve(__dirname, "..");

function makeSandbox() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "agent-dock-test-"));
  const homeDir = path.join(root, "home");
  const workspace = path.join(root, "workspace-alpha");
  const dataDir = path.join(root, "plugin-data");
  const brainDir = path.join(homeDir, ".gemini", "antigravity", "brain");
  fs.mkdirSync(homeDir, { recursive: true });
  fs.mkdirSync(workspace, { recursive: true });
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(brainDir, { recursive: true });
  const manager = new AgentDockManager({
    homeDir,
    dataDir,
    brainDirs: [brainDir],
  });
  return { root, homeDir, workspace, dataDir, brainDir, manager };
}

test("validateAgentName & slugifyAgentName block traversal and enforce kebab-case", () => {
  assert.equal(validateAgentName("sql-perf-auditor").ok, true);
  assert.equal(validateAgentName("agent1").ok, true);
  assert.equal(validateAgentName("../escape").ok, false);
  assert.equal(validateAgentName("Bad_Name").ok, false);
  assert.equal(validateAgentName("a/b").ok, false);
  assert.equal(validateAgentName("").ok, false);

  assert.equal(slugifyAgentName("Admin Explorer 1"), "admin-explorer-1");
  assert.equal(slugifyAgentName("SQL 效能審查員", "sql-auditor"), "sql");
  assert.equal(slugifyAgentName("中文角色", "captured-agent"), "captured-agent");
});

test("YAML frontmatter round-trip preserves unknown keys like mcpServers", () => {
  const sample = `---
name: db-auditor
description: "Check SQL schemas: avoid locks #prod"
tools:
  - read_file
  - run_command
mainAgent: false
subagent: true
model: pro
commandExecutionPolicy: sandbox
mcpServers:
  - name: postgres
    command: npx
---

# System Prompt
Audit SQL migrations carefully.
`;
  const parsed = parseAgentMarkdown(sample);
  assert.equal(parsed.frontmatter.name, "db-auditor");
  assert.equal(parsed.frontmatter.description, "Check SQL schemas: avoid locks #prod");
  assert.deepEqual(parsed.frontmatter.tools, ["read_file", "run_command"]);
  assert.equal(parsed.frontmatter.mainAgent, false);
  assert.equal(parsed.frontmatter.model, "pro");
  assert.ok(parsed.extraFrontmatterLines.some((l) => l.startsWith("mcpServers:")));

  const serialized = serializeAgentMarkdown(
    { ...parsed.frontmatter, systemPrompt: parsed.body },
    parsed.extraFrontmatterLines
  );
  assert.ok(serialized.includes("mcpServers:"));
  const reparsed = parseAgentMarkdown(serialized);
  assert.equal(reparsed.frontmatter.description, "Check SQL schemas: avoid locks #prod");
  assert.deepEqual(reparsed.frontmatter.tools, ["read_file", "run_command"]);
});

test("validateToolsList warns on unknown tools to prevent Antigravity hang", () => {
  const res = validateToolsList(["read_file", "run_command", "misspelled_tool"]);
  assert.deepEqual(res.unknown, ["misspelled_tool"]);
  assert.equal(res.hasUnknown, true);
});

test("saveAgent, @rules:agent- bridge creation, conflict safety, scope copy, and clean delete", () => {
  const sb = makeSandbox();
  try {
    const saved = sb.manager.saveAgent({
      name: "sql-auditor",
      scope: "project",
      workspace: sb.workspace,
      description: "Audit PostgreSQL queries and migrations.",
      systemPrompt: "# System Prompt\nInspect SQL queries for N+1 and missing indexes.",
      model: "pro",
      commandExecutionPolicy: "sandbox",
      tools: ["read_file", "run_command", "send_message"],
      enableMentionBridge: true,
    });
    assert.equal(saved.ok, true);
    assert.equal(saved.mentionSyntax, "@rules:agent-sql-auditor");
    assert.equal(fs.existsSync(saved.filePath), true);
    assert.equal(saved.bridge.enabled, true);

    const ruleContent = fs.readFileSync(saved.bridge.path, "utf8");
    assert.ok(ruleContent.includes("trigger: manual"));
    assert.ok(ruleContent.includes(MANAGED_BRIDGE_PREFIX));
    assert.ok(ruleContent.includes("@[Agent Definition](../agents/sql-auditor/agent.md)"));

    // List discovers project agent with bridgeEnabled = true
    const listed = sb.manager.listAgents(sb.workspace);
    assert.equal(listed.counts.project, 1);
    assert.equal(listed.agents[0].bridgeEnabled, true);

    // Toggle bridge off removes managed rule
    sb.manager.toggleMentionBridge({
      name: "sql-auditor",
      scope: "project",
      workspace: sb.workspace,
      enabled: false,
    });
    assert.equal(fs.existsSync(saved.bridge.path), false);

    // Unmanaged rule conflict protection: must NOT overwrite user-authored rule
    fs.mkdirSync(path.dirname(saved.bridge.path), { recursive: true });
    fs.writeFileSync(saved.bridge.path, "---\ntrigger: manual\n---\nUser custom rule\n", "utf8");
    assert.throws(() => {
      sb.manager.toggleMentionBridge({
        name: "sql-auditor",
        scope: "project",
        workspace: sb.workspace,
        enabled: true,
      });
    }, /not managed by Agent Dock/);

    // Deleting agent does NOT delete unmanaged user rule
    sb.manager.deleteAgent({ name: "sql-auditor", scope: "project", workspace: sb.workspace });
    assert.equal(fs.existsSync(saved.filePath), false);
    assert.equal(fs.existsSync(saved.bridge.path), true);

    // Global agent + copy to project
    const gSaved = sb.manager.saveAgent({
      name: "global-helper",
      scope: "global",
      description: "Global helper agent",
      systemPrompt: "# System Prompt\nHelp globally.",
      enableMentionBridge: true,
    });
    assert.ok(gSaved.bridge.path.endsWith(path.join("rules", "agent-global-helper.md")));
    assert.equal(fs.existsSync(gSaved.bridge.path), true);

    const copied = sb.manager.copyAgentScope({
      name: "global-helper",
      fromScope: "global",
      toScope: "project",
      workspace: sb.workspace,
    });
    assert.equal(copied.scope, "project");
    assert.equal(sb.manager.listAgents(sb.workspace).counts.project, 1);
    assert.equal(sb.manager.listAgents(sb.workspace).counts.global, 1);

    // Delete global agent removes both agent & managed global bridge rule
    const gDel = sb.manager.deleteAgent({ name: "global-helper", scope: "global" });
    assert.equal(gDel.removed, true);
    assert.equal(gDel.bridgeRemoved, true);
    assert.equal(fs.existsSync(gSaved.bridge.path), false);
  } finally {
    fs.rmSync(sb.root, { recursive: true, force: true });
  }
});

test("Subagent Radar fuses Hook ledger + double-encoded transcript.jsonl + transcript_full.jsonl", () => {
  const sb = makeSandbox();
  try {
    assert.equal(unwrapTranscriptArg('"flash"'), "flash");
    assert.equal(unwrapTranscriptArg("true"), true);

    const convId = "conv-1234-test";
    const logsDir = path.join(sb.brainDir, convId, ".system_generated", "logs");
    fs.mkdirSync(logsDir, { recursive: true });

    // Truncated transcript.jsonl referencing transcript_full.jsonl for step 10
    const compactLines = [
      JSON.stringify({
        step_index: 10,
        status: "DONE",
        created_at: "2026-12-01T08:00:00Z",
        truncated_fields: ["tool_calls"],
        tool_calls: [{ name: "define_subagent", args: { Name: '"sec-bot"', SystemPrompt: '"TRUNCATED..."' } }],
      }),
      JSON.stringify({
        step_index: 11,
        status: "DONE",
        created_at: "2026-12-01T08:01:00Z",
        tool_calls: [
          {
            name: "invoke_subagent",
            args: {
              TypeName: '"sec-bot"',
              Role: '"Security Auditor"',
              Model: '"pro"',
              Prompt: '"Audit API endpoints for IDOR vulnerabilities."',
            },
          },
        ],
      }),
    ];
    const fullLines = [
      JSON.stringify({
        step_index: 10,
        status: "DONE",
        created_at: "2026-12-01T08:00:00Z",
        tool_calls: [
          {
            name: "define_subagent",
            args: {
              Name: '"sec-bot"',
              Description: '"Deep security reviewer"',
              SystemPrompt: '"# System Prompt\\nFULL UNTRUNCATED SECURITY PROMPT"',
              EnableWriteTools: "false",
              EnableMCPTools: "true",
            },
          },
        ],
      }),
    ];
    fs.writeFileSync(path.join(logsDir, "transcript.jsonl"), compactLines.join("\n") + "\n", "utf8");
    fs.writeFileSync(path.join(logsDir, "transcript_full.jsonl"), fullLines.join("\n") + "\n", "utf8");

    // Also record a live hook event from another subagent
    sb.manager.recordSubagentEvent({
      kind: "invoke_subagent",
      conversationId: "conv-live",
      workspace: sb.workspace,
      typeName: "browser",
      role: "Checkout Tester",
      model: "flash",
      prompt: "Verify checkout button and payment summary UI.",
      status: "invoked",
    });

    const radar = sb.manager.listCapturedSubagents({ workspace: sb.workspace });
    assert.equal(radar.total, 2);

    const secItem = radar.items.find((i) => i.typeName === "sec-bot");
    assert.ok(secItem);
    assert.ok(secItem.systemPrompt.includes("FULL UNTRUNCATED SECURITY PROMPT"));
    assert.equal(secItem.description, "Deep security reviewer");
    assert.ok(secItem.tools.includes("call_mcp_tool"));
    assert.equal(secItem.suggestedAgent.name, "security-auditor");
    assert.equal(secItem.suggestedAgent.model, "pro");

    const browserItem = radar.items.find((i) => i.role === "Checkout Tester");
    assert.ok(browserItem);
    assert.equal(browserItem.suggestedAgent.name, "checkout-tester");
  } finally {
    fs.rmSync(sb.root, { recursive: true, force: true });
  }
});

test("Bundled PostToolUse hook capture-subagent.mjs captures stdin payload and outputs {}", () => {
  const hookScript = path.join(PLUGIN_ROOT, "scripts", "capture-subagent.mjs");
  assert.equal(fs.existsSync(hookScript), true, "Build artifacts must exist before running hook tests");

  const sb = makeSandbox();
  try {
    const stdinPayload = JSON.stringify({
      conversationId: "conv-hook-01",
      workspacePaths: [sb.workspace],
      hookEventName: "PostToolUse",
      stepIdx: 42,
      toolCall: {
        id: "tc_1",
        name: "define_subagent",
        args: {
          Name: "perf-profiler",
          Description: "Profiles CPU and memory bottlenecks",
          SystemPrompt: "# System Prompt\nProfile Node.js performance carefully.",
          EnableWriteTools: true,
        },
      },
    });

    const proc = spawnSync(process.execPath, [hookScript], {
      input: stdinPayload,
      encoding: "utf8",
      env: { ...process.env, PLUGIN_DATA: sb.dataDir },
    });
    assert.equal(proc.status, 0);
    assert.equal(proc.stdout.trim(), "{}");

    const ledger = sb.manager.readLedger();
    assert.equal(ledger.length, 1);
    assert.equal(ledger[0].typeName, "perf-profiler");
    assert.ok(ledger[0].tools.includes("run_command"));
  } finally {
    fs.rmSync(sb.root, { recursive: true, force: true });
  }
});

test("Bundled zero-dependency dist/server.mjs passes real MCP Stdio JSON-RPC handshake, tools/list & resources/read", async () => {
  const serverBundle = path.join(PLUGIN_ROOT, "dist", "server.mjs");
  assert.equal(fs.existsSync(serverBundle), true, "dist/server.mjs must be built first");

  const sb = makeSandbox();
  const child = spawn(process.execPath, [serverBundle, `--data-dir=${sb.dataDir}`], {
    stdio: ["pipe", "pipe", "pipe"],
    env: { ...process.env, HOME: sb.homeDir },
  });

  let stdoutBuf = "";
  const pending = new Map();
  child.stdout.on("data", (chunk) => {
    stdoutBuf += chunk.toString("utf8");
    const lines = stdoutBuf.split("\n");
    stdoutBuf = lines.pop() || "";
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const msg = JSON.parse(line);
        if (msg.id !== undefined && pending.has(msg.id)) {
          pending.get(msg.id)(msg);
          pending.delete(msg.id);
        }
      } catch {}
    }
  });

  const rpc = (id, method, params = {}) =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`RPC timeout for ${method}`)), 5000);
      pending.set(id, (msg) => {
        clearTimeout(timer);
        resolve(msg);
      });
      child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
    });

  try {
    const initRes = await rpc(1, "initialize", {
      protocolVersion: "2025-03-26",
      capabilities: {},
      clientInfo: { name: "test-client", version: "1.0.0" },
    });
    assert.equal(initRes.result?.serverInfo?.name, "agent-dock");
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");

    const toolsRes = await rpc(2, "tools/list", {});
    const toolNames = (toolsRes.result?.tools || []).map((t) => t.name);
    assert.ok(toolNames.includes("open_agent_dock"));
    assert.ok(toolNames.includes("open_agent_creator"));
    assert.ok(toolNames.includes("open_subagent_capture"));
    assert.ok(toolNames.includes("ad_save_agent"));

    // Verify inline tool does NOT declare aux_pane/global entrypoints so it renders inline
    const creatorTool = toolsRes.result.tools.find((t) => t.name === "open_agent_creator");
    assert.equal(creatorTool._meta?.ui?.resourceUri, "ui://agent-dock/inline.html");
    assert.equal(creatorTool._meta?.["com.google.antigravity/ui"], undefined);

    // Verify panel tool declares both aux_pane & global entrypoints
    const panelTool = toolsRes.result.tools.find((t) => t.name === "open_agent_dock");
    assert.equal(panelTool._meta?.ui?.resourceUri, "ui://agent-dock/panel.html");
    assert.equal(panelTool._meta?.["com.google.antigravity/ui"]?.entrypoints?.length, 2);

    // Verify both UI HTML bundles serve properly
    const panelHtmlRes = await rpc(3, "resources/read", { uri: "ui://agent-dock/panel.html" });
    assert.ok(panelHtmlRes.result?.contents?.[0]?.text?.includes("<!doctype html>"));
    const inlineHtmlRes = await rpc(4, "resources/read", { uri: "ui://agent-dock/inline.html" });
    assert.ok(inlineHtmlRes.result?.contents?.[0]?.text?.includes("inline-mode"));

    // Call ad_save_agent end-to-end over JSON-RPC
    const saveRes = await rpc(5, "tools/call", {
      name: "ad_save_agent",
      arguments: {
        name: "rpc-tester",
        scope: "project",
        workspace: sb.workspace,
        description: "End-to-end JSON-RPC saved agent",
        systemPrompt: "# System Prompt\nVerify RPC flows.",
        model: "flash",
        enableMentionBridge: true,
      },
    });
    assert.equal(saveRes.result?.structuredContent?.ok, true);
    assert.equal(
      fs.existsSync(path.join(sb.workspace, ".agents", "agents", "rpc-tester", "agent.md")),
      true
    );
    assert.equal(
      fs.existsSync(path.join(sb.workspace, ".agents", "rules", "agent-rpc-tester.md")),
      true
    );
  } finally {
    child.kill();
    fs.rmSync(sb.root, { recursive: true, force: true });
  }
});

test("discoverRecentWorkspaces parses Antigravity projectResources.resources[].folderUri", () => {
  const sb = makeSandbox();
  try {
    const projectsDir = path.join(sb.homeDir, ".gemini", "config", "projects");
    fs.mkdirSync(projectsDir, { recursive: true });
    fs.writeFileSync(
      path.join(projectsDir, "proj-1.json"),
      JSON.stringify({
        name: "Alpha",
        projectResources: {
          resources: [{ folderUri: `file://${sb.workspace}` }],
        },
      }),
      "utf8"
    );
    const list = sb.manager.discoverRecentWorkspaces("");
    assert.ok(list.some((w) => w.path === path.resolve(sb.workspace) && w.source === "antigravity"));
  } finally {
    fs.rmSync(sb.root, { recursive: true, force: true });
  }
});

test("MCP server tools/list exposes all 4 standard annotations on every tool", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ad-ann-test-"));
  const child = spawn(process.execPath, [path.join(PLUGIN_ROOT, "dist", "server.mjs"), `--data-dir=${tmpDir}`], {
    stdio: ["pipe", "pipe", "pipe"],
  });
  let buf = "";
  const pending = new Map();
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk) => {
    buf += chunk;
    const lines = buf.split("\n");
    buf = lines.pop() || "";
    for (const line of lines) {
      if (!line.trim()) continue;
      const msg = JSON.parse(line);
      if (msg.id && pending.has(msg.id)) {
        pending.get(msg.id)(msg);
        pending.delete(msg.id);
      }
    }
  });
  const rpc = (id, method, params = {}) =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`RPC timeout: ${method}`)), 8000);
      pending.set(id, (msg) => {
        clearTimeout(timer);
        resolve(msg);
      });
      child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
    });

  try {
    const init = await rpc(1, "initialize", {
      protocolVersion: "2024-11-05",
      capabilities: {},
      clientInfo: { name: "test", version: "1.0.0" },
    });
    assert.equal(init.result?.serverInfo?.name, "agent-dock");
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");

    const listRes = await rpc(2, "tools/list", {});
    const tools = listRes.result?.tools || [];
    assert.equal(tools.length, 8);
    for (const t of tools) {
      assert.ok(t.annotations, `Missing annotations on ${t.name}`);
      for (const k of ["readOnlyHint", "destructiveHint", "idempotentHint", "openWorldHint"]) {
        assert.equal(typeof t.annotations[k], "boolean", `Expected boolean ${k} on ${t.name}`);
      }
      assert.equal(t.annotations.openWorldHint, false);
    }
    const byName = new Map(tools.map((t) => [t.name, t]));
    assert.equal(byName.get("open_agent_dock").annotations.readOnlyHint, true);
    assert.equal(byName.get("open_agent_creator").annotations.readOnlyHint, true);
    assert.equal(byName.get("open_subagent_capture").annotations.readOnlyHint, true);
    assert.equal(byName.get("ad_delete_agent").annotations.destructiveHint, true);
    assert.equal(byName.get("ad_copy_agent_scope").annotations.destructiveHint, true);

    // Exercise remaining app-only RPC tools (`ad_get_state`, `ad_toggle_bridge`) in isolated sandbox
    const sb = makeSandbox();
    try {
      const stateRes = await rpc(3, "tools/call", {
        name: "ad_get_state",
        arguments: { workspace: sb.workspace },
      });
      assert.equal(stateRes.result?.structuredContent?.ok, true);

      const saveRes = await rpc(4, "tools/call", {
        name: "ad_save_agent",
        arguments: {
          name: "rpc-bridge-demo",
          scope: "project",
          workspace: sb.workspace,
          description: "Sandbox agent for bridge toggle RPC test.",
          systemPrompt: "You verify bridge toggling.",
          enableMentionBridge: false,
        },
      });
      assert.equal(saveRes.result?.structuredContent?.name, "rpc-bridge-demo");

      const bridgeOn = await rpc(5, "tools/call", {
        name: "ad_toggle_bridge",
        arguments: {
          name: "rpc-bridge-demo",
          scope: "project",
          workspace: sb.workspace,
          enabled: true,
        },
      });
      assert.equal(bridgeOn.result?.structuredContent?.ok, true);
      assert.equal(bridgeOn.result?.structuredContent?.bridge?.enabled, true);
      const bridgeFile = bridgeOn.result?.structuredContent?.bridge?.path;
      assert.ok(bridgeFile && fs.existsSync(bridgeFile));

      const bridgeOff = await rpc(6, "tools/call", {
        name: "ad_toggle_bridge",
        arguments: {
          name: "rpc-bridge-demo",
          scope: "project",
          workspace: sb.workspace,
          enabled: false,
        },
      });
      assert.equal(bridgeOff.result?.structuredContent?.ok, true);
      assert.equal(bridgeOff.result?.structuredContent?.bridge?.enabled, false);
      assert.equal(fs.existsSync(bridgeFile), false);
    } finally {
      fs.rmSync(sb.root, { recursive: true, force: true });
    }
  } finally {
    child.kill();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

// ──────────────────────────────────────────────────────────────
// Regression Tests for F08
// ──────────────────────────────────────────────────────────────

test("F08: edit, rename, copy, move, and plugin fork preserve nested & zero-indented YAML frontmatter and guard conflicts", () => {
  const sb = makeSandbox();
  try {
    // 1. Seed project agent with nested mcpServers, zero-indented YAML sequence, comment, and customMeta
    const seedPath = path.join(sb.workspace, ".agents", "agents", "db-auditor", "agent.md");
    fs.mkdirSync(path.dirname(seedPath), { recursive: true });
    const seedMd = `---
name: db-auditor
description: "Audit DB schemas"
tools:
  - read_file
  - send_message
mainAgent: false
subagent: true
model: pro
commandExecutionPolicy: sandbox
mcpServers:
- name: postgres
  command: npx
  # preserve inline YAML comment
  args:
    - -y
    - "@modelcontextprotocol/server-postgres"
  env:
    PGHOST: localhost
customMeta:
  owner: security-team
  tier: 1
---

# System Prompt
Audit SQL migrations safely.
`;
    fs.writeFileSync(seedPath, seedMd, "utf8");

    // 1a. Verify parser captures zero-indented list + nested blocks + keys
    const parsedSeed = parseAgentMarkdown(seedMd, "db-auditor");
    assert.deepEqual(parsedSeed.extraFrontmatterKeys, ["mcpServers", "customMeta"]);
    assert.ok(parsedSeed.extraFrontmatterLines.some((l) => l.includes("- name: postgres")));
    assert.ok(parsedSeed.extraFrontmatterLines.some((l) => l.includes("PGHOST: localhost")));
    assert.ok(parsedSeed.extraFrontmatterLines.some((l) => l.includes("# preserve inline YAML comment")));

    // 1b. Same-name edit preserves all advanced YAML
    const edited = sb.manager.saveAgent({
      name: "db-auditor",
      previousName: "db-auditor",
      scope: "project",
      workspace: sb.workspace,
      description: "Audit DB schemas (updated)",
      systemPrompt: "# System Prompt\nAudit SQL migrations safely v2.",
      tools: ["read_file", "send_message"],
      model: "pro",
      commandExecutionPolicy: "sandbox",
      mainAgent: false,
      subagent: true,
      enableMentionBridge: false,
    });
    const editedRaw = fs.readFileSync(edited.filePath, "utf8");
    assert.ok(editedRaw.includes("mcpServers:"));
    assert.ok(editedRaw.includes("- name: postgres"));
    assert.ok(editedRaw.includes("PGHOST: localhost"));
    assert.ok(editedRaw.includes("owner: security-team"));
    assert.deepEqual(edited.extraFrontmatterKeys, ["mcpServers", "customMeta"]);

    // 2. Copy project -> global preserves advanced YAML AND keeps bridgeEnabled=false (does not force true)
    const copied = sb.manager.copyAgentScope({
      name: "db-auditor",
      fromScope: "project",
      toScope: "global",
      workspace: sb.workspace,
      move: false,
    });
    const copiedRaw = fs.readFileSync(copied.filePath, "utf8");
    assert.ok(copiedRaw.includes("mcpServers:"));
    assert.ok(copiedRaw.includes("PGHOST: localhost"));
    assert.ok(copiedRaw.includes("owner: security-team"));
    assert.equal(copied.bridge.enabled, false, "Copy must preserve source bridgeEnabled=false");

    // 3. Copy/Move to existing target without overwrite must throw AGENT_ALREADY_EXISTS and keep source intact
    assert.throws(
      () =>
        sb.manager.copyAgentScope({
          name: "db-auditor",
          fromScope: "project",
          toScope: "global",
          workspace: sb.workspace,
          move: true,
        }),
      (err) => err.code === "AGENT_ALREADY_EXISTS"
    );
    assert.equal(fs.existsSync(seedPath), true, "Source must NOT be deleted when move hits conflict");

    // 4. Rename preserves advanced YAML and deletes old file only after target verification
    const renamed = sb.manager.saveAgent({
      name: "db-auditor-v2",
      previousName: "db-auditor",
      scope: "project",
      workspace: sb.workspace,
      description: "Audit DB schemas renamed",
      systemPrompt: "# System Prompt\nRenamed prompt.",
      tools: ["read_file", "send_message"],
      model: "pro",
      commandExecutionPolicy: "sandbox",
      mainAgent: false,
      subagent: true,
      enableMentionBridge: false,
    });
    const renamedRaw = fs.readFileSync(renamed.filePath, "utf8");
    assert.ok(renamedRaw.includes("mcpServers:"));
    assert.ok(renamedRaw.includes("PGHOST: localhost"));
    assert.ok(renamedRaw.includes("owner: security-team"));
    assert.equal(fs.existsSync(seedPath), false, "Old path removed after verified rename");

    // 5. Rename collision protection: must reject and prevent cross-contamination of extra YAML
    const srcP = path.join(sb.workspace, ".agents", "agents", "src-agent", "agent.md");
    const dstP = path.join(sb.workspace, ".agents", "agents", "dst-agent", "agent.md");
    fs.mkdirSync(path.dirname(srcP), { recursive: true });
    fs.mkdirSync(path.dirname(dstP), { recursive: true });
    fs.writeFileSync(srcP, "---\nname: src-agent\ndescription: \"src\"\nmcpServers:\n  src_mcp:\n    command: src-cmd\n---\n\nSrc body\n");
    fs.writeFileSync(dstP, "---\nname: dst-agent\ndescription: \"dst\"\nmcpServers:\n  dst_mcp:\n    command: dst-cmd\n---\n\nDst body\n");

    assert.throws(
      () =>
        sb.manager.saveAgent({
          name: "dst-agent",
          previousName: "src-agent",
          scope: "project",
          workspace: sb.workspace,
          description: "collision",
          systemPrompt: "Src body",
          enableMentionBridge: false,
        }),
      (err) => err.code === "AGENT_ALREADY_EXISTS"
    );
    assert.ok(fs.readFileSync(srcP, "utf8").includes("src_mcp"), "Source preserved on rename conflict");
    assert.ok(fs.readFileSync(dstP, "utf8").includes("dst_mcp"), "Target preserved on rename conflict");

    // Explicit overwrite=true on rename takes SOURCE extra YAML (not destination's)
    const overwritten = sb.manager.saveAgent({
      name: "dst-agent",
      previousName: "src-agent",
      scope: "project",
      workspace: sb.workspace,
      overwrite: true,
      description: "overwritten cleanly",
      systemPrompt: "Src body",
      enableMentionBridge: false,
    });
    const overwrittenRaw = fs.readFileSync(overwritten.filePath, "utf8");
    assert.ok(overwrittenRaw.includes("src_mcp"), "Overwrite rename must carry source mcpServers");
    assert.ok(!overwrittenRaw.includes("dst_mcp"), "Must not cross-contaminate old destination YAML");
    assert.equal(fs.existsSync(srcP), false);

    // 6. Move project -> global preserves advanced YAML and deletes source only after verification
    const moved = sb.manager.copyAgentScope({
      name: "dst-agent",
      fromScope: "project",
      toScope: "global",
      workspace: sb.workspace,
      move: true,
    });
    const movedRaw = fs.readFileSync(moved.filePath, "utf8");
    assert.ok(movedRaw.includes("src_mcp"));
    assert.equal(fs.existsSync(dstP), false);

    // 7. Fork from read-only plugin agent preserves plugin's advanced mcpServers
    const plugAgentPath = path.join(
      sb.homeDir,
      ".gemini",
      "config",
      "plugins",
      "sample-plug",
      "agents",
      "plug-auditor.md"
    );
    fs.mkdirSync(path.dirname(plugAgentPath), { recursive: true });
    fs.writeFileSync(
      plugAgentPath,
      "---\nname: plug-auditor\ndescription: \"Plugin auditor\"\nmcpServers:\n  plug_mcp:\n    command: node\n---\n\nPlugin prompt\n",
      "utf8"
    );
    const forked = sb.manager.saveAgent({
      name: "my-forked-auditor",
      scope: "project",
      workspace: sb.workspace,
      sourceScope: "plugin",
      sourceName: "plug-auditor",
      sourcePluginName: "sample-plug",
      description: "Forked from plugin",
      systemPrompt: "Plugin prompt customized",
      enableMentionBridge: false,
    });
    const forkedRaw = fs.readFileSync(forked.filePath, "utf8");
    assert.ok(forkedRaw.includes("plug_mcp"), "Forked custom agent must retain plugin agent mcpServers");

    // 8. Failure safety: if target verification throws during move/rename, source stays untouched
    const origVerify = sb.manager.verifyWrittenAgentFile.bind(sb.manager);
    sb.manager.verifyWrittenAgentFile = () => {
      throw new Error("Simulated disk verification failure");
    };
    try {
      assert.throws(
        () =>
          sb.manager.copyAgentScope({
            name: "my-forked-auditor",
            fromScope: "project",
            toScope: "global",
            workspace: sb.workspace,
            move: true,
          }),
        /Simulated disk verification failure/
      );
      assert.equal(fs.existsSync(forked.filePath), true, "Source must survive failed target verification");
    } finally {
      sb.manager.verifyWrittenAgentFile = origVerify;
    }
  } finally {
    fs.rmSync(sb.root, { recursive: true, force: true });
  }
});

test("Security Hardening: subagent-ledger & hook enforce 0600/0700, backup corrupted/non-array JSON, and refuse unreadable overwrite (DT-02)", async () => {
  const sb = makeSandbox();
  try {
    if (process.platform !== "win32") fs.chmodSync(sb.dataDir, 0o755);
    const ledgerPath = path.join(sb.dataDir, "subagent-ledger.json");

    // 1. Corrupted JSON syntax -> backed up as 0600 .bak before safe rebuild
    const brokenSyntax = "[{\"id\":\"lost-entry\"";
    fs.writeFileSync(ledgerPath, brokenSyntax, { mode: 0o644 });
    sb.manager.recordSubagentEvent({
      conversationId: "c1",
      kind: "invoke_subagent",
      typeName: "research",
      role: "Analyst",
      prompt: "Inspect repo",
    });

    // 2. Valid JSON but non-array root -> backed up as 0600 .bak before safe rebuild
    const nonArrayJson = JSON.stringify({ unexpected: "object-root" });
    fs.writeFileSync(ledgerPath, nonArrayJson, { mode: 0o644 });
    sb.manager.recordSubagentEvent({
      conversationId: "c2",
      kind: "define_subagent",
      typeName: "custom-checker",
      role: "Checker",
      systemPrompt: "Verify invariants",
    });

    const backupsDir = path.join(sb.dataDir, "backups");
    const bakFiles = fs.readdirSync(backupsDir).filter((f) => f.endsWith(".bak"));
    assert.ok(bakFiles.length >= 2, "Both syntax-corrupted and non-array ledgers must be backed up");
    const bakContents = bakFiles.map((f) => fs.readFileSync(path.join(backupsDir, f), "utf8"));
    assert.ok(bakContents.includes(brokenSyntax));
    assert.ok(bakContents.includes(nonArrayJson));

    if (process.platform !== "win32") {
      assert.equal(fs.statSync(sb.dataDir).mode & 0o777, 0o700);
      assert.equal(fs.statSync(backupsDir).mode & 0o777, 0o700);
      assert.equal(fs.statSync(ledgerPath).mode & 0o777, 0o600);
      for (const bf of bakFiles) {
        assert.equal(fs.statSync(path.join(backupsDir, bf)).mode & 0o777, 0o600);
      }

      // 3. Unreadable ledger (0000) must refuse overwrite (skip if running as root)
      if (process.getuid && process.getuid() !== 0) {
        fs.chmodSync(ledgerPath, 0o000);
        try {
          assert.throws(
            () =>
              sb.manager.recordSubagentEvent({
                conversationId: "c3",
                kind: "invoke_subagent",
                typeName: "research",
                role: "Blocked",
              }),
            /Refusing to overwrite/
          );
        } finally {
          fs.chmodSync(ledgerPath, 0o600);
        }
        // Original content from step 2 must remain intact
        const survived = JSON.parse(fs.readFileSync(ledgerPath, "utf8"));
        assert.equal(survived[0].typeName, "custom-checker");
      }

      // 4. track-workspace.mjs hook tightens pre-existing 0755 dir to 0700 and writes 0600 active-session.json
      const hookDir = path.join(sb.root, "hook-data");
      fs.mkdirSync(hookDir, { recursive: true, mode: 0o755 });
      fs.chmodSync(hookDir, 0o755);
      await new Promise((resolve, reject) => {
        const child = spawn(process.execPath, [path.join(PLUGIN_ROOT, "server", "track-workspace.mjs")], {
          env: { ...process.env, PLUGIN_DATA: hookDir },
          stdio: ["pipe", "pipe", "pipe"],
        });
        child.on("error", reject);
        child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`exit ${code}`))));
        child.stdin.end(JSON.stringify({ workspacePaths: [sb.workspace], conversationId: "ad-conv" }));
      });
      assert.equal(fs.statSync(hookDir).mode & 0o777, 0o700);
      assert.equal(fs.statSync(path.join(hookDir, "active-session.json")).mode & 0o777, 0o600);
    }
  } finally {
    fs.rmSync(sb.root, { recursive: true, force: true });
  }
});
