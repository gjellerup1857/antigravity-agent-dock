/**
 * Shared UI utilities, i18n dictionary (zh-TW / en), form validation & prompt builders
 * for both Agent Dock Side Panel and Inline Chat Cards.
 */

export const AGENT_NAME_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export const I18N = {
  "zh-TW": {
    appName: "Agent Dock",
    langToggle: "EN",
    tabAgents: "永久 Agents",
    tabRadar: "子代理雷達",
    newAgent: "+ 新增 Agent",
    refresh: "重新整理",
    workspaceLabel: "專案工作區",
    workspaceGlobalOnly: "僅全域模式（未偵測到專案）",
    workspacePlaceholder: "輸入專案絕對路徑...",
    workspaceSwitch: "切換",
    filterAll: "全部",
    filterProject: "專案",
    filterGlobal: "全域",
    filterPlugin: "外掛",
    filterCurrentConv: "僅本對話",
    filterHasPrompt: "含自訂 Prompt",
    searchAgents: "搜尋 Agent 名稱、描述或工具...",
    searchRadar: "搜尋捕獲的子代理角色、類型或任務...",
    scopeProject: "專案級",
    scopeGlobal: "全域級",
    scopePlugin: "外掛唯讀",
    bridgeOn: "@rules 綠框已啟用",
    bridgeOff: "啟用 @rules 綠框",
    bridgeConflict: "規則檔衝突（非本外掛管理）",
    btnAttach: "📎 貼入輸入框",
    btnDispatch: "▶ 立即派工",
    btnEdit: "編輯",
    btnFork: "複製為自訂",
    btnCopyGlobal: "複製到全域",
    btnCopyProject: "複製到專案",
    btnDelete: "刪除",
    btnConfirmDelete: "確認刪除？",
    btnSavePermanent: "★ 一鍵收錄",
    btnEditPromote: "編輯並收錄",
    alreadySaved: "已收錄",
    currentConvBadge: "本對話",
    customDefBadge: "含完整定義",
    emptyAgents: "尚未建立任何永久 Agent。點擊右上角「+ 新增 Agent」，或在對話輸入 /new-agent、/save-agent 立刻建立！",
    emptyRadar: "目前尚未捕獲到子代理紀錄。每當對話中啟動子代理（define_subagent / invoke_subagent / swarm），Hook 與 Transcript 雷達會自動顯示於此，隨時可雙擊或右鍵收錄。",
    radarTip: "提示：雙擊或右鍵點擊任一張子代理卡片，可隨時將任何狀態的子代理收錄為永久 Agent。",
    modalCreateTitle: "建立永久 Agent",
    modalEditTitle: "編輯永久 Agent",
    modalPromoteTitle: "將子代理收錄為永久 Agent",
    modalDispatchTitle: "立即派工給 Agent",
    fieldTemplate: "快速套用範本",
    fieldName: "Agent 名稱（kebab-case）",
    fieldScope: "存放範圍",
    fieldDesc: "描述（主代理判斷何時委派的關鍵）",
    fieldModel: "預設模型",
    fieldPolicy: "命令執行策略",
    fieldRoles: "啟用身分",
    fieldMainAgent: "可作為主對話 Agent (mainAgent)",
    fieldSubagent: "可作為背景子代理 (subagent)",
    fieldTools: "允許工具白名單",
    fieldToolsHint: "僅選標準工具可避免 Antigravity 已知的子代理掛起問題",
    fieldExtraTools: "額外自訂工具（逗號分隔，可留空）",
    fieldSkills: "綁定 Skills 路徑（逗號分隔，選填）",
    fieldPrompt: "System Prompt（Markdown）",
    fieldBridge: "同步產生零常駐 Token 橋接規則（trigger: manual），輸入 @rules:agent-<name> 在原生綠框顯示清單",
    presetReviewer: "唯讀審查",
    presetResearcher: "研究探索",
    presetDeveloper: "全端開發",
    presetOrchestrator: "可再派工",
    presetMcp: "MCP 專員",
    btnCancel: "取消",
    btnSave: "儲存永久 Agent",
    btnSaving: "儲存中...",
    btnCopyMention: "複製 @rules 語法",
    btnSendDispatch: "送出派工",
    dispatchPlaceholder: "輸入要交辦給此 Agent 的具體任務說明...",
    unknownToolsWarn: "偵測到非內建工具名稱：{tools}。若名稱拼錯，Antigravity 子代理執行時可能卡住。",
    preservedYamlHint: "已偵測進階 YAML 欄位（{keys}），儲存、改名或複製時將完整保留。",
    savedBannerTitle: "已建立永久 Agent：{name}",
    savedMentionHint: "在對話框輸入 @rules:agent- 即可於原生選單看到並點選此 Agent！",
    toastSaved: "已儲存永久 Agent「{name}」",
    toastDeleted: "已刪除「{name}」",
    toastBridgeOn: "已啟用 @rules:agent-{name}（0 常駐 Token）",
    toastBridgeOff: "已關閉 @rules:agent-{name}",
    toastCopiedMention: "已複製 {syntax}",
    toastAttached: "已貼入輸入框上方 Context Pill，輸入任務即可委派給 {name}",
    toastDispatched: "已於目前對話派工給 {name}",
    toastGlobalNoChat: "全頁檢視無當前對話，已改為複製 {syntax}（在側邊欄模式可直貼輸入框）",
    toastCopiedScope: "已複製「{name}」至 {scope}",
    ctxSaveProject: "★ 收錄到目前專案 (.agents/agents/)",
    ctxSaveGlobal: "🌐 收錄到全域 (~/.gemini/config/agents/)",
    ctxEditPromote: "✏️ 展開微調後再收錄...",
    inlineCreateTitle: "對話內聯建立永久 Agent",
    inlineCaptureTitle: "收錄子代理為永久 Agent",
    inlineSwitchCreate: "新建表單",
    inlineSwitchCapture: "子代理收錄",
    nameInvalid: "名稱須為小寫英數與連字號（例如 sql-perf-auditor）",
    descRequired: "請填寫簡短描述",
    promptRequired: "System Prompt 不可為空",
    projectScopeNoWs: "目前未偵測到專案目錄，請改選全域級或先輸入專案路徑",
  },
  en: {
    appName: "Agent Dock",
    langToggle: "繁中",
    tabAgents: "Permanent Agents",
    tabRadar: "Subagent Radar",
    newAgent: "+ New Agent",
    refresh: "Refresh",
    workspaceLabel: "Workspace",
    workspaceGlobalOnly: "Global Only (no workspace detected)",
    workspacePlaceholder: "Enter absolute workspace path...",
    workspaceSwitch: "Switch",
    filterAll: "All",
    filterProject: "Project",
    filterGlobal: "Global",
    filterPlugin: "Plugin",
    filterCurrentConv: "This Chat",
    filterHasPrompt: "Custom Prompt",
    searchAgents: "Search agents by name, description, or tool...",
    searchRadar: "Search captured subagents by role, type, or prompt...",
    scopeProject: "Project",
    scopeGlobal: "Global",
    scopePlugin: "Plugin (RO)",
    bridgeOn: "@rules Bridge ON",
    bridgeOff: "Enable @rules Bridge",
    bridgeConflict: "Rule file conflict (unmanaged)",
    btnAttach: "📎 Attach Pill",
    btnDispatch: "▶ Dispatch",
    btnEdit: "Edit",
    btnFork: "Clone",
    btnCopyGlobal: "Copy to Global",
    btnCopyProject: "Copy to Project",
    btnDelete: "Delete",
    btnConfirmDelete: "Confirm?",
    btnSavePermanent: "★ Quick Save",
    btnEditPromote: "Edit & Save",
    alreadySaved: "Saved",
    currentConvBadge: "This Chat",
    customDefBadge: "Full Def",
    emptyAgents: "No permanent agents yet. Click '+ New Agent' or run /new-agent or /save-agent in chat.",
    emptyRadar: "No subagents captured yet. Whenever subagents run (define_subagent / invoke_subagent / swarm), they appear here in any state for double-click or right-click saving.",
    radarTip: "Tip: Double-click or right-click any subagent card to save it as a permanent agent in any state.",
    modalCreateTitle: "Create Permanent Agent",
    modalEditTitle: "Edit Permanent Agent",
    modalPromoteTitle: "Save Subagent as Permanent Agent",
    modalDispatchTitle: "Dispatch Task to Agent",
    fieldTemplate: "Quick Template",
    fieldName: "Agent Name (kebab-case)",
    fieldScope: "Scope",
    fieldDesc: "Description (used by planner to decide delegation)",
    fieldModel: "Model Tier",
    fieldPolicy: "Command Policy",
    fieldRoles: "Capabilities",
    fieldMainAgent: "Allow as primary agent (mainAgent)",
    fieldSubagent: "Allow as background subagent (subagent)",
    fieldTools: "Allowed Tools",
    fieldToolsHint: "Use validated built-in tool names to avoid Antigravity's subagent hang issue",
    fieldExtraTools: "Extra Custom Tools (comma-separated, optional)",
    fieldSkills: "Bound Skill Paths (comma-separated, optional)",
    fieldPrompt: "System Prompt (Markdown)",
    fieldBridge: "Sync zero-token trigger:manual rule so typing @rules:agent- lists this agent in the native @ popup",
    presetReviewer: "Reviewer",
    presetResearcher: "Researcher",
    presetDeveloper: "Developer",
    presetOrchestrator: "Orchestrator",
    presetMcp: "MCP Worker",
    btnCancel: "Cancel",
    btnSave: "Save Permanent Agent",
    btnSaving: "Saving...",
    btnCopyMention: "Copy @rules Syntax",
    btnSendDispatch: "Send Task",
    dispatchPlaceholder: "Describe the task to delegate to this agent...",
    unknownToolsWarn: "Unknown tool names detected: {tools}. Misspelled tools can hang subagent execution.",
    preservedYamlHint: "Advanced YAML fields detected ({keys}); they will be preserved intact on save, rename, or fork.",
    savedBannerTitle: "Permanent Agent Saved: {name}",
    savedMentionHint: "Type @rules:agent- in chat to pick this agent from the native @ menu!",
    toastSaved: "Saved permanent agent '{name}'",
    toastDeleted: "Deleted '{name}'",
    toastBridgeOn: "Enabled @rules:agent-{name} (0 always-on tokens)",
    toastBridgeOff: "Disabled @rules:agent-{name}",
    toastCopiedMention: "Copied {syntax}",
    toastAttached: "Attached context pill for {name} to your next message",
    toastDispatched: "Dispatched task to {name} in current chat",
    toastGlobalNoChat: "Global view has no chat thread; copied {syntax} instead (attach works in side panel)",
    toastCopiedScope: "Copied '{name}' to {scope}",
    ctxSaveProject: "★ Save to Project (.agents/agents/)",
    ctxSaveGlobal: "🌐 Save to Global (~/.gemini/config/agents/)",
    ctxEditPromote: "✏️ Review & Edit Before Saving...",
    inlineCreateTitle: "Create Permanent Agent in Chat",
    inlineCaptureTitle: "Capture Subagent as Permanent Agent",
    inlineSwitchCreate: "New Agent",
    inlineSwitchCapture: "Capture Subagent",
    nameInvalid: "Name must be lowercase kebab-case (e.g. sql-perf-auditor)",
    descRequired: "Description is required",
    promptRequired: "System prompt cannot be empty",
    projectScopeNoWs: "No workspace detected; choose Global scope or set a workspace path",
  },
};

export function createTranslator(initialLocale = "") {
  let lang = String(initialLocale || navigator.language || "zh-TW").toLowerCase().startsWith("zh")
    ? "zh-TW"
    : "en";
  return {
    getLang: () => lang,
    setLang: (next) => {
      lang = next === "en" ? "en" : "zh-TW";
    },
    toggle: () => {
      lang = lang === "zh-TW" ? "en" : "zh-TW";
      return lang;
    },
    t: (key, vars = {}) => {
      const table = I18N[lang] || I18N["zh-TW"];
      let str = table[key] ?? I18N["zh-TW"][key] ?? key;
      for (const [k, v] of Object.entries(vars)) {
        str = str.replaceAll(`{${k}}`, String(v ?? ""));
      }
      return str;
    },
  };
}

export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function formatRelativeTime(iso) {
  if (!iso) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (Number.isNaN(diffSec)) return "";
  if (diffSec < 60) return `${diffSec}s ago`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

export async function copyToClipboard(text) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {}
  }
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  try {
    document.execCommand("copy");
    return true;
  } catch {
    return false;
  } finally {
    ta.remove();
  }
}

export function buildAttachContextText(agent) {
  const tools = agent.tools?.length ? agent.tools.join(", ") : "inherited";
  return [
    `[Agent Dock] Selected permanent agent: \`${agent.name}\` (${agent.scope})`,
    `File: ${agent.filePath || "(custom agent)"}`,
    `Model: ${agent.model || "inherit"} | Policy: ${agent.commandExecutionPolicy || "sandbox"} | Tools: ${tools}`,
    "",
    "Delegate the user's message to this agent via `invoke_subagent` (TypeName: `" +
      agent.name +
      "`). If the current session has not yet reloaded this newly created agent file, call `define_subagent` using the system prompt below and then immediately call `invoke_subagent`.",
    "",
    "--- Agent System Prompt ---",
    agent.systemPrompt || `You are ${agent.name}.`,
  ].join("\n");
}

export function buildDispatchPrompt(agent, taskText) {
  return [
    `請委派給永久 Agent \`${agent.name}\`（${agent.bridgeEnabled ? `@rules:agent-${agent.name}` : agent.filePath}）執行以下任務：`,
    "",
    taskText.trim(),
    "",
    `（若當前對話尚未載入 \`${agent.name}\`，請先讀取 \`${agent.filePath}\` 以 \`define_subagent\` 載入再呼叫 \`invoke_subagent\`。）`,
  ].join("\n");
}

export function renderAgentFormHtml({ t, form, meta, hasWorkspace, compact = false, lockScope = false }) {
  const knownTools = meta?.knownTools || [];
  const knownSet = new Set(knownTools.map((x) => x.name));
  const selectedSet = new Set(form.tools || []);
  const extraTools = (form.tools || []).filter((x) => !knownSet.has(x));
  const nameClean = String(form.name || "").trim();
  const previewMention = `@rules:agent-${nameClean || "my-agent"}`;

  const templatesHtml = (meta?.templates || [])
    .map(
      (tpl) =>
        `<button type="button" class="pill-btn" data-form-template="${escapeHtml(tpl.id)}">${escapeHtml(tpl.label)}</button>`
    )
    .join("");

  const toolChipsHtml = knownTools
    .map(
      (tool) => `
        <button type="button" class="tool-chip ${selectedSet.has(tool.name) ? "selected" : ""}" data-form-tool="${escapeHtml(tool.name)}" title="${escapeHtml(tool.desc)}">
          ${escapeHtml(tool.label)}
        </button>`
    )
    .join("");

  const unknownWarnHtml = extraTools.length
    ? `<div class="form-warning">${escapeHtml(t("unknownToolsWarn", { tools: extraTools.join(", ") }))}</div>`
    : "";

  return `
    <div class="form-field full">
      <div class="form-label"><span>${escapeHtml(t("fieldTemplate"))}</span></div>
      <div class="filter-pills">${templatesHtml}</div>
    </div>

    <div class="form-grid">
      <div class="form-field">
        <label class="form-label" for="ad-name">
          <span>${escapeHtml(t("fieldName"))}</span>
        </label>
        <input id="ad-name" name="name" type="text" value="${escapeHtml(form.name || "")}" placeholder="e.g. sql-perf-auditor" autocomplete="off" />
        <span class="form-hint">${escapeHtml(previewMention)}</span>
      </div>

      <div class="form-field">
        <label class="form-label" for="ad-scope">${escapeHtml(t("fieldScope"))}</label>
        <select id="ad-scope" name="scope" ${lockScope ? "disabled" : ""}>
          <option value="project" ${form.scope === "project" ? "selected" : ""} ${!hasWorkspace ? "disabled" : ""}>${escapeHtml(t("scopeProject"))} (.agents/agents/)</option>
          <option value="global" ${form.scope === "global" || !hasWorkspace ? "selected" : ""}>${escapeHtml(t("scopeGlobal"))} (~/.gemini/config/agents/)</option>
        </select>
      </div>

      <div class="form-field full">
        <label class="form-label" for="ad-desc">${escapeHtml(t("fieldDesc"))}</label>
        <input id="ad-desc" name="description" type="text" value="${escapeHtml(form.description || "")}" placeholder="Specialized auditor for SQL queries and index design." />
      </div>

      <div class="form-field">
        <label class="form-label" for="ad-model">${escapeHtml(t("fieldModel"))}</label>
        <select id="ad-model" name="model">
          <option value="inherit" ${form.model === "inherit" ? "selected" : ""}>inherit</option>
          <option value="flash" ${form.model === "flash" ? "selected" : ""}>flash</option>
          <option value="pro" ${form.model === "pro" ? "selected" : ""}>pro</option>
        </select>
      </div>

      <div class="form-field">
        <label class="form-label" for="ad-policy">${escapeHtml(t("fieldPolicy"))}</label>
        <select id="ad-policy" name="commandExecutionPolicy">
          <option value="sandbox" ${form.commandExecutionPolicy === "sandbox" ? "selected" : ""}>sandbox</option>
          <option value="auto" ${form.commandExecutionPolicy === "auto" ? "selected" : ""}>auto</option>
          <option value="eager" ${form.commandExecutionPolicy === "eager" ? "selected" : ""}>eager</option>
          <option value="off" ${form.commandExecutionPolicy === "off" ? "selected" : ""}>off</option>
        </select>
      </div>
    </div>

    <div class="form-field full">
      <div class="form-label">
        <span>${escapeHtml(t("fieldTools"))}</span>
        <div class="filter-pills">
          <button type="button" class="pill-btn" data-tool-preset="reviewer">${escapeHtml(t("presetReviewer"))}</button>
          <button type="button" class="pill-btn" data-tool-preset="researcher">${escapeHtml(t("presetResearcher"))}</button>
          <button type="button" class="pill-btn" data-tool-preset="developer">${escapeHtml(t("presetDeveloper"))}</button>
          <button type="button" class="pill-btn" data-tool-preset="orchestrator">${escapeHtml(t("presetOrchestrator"))}</button>
          <button type="button" class="pill-btn" data-tool-preset="mcp_worker">${escapeHtml(t("presetMcp"))}</button>
        </div>
      </div>
      <div class="tool-chips">${toolChipsHtml}</div>
      <span class="form-hint">${escapeHtml(t("fieldToolsHint"))}</span>
      ${unknownWarnHtml}
    </div>

    ${
      compact
        ? ""
        : `
      <div class="form-grid">
        <div class="form-field">
          <label class="form-label" for="ad-extra-tools">${escapeHtml(t("fieldExtraTools"))}</label>
          <input id="ad-extra-tools" name="extraTools" type="text" value="${escapeHtml(extraTools.join(", "))}" placeholder="optional_tool" />
        </div>
        <div class="form-field">
          <label class="form-label" for="ad-skills">${escapeHtml(t("fieldSkills"))}</label>
          <input id="ad-skills" name="skills" type="text" value="${escapeHtml((form.skills || []).join(", "))}" placeholder="skills/security-checklist" />
        </div>
      </div>
      <div class="form-grid">
        <label class="checkbox-row">
          <input type="checkbox" name="mainAgent" ${form.mainAgent !== false ? "checked" : ""} />
          <span>${escapeHtml(t("fieldMainAgent"))}</span>
        </label>
        <label class="checkbox-row">
          <input type="checkbox" name="subagent" ${form.subagent !== false ? "checked" : ""} />
          <span>${escapeHtml(t("fieldSubagent"))}</span>
        </label>
      </div>
    `
    }

    <div class="form-field full">
      <label class="form-label" for="ad-prompt">${escapeHtml(t("fieldPrompt"))}</label>
      <textarea id="ad-prompt" name="systemPrompt" rows="${compact ? 6 : 8}" placeholder="# System Prompt&#10;You are...">${escapeHtml(form.systemPrompt || "")}</textarea>
    </div>

    ${
      form.extraFrontmatterKeys?.length
        ? `<div class="banner">${escapeHtml(t("preservedYamlHint", { keys: form.extraFrontmatterKeys.join(", ") }))}</div>`
        : ""
    }

    <label class="checkbox-row">
      <input type="checkbox" name="enableMentionBridge" ${form.enableMentionBridge !== false ? "checked" : ""} />
      <span>${escapeHtml(t("fieldBridge"))}</span>
    </label>
  `;
}

export function validateFormData(form, hasWorkspace, t) {
  const name = String(form.name || "").trim();
  if (!AGENT_NAME_RE.test(name)) return t("nameInvalid");
  if (form.scope === "project" && !hasWorkspace) return t("projectScopeNoWs");
  if (!String(form.description || "").trim()) return t("descRequired");
  if (!String(form.systemPrompt || "").trim()) return t("promptRequired");
  return "";
}
