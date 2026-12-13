/**
 * Agent Dock Core Engine (zero runtime dependencies, cross-platform macOS/Linux/Windows)
 *
 * Responsibilities:
 *  - Discover & CRUD permanent custom agents across project (.agents/agents/),
 *    global (~/.gemini/config/agents/), and read-only plugin scopes
 *  - Parse & serialize official Antigravity agent YAML frontmatter cleanly while
 *    preserving unknown/advanced keys (e.g. mcpServers)
 *  - Validate agent names (strict kebab-case, traversal-safe) and tool allowlists
 *    (warning on unknown tool names to guard against Antigravity's subagent hang issue)
 *  - Manage zero-token-overhead `trigger: manual` mention bridge rules
 *    (`agent-<name>.md`) so users can type `@rules:agent-` in the native `@` popup
 *  - Fuse real-time PostToolUse Hook ledger records with local transcript.jsonl /
 *    transcript_full.jsonl scans to capture subagents in ANY state (running/idle/done/error/killed)
 */

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";

export const AGENT_NAME_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const VALID_MODELS = ["inherit", "flash", "pro"];
export const VALID_EXEC_POLICIES = ["sandbox", "auto", "eager", "off"];

export const MANAGED_BRIDGE_PREFIX = "<!-- managed-by: agent-dock;";

export const KNOWN_AGENT_TOOLS = [
  { name: "read_file", group: "readonly", label: "read_file", desc: "Read files, images, PDFs" },
  { name: "search_web", group: "readonly", label: "search_web", desc: "Search public web docs" },
  { name: "list_resources", group: "readonly", label: "list_resources", desc: "List MCP resources" },
  { name: "read_resource", group: "readonly", label: "read_resource", desc: "Read MCP resources" },
  { name: "write_file", group: "write", label: "write_file", desc: "Create or overwrite files" },
  { name: "edit_file", group: "write", label: "edit_file", desc: "Edit targeted file regions" },
  { name: "run_command", group: "write", label: "run_command", desc: "Execute terminal commands" },
  { name: "manage_task", group: "write", label: "manage_task", desc: "Manage background tasks" },
  { name: "send_message", group: "collab", label: "send_message", desc: "Message parent or peer agents" },
  { name: "define_subagent", group: "collab", label: "define_subagent", desc: "Define transient subagents" },
  { name: "invoke_subagent", group: "collab", label: "invoke_subagent", desc: "Spawn background subagents" },
  { name: "manage_subagents", group: "collab", label: "manage_subagents", desc: "List or kill subagents" },
  { name: "call_mcp_tool", group: "mcp", label: "call_mcp_tool", desc: "Invoke lazy-loaded MCP tools" },
  { name: "ask_question", group: "mcp", label: "ask_question", desc: "Prompt user multiple-choice questions" },
];

const KNOWN_TOOL_SET = new Set(KNOWN_AGENT_TOOLS.map((t) => t.name));

export const TOOL_PRESETS = {
  reviewer: ["read_file", "send_message"],
  researcher: ["read_file", "search_web", "send_message"],
  developer: ["read_file", "edit_file", "write_file", "run_command", "send_message"],
  orchestrator: ["read_file", "edit_file", "write_file", "run_command", "define_subagent", "invoke_subagent", "manage_subagents", "send_message"],
  mcp_worker: ["read_file", "call_mcp_tool", "list_resources", "read_resource", "send_message"],
};

export const AGENT_TEMPLATES = [
  {
    id: "code-auditor",
    label: "Code & Security Auditor",
    name: "code-auditor",
    description: "Read-only specialist for security audits, static analysis, and edge-case code reviews.",
    model: "pro",
    commandExecutionPolicy: "sandbox",
    mainAgent: false,
    subagent: true,
    tools: ["read_file", "run_command", "send_message"],
    systemPrompt:
      "# System Prompt\nYou are an expert code and security auditor. Inspect diffs and source files thoroughly without modifying code unless explicitly instructed.\n\n# Review Guidelines\n1. Check authentication, authorization, input validation, and injection risks.\n2. Identify concurrency bugs, resource leaks, and unhandled error paths.\n3. Report concrete file paths, line numbers, severity, and minimal remediation steps.",
  },
  {
    id: "test-engineer",
    label: "QA & Test Engineer",
    name: "test-engineer",
    description: "Writes and executes unit and integration tests covering edge cases and regressions.",
    model: "inherit",
    commandExecutionPolicy: "sandbox",
    mainAgent: true,
    subagent: true,
    tools: ["read_file", "edit_file", "write_file", "run_command", "send_message"],
    systemPrompt:
      "# System Prompt\nYou are a pragmatic QA automation engineer focused on observable behavior and regression safety.\n\n# Guidelines\n1. Write deterministic tests using the repository's native test runner.\n2. Cover boundary inputs, failure modes, and concurrency races.\n3. Never weaken assertions or skip failing checks to force a green run.",
  },
  {
    id: "codebase-researcher",
    label: "Codebase Researcher",
    name: "codebase-researcher",
    description: "Fast read-only explorer that traces call graphs, schemas, and architectural boundaries.",
    model: "flash",
    commandExecutionPolicy: "off",
    mainAgent: false,
    subagent: true,
    tools: ["read_file", "search_web", "send_message"],
    systemPrompt:
      "# System Prompt\nYou are a high-speed codebase researcher. Map relevant files, symbol definitions, data flows, and configuration constraints accurately.\n\n# Output Contract\n- Cite exact file paths and line numbers.\n- Separate verified facts from open questions.\n- Keep findings concise and structured for the parent agent.",
  },
];

// ──────────────────────────────────────────────────────────────
// Low-level safe filesystem & parsing helpers
// ──────────────────────────────────────────────────────────────

export function createCodedError(code, message, extra = {}) {
  const err = new Error(message);
  err.code = code;
  Object.assign(err, extra);
  return err;
}

export function safeReadText(filePath) {
  try {
    return fs.readFileSync(filePath, "utf8");
  } catch {
    return null;
  }
}

export function readTextStrict(filePath) {
  try {
    return { status: "ok", text: fs.readFileSync(filePath, "utf8"), error: null, errorCode: null };
  } catch (err) {
    if (err && err.code === "ENOENT") {
      return { status: "not_found", text: null, error: null, errorCode: "ENOENT" };
    }
    return {
      status: "unreadable",
      text: null,
      error: err instanceof Error ? err.message : String(err),
      errorCode: err?.code || "READ_ERROR",
    };
  }
}

export function safeReadJson(filePath, fallback = null) {
  const txt = safeReadText(filePath);
  if (txt == null) return fallback;
  try {
    return JSON.parse(txt);
  } catch {
    return fallback;
  }
}

function ensureDirMode(dir, dirMode = null) {
  fs.mkdirSync(dir, dirMode ? { recursive: true, mode: dirMode } : { recursive: true });
  if (dirMode && process.platform !== "win32") {
    try {
      fs.chmodSync(dir, dirMode);
    } catch {}
  }
}

export function atomicWriteText(filePath, content, { mode = null, dirMode = null } = {}) {
  const dir = path.dirname(filePath);
  ensureDirMode(dir, dirMode);
  const tmpPath = path.join(
    dir,
    `.${path.basename(filePath)}.tmp-${process.pid}-${crypto.randomBytes(4).toString("hex")}`
  );
  try {
    fs.writeFileSync(tmpPath, content, mode ? { encoding: "utf8", mode } : "utf8");
    if (mode && process.platform !== "win32") {
      try {
        fs.chmodSync(tmpPath, mode);
      } catch {}
    }
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {}
    throw err;
  }
}

export function atomicWriteJson(filePath, data, opts = {}) {
  atomicWriteText(filePath, JSON.stringify(data, null, 2) + "\n", opts);
}

export function validateAgentName(raw) {
  const name = String(raw || "").trim();
  if (!name) return { ok: false, error: "Agent name is required." };
  if (name.length > 64) return { ok: false, error: "Agent name must be 64 characters or fewer." };
  if (!AGENT_NAME_RE.test(name)) {
    return {
      ok: false,
      error: "Agent name must be lowercase kebab-case (a-z, 0-9, hyphens only, e.g. sql-perf-auditor).",
    };
  }
  return { ok: true, name };
}

export function slugifyAgentName(raw, fallback = "custom-agent") {
  const cleaned = String(raw || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-")
    .slice(0, 60);
  return cleaned && AGENT_NAME_RE.test(cleaned) ? cleaned : fallback;
}

export function validateToolsList(tools) {
  const list = Array.isArray(tools)
    ? [...new Set(tools.map((t) => String(t || "").trim()).filter(Boolean))]
    : [];
  const unknown = list.filter((t) => !KNOWN_TOOL_SET.has(t));
  return { tools: list, unknown, hasUnknown: unknown.length > 0 };
}

function unquoteYamlScalar(raw) {
  const s = raw.trim();
  if (!s) return "";
  if (s.startsWith('"') && s.endsWith('"') && s.length >= 2) {
    try {
      return JSON.parse(s);
    } catch {
      return s.slice(1, -1);
    }
  }
  if (s.startsWith("'") && s.endsWith("'") && s.length >= 2) {
    return s.slice(1, -1).replace(/''/g, "'");
  }
  return s;
}

function parseYamlValue(raw) {
  const s = raw.trim();
  if (s === "true") return true;
  if (s === "false") return false;
  if (s === "null" || s === "~") return null;
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
  if (s.startsWith("[") && s.endsWith("]")) {
    const inner = s.slice(1, -1).trim();
    if (!inner) return [];
    // Parse simple inline array
    const items = [];
    let buf = "";
    let quote = null;
    for (let i = 0; i < inner.length; i++) {
      const ch = inner[i];
      if (quote) {
        if (ch === "\\" && quote === '"' && i + 1 < inner.length) {
          buf += ch + inner[++i];
        } else if (ch === quote) {
          buf += ch;
          quote = null;
        } else {
          buf += ch;
        }
      } else if (ch === '"' || ch === "'") {
        quote = ch;
        buf += ch;
      } else if (ch === ",") {
        const v = unquoteYamlScalar(buf);
        if (v !== "") items.push(v);
        buf = "";
      } else {
        buf += ch;
      }
    }
    const tail = unquoteYamlScalar(buf);
    if (tail !== "") items.push(tail);
    return items;
  }
  return unquoteYamlScalar(s);
}

/**
 * Parse Markdown with YAML frontmatter.
 * Preserves unknown top-level frontmatter blocks in `rawExtraBlocks` so editing an agent
 * never silently strips complex fields such as `mcpServers`.
 */
export function parseAgentMarkdown(content, fallbackName = "") {
  const text = String(content || "").replace(/\r\n/g, "\n");
  const match = text.match(/^---\n([\s\S]*?)\n---(?:\n|$)([\s\S]*)$/);
  if (!match) {
    return {
      frontmatter: {
        name: fallbackName,
        description: "",
        tools: [],
        mainAgent: true,
        subagent: true,
        model: "inherit",
        commandExecutionPolicy: "sandbox",
        skills: [],
        plugins: [],
      },
      extraFrontmatterLines: [],
      extraFrontmatterKeys: [],
      body: text.trim(),
    };
  }

  const fmText = match[1];
  const body = (match[2] || "").replace(/^\n+/, "");
  const lines = fmText.split("\n");

  const KNOWN_KEYS = new Set([
    "name",
    "description",
    "tools",
    "mainAgent",
    "subagent",
    "model",
    "commandExecutionPolicy",
    "skills",
    "plugins",
  ]);

  const parsed = {};
  const extraFrontmatterLines = [];
  const extraFrontmatterKeys = [];

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim() || line.trim().startsWith("#")) {
      i++;
      continue;
    }
    const keyMatch = line.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
    if (!keyMatch) {
      extraFrontmatterLines.push(line);
      i++;
      continue;
    }
    const key = keyMatch[1];
    const rest = keyMatch[2].trim();

    if (!KNOWN_KEYS.has(key)) {
      // Preserve this key and any indented block, zero-indented YAML sequence (`- item`),
      // comments, or blank lines beneath it verbatim
      extraFrontmatterKeys.push(key);
      extraFrontmatterLines.push(line);
      i++;
      while (
        i < lines.length &&
        (/^\s+/.test(lines[i]) || /^-(?:\s|$)/.test(lines[i]) || !lines[i].trim() || lines[i].trim().startsWith("#"))
      ) {
        extraFrontmatterLines.push(lines[i]);
        i++;
      }
      // Trim trailing blank lines separating this unknown block from the next top-level key
      while (extraFrontmatterLines.length > 0 && !extraFrontmatterLines[extraFrontmatterLines.length - 1].trim()) {
        extraFrontmatterLines.pop();
      }
      continue;
    }

    // Handle folded/literal multiline scalar (>, >-, |, |-)
    if (/^[>|][+-]?$/.test(rest)) {
      const blockLines = [];
      i++;
      let baseIndent = null;
      while (i < lines.length && (/^\s+/.test(lines[i]) || !lines[i].trim())) {
        const l = lines[i];
        if (l.trim() && baseIndent === null) {
          baseIndent = l.match(/^(\s+)/)[1].length;
        }
        blockLines.push(baseIndent !== null ? l.slice(baseIndent) : "");
        i++;
      }
      const joined = rest.startsWith(">")
        ? blockLines.join(" ").replace(/\s+/g, " ").trim()
        : blockLines.join("\n").trim();
      parsed[key] = joined;
      continue;
    }

    // Handle YAML list on following lines
    if (rest === "") {
      const list = [];
      i++;
      while (i < lines.length) {
        const l = lines[i];
        if (!l.trim()) {
          i++;
          continue;
        }
        const itemMatch = l.match(/^\s+-\s+(.*)$/);
        if (itemMatch) {
          list.push(unquoteYamlScalar(itemMatch[1]));
          i++;
        } else if (/^\s+/.test(l)) {
          // Unexpected nested structure, skip cleanly
          i++;
        } else {
          break;
        }
      }
      parsed[key] = list;
      continue;
    }

    parsed[key] = parseYamlValue(rest);
    i++;
  }

  const normalizeStrArray = (v) =>
    Array.isArray(v)
      ? v.map((x) => String(x || "").trim()).filter(Boolean)
      : typeof v === "string" && v.trim()
        ? v.split(",").map((x) => x.trim()).filter(Boolean)
        : [];

  return {
    frontmatter: {
      name: String(parsed.name || fallbackName || "").trim(),
      description: String(parsed.description || "").trim(),
      tools: normalizeStrArray(parsed.tools),
      mainAgent: typeof parsed.mainAgent === "boolean" ? parsed.mainAgent : true,
      subagent: typeof parsed.subagent === "boolean" ? parsed.subagent : true,
      model: VALID_MODELS.includes(String(parsed.model || "").trim())
        ? String(parsed.model).trim()
        : "inherit",
      commandExecutionPolicy: VALID_EXEC_POLICIES.includes(
        String(parsed.commandExecutionPolicy || "").trim()
      )
        ? String(parsed.commandExecutionPolicy).trim()
        : "sandbox",
      skills: normalizeStrArray(parsed.skills),
      plugins: normalizeStrArray(parsed.plugins),
    },
    extraFrontmatterLines,
    extraFrontmatterKeys,
    body: body.trim(),
  };
}

function yamlQuote(str) {
  return JSON.stringify(String(str ?? "").replace(/\r\n/g, "\n").replace(/\n/g, " ").trim());
}

export function serializeAgentMarkdown(agent, extraFrontmatterLines = []) {
  const lines = ["---"];
  lines.push(`name: ${agent.name}`);
  lines.push(`description: ${yamlQuote(agent.description || "")}`);

  const tools = Array.isArray(agent.tools) ? agent.tools.filter(Boolean) : [];
  if (tools.length > 0) {
    lines.push("tools:");
    for (const t of tools) lines.push(`  - ${t}`);
  }

  lines.push(`mainAgent: ${agent.mainAgent !== false ? "true" : "false"}`);
  lines.push(`subagent: ${agent.subagent !== false ? "true" : "false"}`);
  lines.push(`model: ${VALID_MODELS.includes(agent.model) ? agent.model : "inherit"}`);
  lines.push(
    `commandExecutionPolicy: ${
      VALID_EXEC_POLICIES.includes(agent.commandExecutionPolicy)
        ? agent.commandExecutionPolicy
        : "sandbox"
    }`
  );

  const skills = Array.isArray(agent.skills) ? agent.skills.filter(Boolean) : [];
  if (skills.length > 0) {
    lines.push("skills:");
    for (const s of skills) lines.push(`  - ${s}`);
  }

  const plugins = Array.isArray(agent.plugins) ? agent.plugins.filter(Boolean) : [];
  if (plugins.length > 0) {
    lines.push("plugins:");
    for (const p of plugins) lines.push(`  - ${p}`);
  }

  if (Array.isArray(extraFrontmatterLines) && extraFrontmatterLines.length > 0) {
    const trimmed = [...extraFrontmatterLines];
    while (trimmed.length > 0 && !trimmed[trimmed.length - 1].trim()) trimmed.pop();
    if (trimmed.length > 0) lines.push(...trimmed);
  }

  lines.push("---", "");
  const body = String(agent.systemPrompt || "").replace(/\r\n/g, "\n").trim();
  lines.push(body || `# System Prompt\nYou are ${agent.name}.`);
  lines.push("");
  return lines.join("\n");
}

/**
 * Unwrap double-encoded JSON string args found in Antigravity transcript.jsonl
 * e.g. "\"flash\"" -> "flash", "{\"a\":1}" -> { a: 1 }, "plain" -> "plain"
 */
export function unwrapTranscriptArg(val) {
  if (typeof val !== "string") return val;
  const trimmed = val.trim();
  if (!trimmed) return "";
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("{") && trimmed.endsWith("}")) ||
    (trimmed.startsWith("[") && trimmed.endsWith("]")) ||
    trimmed === "true" ||
    trimmed === "false"
  ) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return val;
    }
  }
  return val;
}

export function normalizeArgsObject(rawArgs) {
  if (!rawArgs || typeof rawArgs !== "object") return {};
  const out = {};
  for (const [k, v] of Object.entries(rawArgs)) {
    out[k] = unwrapTranscriptArg(v);
  }
  return out;
}

export function inferToolsFromDefineArgs(args) {
  const tools = new Set(["read_file", "send_message"]);
  if (args.EnableWriteTools === true || args.enableWriteTools === true) {
    tools.add("edit_file");
    tools.add("write_file");
    tools.add("run_command");
  }
  if (args.EnableMCPTools === true || args.enableMCPTools === true) {
    tools.add("call_mcp_tool");
    tools.add("list_resources");
    tools.add("read_resource");
  }
  if (args.EnableSubagentTools === true || args.enableSubagentTools === true) {
    tools.add("define_subagent");
    tools.add("invoke_subagent");
    tools.add("manage_subagents");
  }
  return [...tools];
}

export function estimateTokens(text) {
  const s = String(text || "");
  if (!s) return 0;
  // Approximate bilingual English/CJK token density
  let cjk = 0;
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    if (code >= 0x4e00 && code <= 0x9fff) cjk++;
  }
  const nonCjk = s.length - cjk;
  return Math.max(1, Math.ceil(cjk * 0.8 + nonCjk / 3.8));
}

// ──────────────────────────────────────────────────────────────
// Main Manager Class
// ──────────────────────────────────────────────────────────────

export class AgentDockManager {
  constructor(options = {}) {
    this.homeDir = options.homeDir || os.homedir();
    this.configDir = options.configDir || path.join(this.homeDir, ".gemini", "config");
    this.dataDir =
      options.dataDir ||
      process.env.PLUGIN_DATA ||
      path.join(this.homeDir, ".gemini", "antigravity", "plugin_data", "agent-dock");
    this.brainDirs = options.brainDirs || [
      path.join(this.homeDir, ".gemini", "antigravity", "brain"),
      path.join(this.homeDir, ".gemini", "antigravity-cli", "brain"),
    ];
    this.ledgerPath = path.join(this.dataDir, "subagent-ledger.json");
    this.sessionPath = path.join(this.dataDir, "active-session.json");
    this.projectsRoot = options.projectsRoot || path.join(this.homeDir, ".gemini", "config", "projects");
  }

  getGlobalAgentsDir() {
    return path.join(this.configDir, "agents");
  }

  getGlobalRulesDir() {
    return path.join(this.configDir, "rules");
  }

  getProjectAgentsDir(workspace) {
    return path.join(workspace, ".agents", "agents");
  }

  getProjectRulesDir(workspace) {
    return path.join(workspace, ".agents", "rules");
  }

  getActiveSession() {
    return safeReadJson(this.sessionPath, null);
  }

  resolveWorkspace(explicitWorkspace = "", mcpRoots = []) {
    const candidates = [];
    if (explicitWorkspace && typeof explicitWorkspace === "string") {
      candidates.push(explicitWorkspace.trim());
    }
    for (const root of mcpRoots || []) {
      const uri = typeof root === "string" ? root : root?.uri || "";
      if (uri.startsWith("file://")) {
        try {
          candidates.push(decodeURIComponent(new URL(uri).pathname));
        } catch {}
      } else if (uri) {
        candidates.push(uri);
      }
    }
    const active = this.getActiveSession();
    if (active?.workspace) candidates.push(active.workspace);

    for (const c of candidates) {
      if (!c) continue;
      const resolved = path.resolve(c);
      try {
        if (fs.existsSync(resolved) && fs.statSync(resolved).isDirectory()) {
          return resolved;
        }
      } catch {}
    }
    return "";
  }

  discoverRecentWorkspaces(currentWorkspace = "") {
    const found = new Map();
    const add = (dir, source) => {
      if (!dir) return;
      const resolved = path.resolve(dir);
      try {
        if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) return;
      } catch {
        return;
      }
      if (!found.has(resolved)) {
        found.set(resolved, {
          path: resolved,
          name: path.basename(resolved) || resolved,
          source,
        });
      }
    };

    if (currentWorkspace) add(currentWorkspace, "active");
    const active = this.getActiveSession();
    if (active?.workspace) add(active.workspace, "hook");

    // Check Ledger workspaces
    const ledger = this.readLedger();
    for (const entry of ledger) {
      if (entry.workspace) add(entry.workspace, "ledger");
    }

    // Check Antigravity known projects metadata if present
    try {
      if (fs.existsSync(this.projectsRoot)) {
        for (const item of fs.readdirSync(this.projectsRoot)) {
          const p = path.join(this.projectsRoot, item);
          if (!item.endsWith(".json")) continue;
          const data = safeReadJson(p);
          const resources = data?.projectResources?.resources;
          if (Array.isArray(resources)) {
            for (const r of resources) {
              const uri = r?.folderUri || "";
              if (uri.startsWith("file://")) {
                try {
                  let fsPath = decodeURIComponent(new URL(uri).pathname);
                  if (process.platform === "win32" && /^\/[A-Za-z]:/.test(fsPath)) {
                    fsPath = fsPath.slice(1);
                  }
                  add(fsPath, "antigravity");
                } catch {}
              }
            }
          }
          const ws = data?.path || data?.workspacePath || data?.rootPath;
          if (ws) add(ws, "antigravity");
        }
      }
    } catch {}

    return [...found.values()].slice(0, 20);
  }

  // ──────────────────────────────────────────────────────────────
  // Mention Bridge Rules (`@rules:agent-<name>`)
  // ──────────────────────────────────────────────────────────────

  getBridgeRulePath(scope, name, workspace = "") {
    const rulesDir =
      scope === "global"
        ? this.getGlobalRulesDir()
        : this.getProjectRulesDir(workspace);
    return path.join(rulesDir, `agent-${name}.md`);
  }

  inspectBridgeRule(scope, name, workspace = "") {
    if (scope === "project" && !workspace) {
      return { exists: false, managed: false, conflict: false, path: "" };
    }
    const rulePath = this.getBridgeRulePath(scope, name, workspace);
    const content = safeReadText(rulePath);
    if (content === null) {
      return { exists: false, managed: false, conflict: false, path: rulePath };
    }
    const managed = content.includes(MANAGED_BRIDGE_PREFIX);
    return {
      exists: true,
      managed,
      conflict: !managed,
      path: rulePath,
    };
  }

  buildBridgeRuleContent(agent, scope, agentFilePath, ruleFilePath) {
    const relTarget = path
      .relative(path.dirname(ruleFilePath), agentFilePath)
      .split(path.sep)
      .join("/");
    const descClean = (agent.description || `Delegate task to ${agent.name}`).replace(/\s+/g, " ").trim();
    const toolsText = agent.tools?.length ? agent.tools.join(", ") : "default inherited tools";
    const modelText = agent.model || "inherit";
    const execText = agent.commandExecutionPolicy || "sandbox";

    return [
      "---",
      "trigger: manual",
      `description: ${yamlQuote(`呼叫永久 Agent「${agent.name}」：${descClean}`)}`,
      "---",
      `${MANAGED_BRIDGE_PREFIX} agent: ${agent.name}; scope: ${scope} -->`,
      `# 委派任務給永久 Agent：\`${agent.name}\``,
      "",
      `使用者已透過 \`@rules:agent-${agent.name}\` 指定由永久 Agent **\`${agent.name}\`** 處理本次任務。`,
      "",
      "## 執行指示",
      `1. 請優先呼叫 \`invoke_subagent\`（\`TypeName: "${agent.name}"\`，\`Model: "${modelText}"\`），將使用者的實際請求完整交辦給此 Agent 執行。`,
      `2. 若目前對話尚未重新載入此自訂 Agent（\`invoke_subagent\` 回報找不到 \`${agent.name}\`），請立即依據下方內聯的 Agent 定義呼叫 \`define_subagent\` 註冊同名代理（模型：\`${modelText}\`，允許工具：\`${toolsText}\`，命令策略：\`${execText}\`），再立刻以 \`invoke_subagent\` 啟動執行。`,
      "3. 子代理完成後，彙整其結果回覆使用者。",
      "",
      "## Agent 定義來源",
      `@[Agent Definition](${relTarget})`,
      "",
    ].join("\n");
  }

  syncBridgeRule(agent, scope, workspace, agentFilePath, enableBridge) {
    const info = this.inspectBridgeRule(scope, agent.name, workspace);
    if (info.conflict) {
      throw new Error(
        `Existing rule file at ${info.path} is not managed by Agent Dock; refusing to overwrite.`
      );
    }
    if (enableBridge) {
      const content = this.buildBridgeRuleContent(agent, scope, agentFilePath, info.path);
      atomicWriteText(info.path, content);
      return { enabled: true, path: info.path, mentionSyntax: `@rules:agent-${agent.name}` };
    }
    if (info.exists && info.managed) {
      try {
        fs.unlinkSync(info.path);
      } catch {}
    }
    return { enabled: false, path: info.path, mentionSyntax: `@rules:agent-${agent.name}` };
  }

  // ──────────────────────────────────────────────────────────────
  // Permanent Agents Discovery & CRUD
  // ──────────────────────────────────────────────────────────────

  scanAgentsInDir(agentsDir, scope, extraMeta = {}) {
    const items = [];
    if (!agentsDir || !fs.existsSync(agentsDir)) return items;

    let entries = [];
    try {
      entries = fs.readdirSync(agentsDir, { withFileTypes: true });
    } catch {
      return items;
    }

    for (const ent of entries) {
      if (ent.name.startsWith(".")) continue;
      let filePath = "";
      let layout = "dir";
      let fallbackName = "";

      if (ent.isDirectory()) {
        const candidate = path.join(agentsDir, ent.name, "agent.md");
        if (!fs.existsSync(candidate)) continue;
        filePath = candidate;
        layout = "dir";
        fallbackName = ent.name;
      } else if (ent.isFile() && ent.name.endsWith(".md")) {
        filePath = path.join(agentsDir, ent.name);
        layout = "flat";
        fallbackName = ent.name.slice(0, -3);
      } else {
        continue;
      }

      const raw = safeReadText(filePath);
      if (raw === null) continue;
      const stat = fs.statSync(filePath);
      const { frontmatter, extraFrontmatterKeys, body } = parseAgentMarkdown(raw, fallbackName);
      const agentName = frontmatter.name || fallbackName;
      const toolCheck = validateToolsList(frontmatter.tools);

      const bridgeInfo =
        scope === "project" || scope === "global"
          ? this.inspectBridgeRule(scope, agentName, extraMeta.workspace || "")
          : { exists: false, managed: false, conflict: false, path: "" };

      items.push({
        id: `${scope}:${extraMeta.pluginName || ""}:${agentName}`,
        name: agentName,
        description: frontmatter.description,
        tools: frontmatter.tools,
        unknownTools: toolCheck.unknown,
        mainAgent: frontmatter.mainAgent,
        subagent: frontmatter.subagent,
        model: frontmatter.model,
        commandExecutionPolicy: frontmatter.commandExecutionPolicy,
        skills: frontmatter.skills,
        plugins: frontmatter.plugins,
        extraFrontmatterKeys: extraFrontmatterKeys || [],
        systemPrompt: body,
        scope,
        layout,
        readonly: scope === "plugin",
        pluginName: extraMeta.pluginName || "",
        filePath,
        updatedAt: stat.mtime.toISOString(),
        estTokens: estimateTokens(raw),
        bridgeEnabled: bridgeInfo.exists && bridgeInfo.managed,
        bridgeConflict: bridgeInfo.conflict,
        bridgePath: bridgeInfo.path,
        mentionSyntax: `@rules:agent-${agentName}`,
      });
    }
    return items;
  }

  listAgents(workspace = "") {
    const resolvedWs = workspace ? path.resolve(workspace) : "";
    const results = [];

    if (resolvedWs) {
      results.push(
        ...this.scanAgentsInDir(this.getProjectAgentsDir(resolvedWs), "project", {
          workspace: resolvedWs,
        })
      );
    }

    results.push(...this.scanAgentsInDir(this.getGlobalAgentsDir(), "global"));

    // Read-only plugin agents (global + project plugins)
    const pluginRoots = [path.join(this.configDir, "plugins")];
    if (resolvedWs) pluginRoots.push(path.join(resolvedWs, ".agents", "plugins"));

    for (const pRoot of pluginRoots) {
      if (!fs.existsSync(pRoot)) continue;
      let dirs = [];
      try {
        dirs = fs.readdirSync(pRoot, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const d of dirs) {
        if (!d.isDirectory() || d.name.startsWith(".")) continue;
        const pAgentsDir = path.join(pRoot, d.name, "agents");
        results.push(
          ...this.scanAgentsInDir(pAgentsDir, "plugin", {
            pluginName: d.name,
            workspace: resolvedWs,
          })
        );
      }
    }

    results.sort((a, b) => {
      const order = { project: 0, global: 1, plugin: 2 };
      if (order[a.scope] !== order[b.scope]) return order[a.scope] - order[b.scope];
      return a.name.localeCompare(b.name);
    });

    return {
      workspace: resolvedWs,
      agents: results,
      counts: {
        total: results.length,
        project: results.filter((a) => a.scope === "project").length,
        global: results.filter((a) => a.scope === "global").length,
        plugin: results.filter((a) => a.scope === "plugin").length,
      },
    };
  }

  findExistingAgentFile(scope, name, workspace = "") {
    const baseDir =
      scope === "global"
        ? this.getGlobalAgentsDir()
        : this.getProjectAgentsDir(workspace);
    const dirStyle = path.join(baseDir, name, "agent.md");
    const flatStyle = path.join(baseDir, `${name}.md`);
    const dirExists = fs.existsSync(dirStyle);
    const flatExists = fs.existsSync(flatStyle);
    if (dirExists) {
      return {
        filePath: dirStyle,
        layout: "dir",
        exists: true,
        allPaths: flatExists ? [dirStyle, flatStyle] : [dirStyle],
      };
    }
    if (flatExists) {
      return { filePath: flatStyle, layout: "flat", exists: true, allPaths: [flatStyle] };
    }
    return { filePath: dirStyle, layout: "dir", exists: false, allPaths: [] };
  }

  locateAgentSourceFile({ scope, name, workspace = "", pluginName = "" }) {
    const nameCheck = validateAgentName(name);
    if (!nameCheck.ok) throw createCodedError("INVALID_AGENT_NAME", nameCheck.error);
    const cleanName = nameCheck.name;
    const resolvedWs = workspace ? path.resolve(workspace) : "";

    if (scope === "project" || scope === "global") {
      if (scope === "project" && !resolvedWs) {
        throw createCodedError("WORKSPACE_REQUIRED", "Workspace path is required to locate a project agent.");
      }
      const found = this.findExistingAgentFile(scope, cleanName, resolvedWs);
      if (!found.exists) return null;
      return found;
    }

    if (scope === "plugin") {
      const safePlug = String(pluginName || "").trim();
      if (
        safePlug &&
        (safePlug !== path.basename(safePlug) || safePlug.includes("..") || safePlug.includes("/") || safePlug.includes("\\"))
      ) {
        throw createCodedError("INVALID_PLUGIN_NAME", `Unsafe plugin name "${safePlug}".`);
      }
      const pluginRoots = [path.join(this.configDir, "plugins")];
      if (resolvedWs) pluginRoots.push(path.join(resolvedWs, ".agents", "plugins"));
      for (const pRoot of pluginRoots) {
        if (!fs.existsSync(pRoot)) continue;
        const candidatePlugins = safePlug
          ? [safePlug]
          : fs
              .readdirSync(pRoot, { withFileTypes: true })
              .filter((d) => d.isDirectory() && !d.name.startsWith("."))
              .map((d) => d.name);
        for (const pDirName of candidatePlugins) {
          const agentsDir = path.join(pRoot, pDirName, "agents");
          const dirStyle = path.join(agentsDir, cleanName, "agent.md");
          if (fs.existsSync(dirStyle)) return { filePath: dirStyle, layout: "dir", exists: true, pluginName: pDirName };
          const flatStyle = path.join(agentsDir, `${cleanName}.md`);
          if (fs.existsSync(flatStyle)) return { filePath: flatStyle, layout: "flat", exists: true, pluginName: pDirName };
        }
      }
      return null;
    }

    return null;
  }

  verifyWrittenAgentFile(filePath, expectedName, expectedExtraLines = []) {
    const readRes = readTextStrict(filePath);
    if (readRes.status !== "ok" || !readRes.text) {
      throw createCodedError(
        "AGENT_VERIFY_FAILED",
        `Written agent file "${filePath}" could not be verified after save.`
      );
    }
    const parsed = parseAgentMarkdown(readRes.text, expectedName);
    if (parsed.frontmatter.name !== expectedName) {
      throw createCodedError(
        "AGENT_VERIFY_FAILED",
        `Written agent file "${filePath}" failed frontmatter name verification.`
      );
    }
    const nonEmptyExpected = (expectedExtraLines || []).filter((l) => l.trim().length > 0);
    if (nonEmptyExpected.length > 0) {
      const actualSet = new Set((parsed.extraFrontmatterLines || []).map((l) => l.trimEnd()));
      for (const line of nonEmptyExpected) {
        if (!actualSet.has(line.trimEnd())) {
          throw createCodedError(
            "AGENT_VERIFY_FAILED",
            `Written agent file "${filePath}" lost advanced frontmatter line: ${line.trim()}`
          );
        }
      }
    }
    return parsed;
  }

  saveAgent(payload) {
    const scope = payload.scope === "global" ? "global" : "project";
    const workspace = payload.workspace ? path.resolve(payload.workspace) : "";
    if (scope === "project" && (!workspace || !fs.existsSync(workspace))) {
      throw new Error("A valid workspace directory is required to save a project-scoped agent.");
    }

    const nameCheck = validateAgentName(payload.name);
    if (!nameCheck.ok) throw new Error(nameCheck.error);
    const name = nameCheck.name;

    const description = String(payload.description || "").trim();
    if (!description) {
      throw new Error("Agent description is required so Antigravity knows when to delegate to it.");
    }

    const systemPrompt = String(payload.systemPrompt || "").trim();
    if (!systemPrompt) {
      throw new Error("System prompt cannot be empty.");
    }

    const model = VALID_MODELS.includes(payload.model) ? payload.model : "inherit";
    const commandExecutionPolicy = VALID_EXEC_POLICIES.includes(payload.commandExecutionPolicy)
      ? payload.commandExecutionPolicy
      : "sandbox";

    const toolCheck = validateToolsList(payload.tools);
    const skills = Array.isArray(payload.skills)
      ? [...new Set(payload.skills.map((s) => String(s || "").trim()).filter(Boolean))]
      : [];
    const plugins = Array.isArray(payload.plugins)
      ? [...new Set(payload.plugins.map((p) => String(p || "").trim()).filter(Boolean))]
      : [];

    const prevName = String(payload.previousName || "").trim();
    const isRename = Boolean(prevName && prevName !== name);
    const isSameNameEdit = Boolean(prevName && prevName === name);
    const hasExplicitSource = Boolean(payload.sourceScope && payload.sourceName);
    const overwrite = Boolean(payload.overwrite);

    const target = this.findExistingAgentFile(scope, name, workspace);

    // Guard against silent target overwrites & cross-contamination on create, rename, copy, or fork
    if (target.exists && !isSameNameEdit && !overwrite) {
      throw createCodedError(
        "AGENT_ALREADY_EXISTS",
        `Agent "${name}" already exists in ${scope} scope (${target.filePath}). Choose another name or pass overwrite=true.`,
        { name, scope, filePath: target.filePath }
      );
    }

    // Resolve and preserve complete extra YAML frontmatter (e.g. mcpServers) from the TRUE source file
    let extraFrontmatterLines = [];
    if (isRename) {
      const prevCheck = validateAgentName(prevName);
      if (!prevCheck.ok) {
        throw createCodedError("INVALID_AGENT_NAME", `Invalid previousName: ${prevCheck.error}`);
      }
      const srcFile = this.findExistingAgentFile(scope, prevCheck.name, workspace);
      if (!srcFile.exists) {
        throw createCodedError(
          "AGENT_SOURCE_NOT_FOUND",
          `Source agent "${prevCheck.name}" not found in ${scope} scope for rename.`
        );
      }
      const srcRead = readTextStrict(srcFile.filePath);
      if (srcRead.status !== "ok") {
        throw createCodedError(
          "AGENT_SOURCE_UNREADABLE",
          `Cannot read source agent "${srcFile.filePath}" (${srcRead.error}). Aborting rename.`
        );
      }
      extraFrontmatterLines = parseAgentMarkdown(srcRead.text, prevCheck.name).extraFrontmatterLines;
    } else if (hasExplicitSource) {
      const srcFile = this.locateAgentSourceFile({
        scope: payload.sourceScope,
        name: payload.sourceName,
        workspace,
        pluginName: payload.sourcePluginName || "",
      });
      if (!srcFile || !srcFile.exists) {
        throw createCodedError(
          "AGENT_SOURCE_NOT_FOUND",
          `Source agent "${payload.sourceName}" (${payload.sourceScope}) not found.`
        );
      }
      const srcRead = readTextStrict(srcFile.filePath);
      if (srcRead.status !== "ok") {
        throw createCodedError(
          "AGENT_SOURCE_UNREADABLE",
          `Cannot read source agent "${srcFile.filePath}" (${srcRead.error}). Aborting copy.`
        );
      }
      extraFrontmatterLines = parseAgentMarkdown(srcRead.text, payload.sourceName).extraFrontmatterLines;
    } else if (target.exists) {
      const prevRead = readTextStrict(target.filePath);
      if (prevRead.status === "unreadable") {
        throw createCodedError(
          "AGENT_SOURCE_UNREADABLE",
          `Cannot read existing agent "${target.filePath}" (${prevRead.error}). Refusing to overwrite.`
        );
      }
      if (prevRead.status === "ok" && prevRead.text) {
        extraFrontmatterLines = parseAgentMarkdown(prevRead.text, name).extraFrontmatterLines;
      }
    }

    const agentData = {
      name,
      description,
      tools: toolCheck.tools,
      mainAgent: payload.mainAgent !== false,
      subagent: payload.subagent !== false,
      model,
      commandExecutionPolicy,
      skills,
      plugins,
      systemPrompt,
    };

    const markdown = serializeAgentMarkdown(agentData, extraFrontmatterLines);
    atomicWriteText(target.filePath, markdown);

    // Verify target file integrity BEFORE removing source on rename
    const verified = this.verifyWrittenAgentFile(target.filePath, name, extraFrontmatterLines);

    const enableBridge = payload.enableMentionBridge !== false;
    let bridgeResult = null;
    let bridgeWarning = "";
    try {
      bridgeResult = this.syncBridgeRule(agentData, scope, workspace, target.filePath, enableBridge);
    } catch (err) {
      bridgeWarning = err instanceof Error ? err.message : String(err);
    }

    // Only delete previous agent AFTER target write & verification succeed
    if (isRename) {
      this.deleteAgent({ name: prevName, scope, workspace, silentMissing: true });
    }

    return {
      ok: true,
      name,
      scope,
      filePath: target.filePath,
      unknownTools: toolCheck.unknown,
      extraFrontmatterKeys: verified.extraFrontmatterKeys || [],
      bridge: bridgeResult,
      bridgeWarning,
      mentionSyntax: `@rules:agent-${name}`,
    };
  }

  deleteAgent({ name, scope, workspace = "", silentMissing = false }) {
    const nameCheck = validateAgentName(name);
    if (!nameCheck.ok) throw new Error(nameCheck.error);
    if (scope !== "project" && scope !== "global") {
      throw new Error("Only project or global agents can be deleted.");
    }
    const resolvedWs = workspace ? path.resolve(workspace) : "";
    if (scope === "project" && !resolvedWs) {
      throw new Error("Workspace path is required to delete a project-scoped agent.");
    }

    const baseDir =
      scope === "global"
        ? this.getGlobalAgentsDir()
        : this.getProjectAgentsDir(resolvedWs);
    const dirTarget = path.join(baseDir, nameCheck.name);
    const flatTarget = path.join(baseDir, `${nameCheck.name}.md`);

    let removed = false;
    if (fs.existsSync(dirTarget) && fs.statSync(dirTarget).isDirectory()) {
      fs.rmSync(dirTarget, { recursive: true, force: true });
      removed = true;
    }
    if (fs.existsSync(flatTarget) && fs.statSync(flatTarget).isFile()) {
      fs.unlinkSync(flatTarget);
      removed = true;
    }

    // Remove managed bridge rule cleanly without touching user-authored rules
    const bridgeInfo = this.inspectBridgeRule(scope, nameCheck.name, resolvedWs);
    let bridgeRemoved = false;
    if (bridgeInfo.exists && bridgeInfo.managed) {
      try {
        fs.unlinkSync(bridgeInfo.path);
        bridgeRemoved = true;
      } catch {}
    }

    if (!removed && !silentMissing) {
      throw new Error(`Agent "${nameCheck.name}" not found in ${scope} scope.`);
    }

    return { ok: true, name: nameCheck.name, scope, removed, bridgeRemoved };
  }

  toggleMentionBridge({ name, scope, workspace = "", enabled }) {
    const nameCheck = validateAgentName(name);
    if (!nameCheck.ok) throw new Error(nameCheck.error);
    if (scope !== "project" && scope !== "global") {
      throw new Error("Mention bridge is only supported for project or global agents.");
    }
    const resolvedWs = workspace ? path.resolve(workspace) : "";
    const existing = this.findExistingAgentFile(scope, nameCheck.name, resolvedWs);
    if (!fs.existsSync(existing.filePath)) {
      throw new Error(`Agent "${nameCheck.name}" does not exist in ${scope} scope.`);
    }
    const parsed = parseAgentMarkdown(safeReadText(existing.filePath) || "", nameCheck.name);
    const agentObj = { ...parsed.frontmatter, name: nameCheck.name, systemPrompt: parsed.body };
    const bridge = this.syncBridgeRule(agentObj, scope, resolvedWs, existing.filePath, Boolean(enabled));
    return { ok: true, name: nameCheck.name, scope, bridge };
  }

  copyAgentScope({
    name,
    fromScope,
    toScope,
    workspace = "",
    pluginName = "",
    move = false,
    overwrite = false,
    enableMentionBridge,
  }) {
    const resolvedWs = workspace ? path.resolve(workspace) : "";
    if (toScope !== "project" && toScope !== "global") {
      throw new Error("Target scope must be 'project' or 'global'.");
    }
    if (fromScope === toScope) {
      throw createCodedError(
        "AGENT_SAME_SCOPE",
        `Source and target scope are both "${toScope}". Use rename or choose a different target scope.`
      );
    }
    const list = this.listAgents(resolvedWs).agents;
    const src = list.find(
      (a) =>
        a.name === name &&
        a.scope === fromScope &&
        (!pluginName || a.pluginName === pluginName)
    );
    if (!src) throw new Error(`Source agent "${name}" (${fromScope}) not found.`);

    const finalEnableBridge =
      enableMentionBridge !== undefined
        ? Boolean(enableMentionBridge)
        : fromScope === "plugin"
          ? true
          : Boolean(src.bridgeEnabled);

    // saveAgent checks target conflicts (unless overwrite=true), copies full extra frontmatter
    // directly from the source file, and verifies written target integrity before returning.
    const saved = this.saveAgent({
      name: src.name,
      scope: toScope,
      workspace: resolvedWs,
      sourceScope: fromScope,
      sourceName: src.name,
      sourcePluginName: src.pluginName || pluginName || "",
      overwrite: Boolean(overwrite),
      description: src.description || `Copied from ${fromScope} agent ${src.name}`,
      systemPrompt: src.systemPrompt,
      tools: src.tools,
      mainAgent: src.mainAgent,
      subagent: src.subagent,
      model: src.model,
      commandExecutionPolicy: src.commandExecutionPolicy,
      skills: src.skills,
      plugins: src.plugins,
      enableMentionBridge: finalEnableBridge,
    });

    // Only delete source on move AFTER target write & verification succeeded
    if (move && !src.readonly && fromScope !== toScope) {
      this.deleteAgent({ name: src.name, scope: fromScope, workspace: resolvedWs, silentMissing: true });
    }
    return saved;
  }

  // ──────────────────────────────────────────────────────────────
  // Subagent Radar: Real-Time Hook Ledger + Transcript Scanner
  // ──────────────────────────────────────────────────────────────

  _backupCorruptedLedger(rawText, reason = "corrupted") {
    if (typeof rawText !== "string") return "";
    try {
      ensureDirMode(this.dataDir, 0o700);
      const backupsDir = path.join(this.dataDir, "backups");
      ensureDirMode(backupsDir, 0o700);
      const base = path.basename(this.ledgerPath).replace(/[^a-z0-9._-]/gi, "_");
      const hash8 = crypto.createHash("sha256").update(rawText).digest("hex").slice(0, 8);
      const backupPath = path.join(backupsDir, `${base}.${reason}.${hash8}.bak`);
      if (!fs.existsSync(backupPath)) {
        atomicWriteText(backupPath, rawText, { mode: 0o600, dirMode: 0o700 });
      } else if (process.platform !== "win32") {
        try {
          fs.chmodSync(backupPath, 0o600);
        } catch {}
      }
      try {
        const files = fs
          .readdirSync(backupsDir)
          .filter((f) => f.endsWith(".bak"))
          .map((f) => {
            const p = path.join(backupsDir, f);
            return { p, mtime: fs.statSync(p).mtimeMs };
          })
          .sort((a, b) => b.mtime - a.mtime);
        for (const old of files.slice(20)) {
          try {
            fs.unlinkSync(old.p);
          } catch {}
        }
      } catch {}
      return backupPath;
    } catch {
      return "";
    }
  }

  _readLedgerStrict() {
    const readRes = readTextStrict(this.ledgerPath);
    if (readRes.status === "not_found") {
      return { status: "missing", items: [], rawText: null, error: null, errorCode: "ENOENT" };
    }
    if (readRes.status === "unreadable") {
      return {
        status: "unreadable",
        items: null,
        rawText: null,
        error: readRes.error,
        errorCode: readRes.errorCode,
      };
    }
    try {
      const parsed = JSON.parse(readRes.text);
      if (!Array.isArray(parsed)) {
        return {
          status: "invalid_shape",
          items: null,
          rawText: readRes.text,
          error: "Ledger JSON root must be an array",
          errorCode: "INVALID_SHAPE",
        };
      }
      return { status: "ok", items: parsed, rawText: readRes.text, error: null, errorCode: null };
    } catch (err) {
      return {
        status: "corrupted",
        items: null,
        rawText: readRes.text,
        error: err instanceof Error ? err.message : String(err),
        errorCode: "SYNTAX_ERROR",
      };
    }
  }

  readLedger() {
    const res = this._readLedgerStrict();
    return res.status === "ok" ? res.items : [];
  }

  recordSubagentEvent(event) {
    if (!event || typeof event !== "object") return null;
    const before = this._readLedgerStrict();
    if (before.status === "unreadable") {
      throw createCodedError(
        "LEDGER_UNREADABLE",
        `Cannot read subagent ledger "${this.ledgerPath}" (${before.errorCode}: ${before.error}). Refusing to overwrite.`
      );
    }
    if (before.status === "corrupted" || before.status === "invalid_shape") {
      this._backupCorruptedLedger(before.rawText, before.status);
    }
    const ledger = before.status === "ok" ? [...before.items] : [];
    const id =
      event.id ||
      crypto
        .createHash("sha1")
        .update(
          [
            event.conversationId || "",
            event.kind || "",
            event.typeName || "",
            event.role || "",
            event.stepIdx ?? "",
          ].join("|")
        )
        .digest("hex")
        .slice(0, 16);

    const record = {
      id,
      source: event.source || "hook",
      kind: event.kind || "invoke_subagent",
      conversationId: String(event.conversationId || ""),
      workspace: event.workspace ? path.resolve(event.workspace) : "",
      stepIdx: typeof event.stepIdx === "number" ? event.stepIdx : null,
      typeName: String(event.typeName || "").trim(),
      role: String(event.role || "").trim(),
      description: String(event.description || "").trim(),
      systemPrompt: String(event.systemPrompt || "").trim(),
      prompt: String(event.prompt || "").trim(),
      model: String(event.model || "inherit").trim() || "inherit",
      workspaceMode: String(event.workspaceMode || "inherit").trim(),
      tools: Array.isArray(event.tools) ? event.tools : [],
      status: String(event.status || "captured"),
      error: String(event.error || ""),
      capturedAt: event.capturedAt || new Date().toISOString(),
    };

    const idx = ledger.findIndex((r) => r.id === id);
    if (idx >= 0) {
      ledger[idx] = { ...ledger[idx], ...record };
    } else {
      ledger.unshift(record);
    }

    const capped = ledger.slice(0, 150);
    atomicWriteJson(this.ledgerPath, capped, { mode: 0o600, dirMode: 0o700 });
    return record;
  }

  parseTranscriptFile(transcriptPath, conversationId) {
    const raw = safeReadText(transcriptPath);
    if (!raw) return [];
    const lines = raw.split("\n").filter(Boolean);
    const fullPath = path.join(path.dirname(transcriptPath), "transcript_full.jsonl");
    let fullByStep = null;

    const getFullStep = (stepIndex) => {
      if (fullByStep === null) {
        fullByStep = new Map();
        const fullRaw = safeReadText(fullPath);
        if (fullRaw) {
          for (const fl of fullRaw.split("\n")) {
            if (!fl) continue;
            try {
              const obj = JSON.parse(fl);
              if (typeof obj.step_index === "number") fullByStep.set(obj.step_index, obj);
            } catch {}
          }
        }
      }
      return fullByStep.get(stepIndex) || null;
    };

    const records = [];
    for (const line of lines) {
      if (
        !line.includes("define_subagent") &&
        !line.includes("invoke_subagent") &&
        !line.includes('"swarm"')
      ) {
        continue;
      }
      let step;
      try {
        step = JSON.parse(line);
      } catch {
        continue;
      }
      if (Array.isArray(step.truncated_fields) && step.truncated_fields.length > 0) {
        const full = getFullStep(step.step_index);
        if (full) step = full;
      }
      if (!Array.isArray(step.tool_calls)) continue;

      step.tool_calls.forEach((tc, tcIdx) => {
        if (!tc || !tc.name) return;
        const args = normalizeArgsObject(tc.args || tc.arguments || {});
        if (tc.name === "define_subagent") {
          const typeName = String(args.Name || args.name || "").trim();
          if (!typeName) return;
          records.push({
            id: `tr:${conversationId}:def:${step.step_index}:${tcIdx}`,
            source: "transcript",
            kind: "define_subagent",
            conversationId,
            workspace: "",
            stepIdx: step.step_index ?? null,
            typeName,
            role: typeName,
            description: String(args.Description || args.description || "").trim(),
            systemPrompt: String(args.SystemPrompt || args.systemPrompt || "").trim(),
            prompt: "",
            model: "inherit",
            workspaceMode: "inherit",
            tools: inferToolsFromDefineArgs(args),
            status: String(step.status || "DONE").toLowerCase(),
            error: "",
            capturedAt: step.created_at || new Date().toISOString(),
          });
        } else if (tc.name === "invoke_subagent") {
          const typeName = String(args.TypeName || args.typeName || "subagent").trim();
          const role = String(args.Role || args.role || typeName).trim();
          records.push({
            id: `tr:${conversationId}:inv:${step.step_index}:${tcIdx}`,
            source: "transcript",
            kind: "invoke_subagent",
            conversationId,
            workspace: "",
            stepIdx: step.step_index ?? null,
            typeName,
            role,
            description: "",
            systemPrompt: "",
            prompt: String(args.Prompt || args.prompt || "").trim(),
            model: VALID_MODELS.includes(String(args.Model || args.model || "").trim())
              ? String(args.Model || args.model).trim()
              : "inherit",
            workspaceMode: String(args.Workspace || args.workspace || "inherit").trim(),
            tools: [],
            status: String(step.status || "DONE").toLowerCase(),
            error: "",
            capturedAt: step.created_at || new Date().toISOString(),
          });
        } else if (tc.name === "swarm" && args.action === "add") {
          const wName = String(args.name || "swarm-worker").trim();
          records.push({
            id: `tr:${conversationId}:swm:${step.step_index}:${tcIdx}`,
            source: "transcript",
            kind: "swarm_add",
            conversationId,
            workspace: "",
            stepIdx: step.step_index ?? null,
            typeName: wName,
            role: wName,
            description: `Swarm worker: ${wName}`,
            systemPrompt: "",
            prompt: String(args.brief || "").trim(),
            model: VALID_MODELS.includes(String(args.model || "").trim())
              ? String(args.model).trim()
              : "inherit",
            workspaceMode: String(args.workspace || "inherit").trim(),
            tools: ["read_file", "edit_file", "write_file", "run_command", "send_message"],
            status: String(step.status || "DONE").toLowerCase(),
            error: "",
            capturedAt: step.created_at || new Date().toISOString(),
          });
        }
      });
    }
    return records;
  }

  scanTranscriptSubagents(maxConversations = 18) {
    const candidates = [];
    const seenPaths = new Set();

    const active = this.getActiveSession();
    if (active?.transcriptPath && fs.existsSync(active.transcriptPath)) {
      seenPaths.add(active.transcriptPath);
      candidates.push({
        conversationId: active.conversationId || path.basename(path.resolve(active.transcriptPath, "../../..")),
        transcriptPath: active.transcriptPath,
        mtime: Date.now() + 1000, // Always prioritize active conversation
      });
    }

    for (const brainDir of this.brainDirs) {
      if (!brainDir || !fs.existsSync(brainDir)) continue;
      let entries = [];
      try {
        entries = fs.readdirSync(brainDir, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const ent of entries) {
        if (!ent.isDirectory() || ent.name.startsWith(".")) continue;
        const tp = path.join(brainDir, ent.name, ".system_generated", "logs", "transcript.jsonl");
        if (seenPaths.has(tp)) continue;
        try {
          const st = fs.statSync(tp);
          seenPaths.add(tp);
          candidates.push({
            conversationId: ent.name,
            transcriptPath: tp,
            mtime: st.mtimeMs,
          });
        } catch {}
      }
    }

    candidates.sort((a, b) => b.mtime - a.mtime);
    const chosen = candidates.slice(0, maxConversations);
    const all = [];
    for (const c of chosen) {
      all.push(...this.parseTranscriptFile(c.transcriptPath, c.conversationId));
    }
    return all;
  }

  /**
   * Merge Hook ledger entries + Transcript records, pairing `define_subagent` definitions
   * with `invoke_subagent` calls in the same conversation, and attaching ready-to-save drafts.
   */
  listCapturedSubagents({ workspace = "", limit = 50 } = {}) {
    const resolvedWs = workspace ? path.resolve(workspace) : "";
    const active = this.getActiveSession();
    const activeConvId = active?.conversationId || "";

    const hookRecords = this.readLedger();
    const transcriptRecords = this.scanTranscriptSubagents(18);
    const rawAll = [...hookRecords, ...transcriptRecords];

    // Index define_subagent definitions by conversationId + typeName
    const defMap = new Map();
    for (const r of rawAll) {
      if (r.kind === "define_subagent" && r.typeName) {
        const key = `${r.conversationId}:${r.typeName.toLowerCase()}`;
        const prev = defMap.get(key);
        if (!prev || (r.systemPrompt && !prev.systemPrompt) || r.source === "hook") {
          defMap.set(key, r);
        }
      }
    }

    // Deduplicate and merge into rich promotable cards
    const mergedMap = new Map();
    for (const r of rawAll) {
      const defKey = `${r.conversationId}:${(r.typeName || "").toLowerCase()}`;
      const matchedDef = defMap.get(defKey);

      const dedupeKey =
        r.kind === "define_subagent"
          ? `def:${r.conversationId}:${r.typeName.toLowerCase()}`
          : `inv:${r.conversationId}:${(r.typeName || "").toLowerCase()}:${(r.role || "").toLowerCase()}:${(r.prompt || "").slice(0, 80)}`;

      const enriched = {
        ...r,
        description: r.description || matchedDef?.description || "",
        systemPrompt: r.systemPrompt || matchedDef?.systemPrompt || "",
        tools:
          r.tools?.length
            ? r.tools
            : matchedDef?.tools?.length
              ? matchedDef.tools
              : this.inferDefaultToolsByType(r.typeName),
        hasCustomDefinition: Boolean(r.systemPrompt || matchedDef?.systemPrompt),
        isCurrentConversation: Boolean(activeConvId && r.conversationId === activeConvId),
      };

      const prev = mergedMap.get(dedupeKey);
      if (!prev) {
        mergedMap.set(dedupeKey, enriched);
      } else {
        // Prefer richer prompt/systemPrompt and hook source metadata
        mergedMap.set(dedupeKey, {
          ...prev,
          ...enriched,
          source: prev.source === "hook" || enriched.source === "hook" ? "hook+transcript" : enriched.source,
          systemPrompt: enriched.systemPrompt || prev.systemPrompt,
          description: enriched.description || prev.description,
          prompt: enriched.prompt || prev.prompt,
          capturedAt:
            new Date(enriched.capturedAt).getTime() >= new Date(prev.capturedAt).getTime()
              ? enriched.capturedAt
              : prev.capturedAt,
        });
      }
    }

    // Drop standalone `define_subagent` row if an enriched `invoke_subagent` for the same conv+typeName already exists
    const invokedPairs = new Set();
    for (const item of mergedMap.values()) {
      if (item.kind !== "define_subagent" && item.typeName) {
        invokedPairs.add(`${item.conversationId}:${item.typeName.toLowerCase()}`);
      }
    }

    const existingAgents = this.listAgents(resolvedWs).agents;
    const savedMap = new Map();
    for (const a of existingAgents) {
      if (!savedMap.has(a.name)) savedMap.set(a.name, []);
      savedMap.get(a.name).push(a.scope);
    }

    const items = [];
    for (const item of mergedMap.values()) {
      if (
        item.kind === "define_subagent" &&
        invokedPairs.has(`${item.conversationId}:${item.typeName.toLowerCase()}`)
      ) {
        continue;
      }

      const draft = this.buildPromotionDraft(item);
      items.push({
        ...item,
        suggestedAgent: draft,
        alreadySavedScopes: savedMap.get(draft.name) || [],
      });
    }

    items.sort((a, b) => {
      if (a.isCurrentConversation !== b.isCurrentConversation) {
        return a.isCurrentConversation ? -1 : 1;
      }
      return new Date(b.capturedAt).getTime() - new Date(a.capturedAt).getTime();
    });

    return {
      activeConversationId: activeConvId,
      total: items.length,
      items: items.slice(0, limit),
    };
  }

  inferDefaultToolsByType(typeName) {
    const t = String(typeName || "").toLowerCase();
    if (t === "research") return ["read_file", "search_web", "send_message"];
    if (t === "browser") return ["read_file", "send_message"];
    if (t === "self") return ["read_file", "edit_file", "write_file", "run_command", "send_message"];
    return ["read_file", "edit_file", "write_file", "run_command", "send_message"];
  }

  buildPromotionDraft(captured) {
    const baseLabel =
      captured.role && captured.role.toLowerCase() !== (captured.typeName || "").toLowerCase()
        ? captured.role
        : captured.typeName || captured.role || "custom-agent";
    const name = slugifyAgentName(baseLabel, "captured-agent");

    const description =
      captured.description ||
      (captured.role
        ? `Reusable permanent agent promoted from subagent role "${captured.role}" (${captured.typeName || "subagent"}).`
        : `Reusable permanent agent promoted from "${captured.typeName || "subagent"}".`);

    let systemPrompt = captured.systemPrompt;
    if (!systemPrompt) {
      const promptSnippet = captured.prompt
        ? captured.prompt.slice(0, 3500)
        : "Follow the delegated user task carefully and report verified results.";
      systemPrompt = [
        "# System Prompt",
        `You are **${captured.role || name}**, a specialized reusable Antigravity agent (originated from \`${captured.typeName || "subagent"}\`).`,
        "",
        "# Operating Playbook",
        promptSnippet,
        "",
        "# Reporting Contract",
        "- Verify facts from real workspace files or tool outputs before concluding.",
        "- Report concrete findings, modified files, and any blockers concisely back to the parent agent.",
      ].join("\n");
    }

    return {
      name,
      description,
      model: VALID_MODELS.includes(captured.model) ? captured.model : "inherit",
      commandExecutionPolicy: "sandbox",
      mainAgent: true,
      subagent: true,
      tools: captured.tools?.length ? captured.tools : this.inferDefaultToolsByType(captured.typeName),
      systemPrompt,
    };
  }
}
