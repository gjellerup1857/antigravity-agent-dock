/**
 * Agent Dock Side Panel & Sidebar Full-Page MCP App UI
 * - Tab 1: Permanent Agents (project / global / plugin) with @rules:agent- toggle,
 *          one-click Context Pill attach, direct dispatch, edit, scope copy, delete
 * - Tab 2: Subagent Radar (Hook + Transcript live/recent capture) supporting
 *          quick save, double-click promote, and right-click context menu saving
 */

import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from "@modelcontextprotocol/ext-apps";
import {
  buildAttachContextText,
  buildDispatchPrompt,
  copyToClipboard,
  createTranslator,
  escapeHtml,
  formatRelativeTime,
  renderAgentFormHtml,
  validateFormData,
} from "./shared.js";

const app = new App({ name: "Agent Dock", version: "1.0.0" }, {});
const i18n = createTranslator();
const root = document.getElementById("root");

const state = {
  loaded: false,
  busy: false,
  workspace: "",
  recentWorkspaces: [],
  agents: [],
  counts: { total: 0, project: 0, global: 0, plugin: 0 },
  radar: [],
  activeConvId: "",
  meta: { knownTools: [], toolPresets: {}, templates: [] },
  tab: "agents",
  scopeFilter: "all",
  radarFilter: "all",
  search: "",
  confirmDeleteKey: "",
  modal: null, // { mode: 'create'|'edit'|'promote'|'dispatch', form, agent, error, saving }
  ctxMenu: null, // { x, y, radarItem }
  toast: null,
};

let toastTimer = null;

function showToast(msg, isError = false) {
  state.toast = { msg, isError };
  render();
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    state.toast = null;
    render();
  }, 3400);
}

function applyBootstrap(sc) {
  if (!sc || sc.ok === false) return;
  state.loaded = true;
  state.workspace = sc.workspace || "";
  state.recentWorkspaces = sc.recentWorkspaces || [];
  state.agents = sc.agentsData?.agents || [];
  state.counts = sc.agentsData?.counts || { total: 0, project: 0, global: 0, plugin: 0 };
  state.radar = sc.radarData?.items || [];
  state.activeConvId = sc.radarData?.activeConversationId || "";
  if (sc.meta) state.meta = sc.meta;
  if (sc.initialTab === "radar" || sc.initialTab === "agents") {
    state.tab = sc.initialTab;
  }
}

async function callServer(name, args = {}) {
  const res = await app.callServerTool({ name, arguments: args });
  const sc = res?.structuredContent;
  if (res?.isError || sc?.ok === false) {
    throw new Error(sc?.error || res?.content?.[0]?.text || `Tool ${name} failed`);
  }
  return sc;
}

async function refreshState(targetWorkspace = state.workspace) {
  state.busy = true;
  render();
  try {
    const sc = await callServer("ad_get_state", { workspace: targetWorkspace || "" });
    applyBootstrap(sc);
  } catch (err) {
    showToast(err.message, true);
  } finally {
    state.busy = false;
    render();
  }
}

function getHostCaps() {
  const caps = app.getHostCapabilities() || {};
  return {
    canMessage: Boolean(caps.message),
    canAttach: Boolean(caps.updateModelContext),
  };
}

function openCreateModal(prefill = null, mode = "create") {
  const hasWs = Boolean(state.workspace);
  state.modal = {
    mode,
    saving: false,
    error: "",
    form: {
      name: prefill?.name || "",
      previousName: mode === "edit" ? prefill?.name || "" : "",
      sourceScope: prefill?.sourceScope || "",
      sourceName: prefill?.sourceName || "",
      sourcePluginName: prefill?.sourcePluginName || "",
      extraFrontmatterKeys: Array.isArray(prefill?.extraFrontmatterKeys) ? [...prefill.extraFrontmatterKeys] : [],
      scope: prefill?.scope || (hasWs ? "project" : "global"),
      description: prefill?.description || "",
      model: prefill?.model || "inherit",
      commandExecutionPolicy: prefill?.commandExecutionPolicy || "sandbox",
      mainAgent: prefill?.mainAgent !== false,
      subagent: prefill?.subagent !== false,
      tools: Array.isArray(prefill?.tools) ? [...prefill.tools] : ["read_file", "send_message"],
      skills: Array.isArray(prefill?.skills) ? [...prefill.skills] : [],
      plugins: Array.isArray(prefill?.plugins) ? [...prefill.plugins] : [],
      systemPrompt: prefill?.systemPrompt || "",
      enableMentionBridge: prefill?.bridgeEnabled !== undefined ? prefill.bridgeEnabled : true,
    },
  };
  render();
}

function openDispatchModal(agent) {
  state.modal = {
    mode: "dispatch",
    agent,
    taskText: "",
    saving: false,
    error: "",
  };
  render();
}

function readFormFromDom() {
  if (!state.modal || !state.modal.form) return;
  const f = state.modal.form;
  const modalEl = root.querySelector(".modal-panel");
  if (!modalEl) return;
  const val = (sel) => modalEl.querySelector(sel)?.value;
  const checked = (sel) => modalEl.querySelector(sel)?.checked;
  if (val('[name="name"]') !== undefined) f.name = val('[name="name"]');
  if (val('[name="scope"]') !== undefined) f.scope = val('[name="scope"]');
  if (val('[name="description"]') !== undefined) f.description = val('[name="description"]');
  if (val('[name="model"]') !== undefined) f.model = val('[name="model"]');
  if (val('[name="commandExecutionPolicy"]') !== undefined) {
    f.commandExecutionPolicy = val('[name="commandExecutionPolicy"]');
  }
  if (val('[name="systemPrompt"]') !== undefined) f.systemPrompt = val('[name="systemPrompt"]');
  if (checked('[name="mainAgent"]') !== undefined) f.mainAgent = checked('[name="mainAgent"]');
  if (checked('[name="subagent"]') !== undefined) f.subagent = checked('[name="subagent"]');
  if (checked('[name="enableMentionBridge"]') !== undefined) {
    f.enableMentionBridge = checked('[name="enableMentionBridge"]');
  }
  const skillsStr = val('[name="skills"]');
  if (skillsStr !== undefined) {
    f.skills = skillsStr.split(",").map((s) => s.trim()).filter(Boolean);
  }
  const extraStr = val('[name="extraTools"]');
  if (extraStr !== undefined) {
    const knownSet = new Set((state.meta.knownTools || []).map((x) => x.name));
    const baseKnown = (f.tools || []).filter((x) => knownSet.has(x));
    const extras = extraStr.split(",").map((s) => s.trim()).filter(Boolean);
    f.tools = [...new Set([...baseKnown, ...extras])];
  }
}

async function handleSaveModal() {
  readFormFromDom();
  const f = state.modal.form;
  const err = validateFormData(f, Boolean(state.workspace), i18n.t);
  if (err) {
    state.modal.error = err;
    render();
    return;
  }
  state.modal.saving = true;
  state.modal.error = "";
  render();
  try {
    const payload = {
      name: f.name.trim(),
      scope: f.scope,
      description: f.description.trim(),
      systemPrompt: f.systemPrompt.trim(),
      model: f.model,
      commandExecutionPolicy: f.commandExecutionPolicy,
      mainAgent: f.mainAgent,
      subagent: f.subagent,
      tools: f.tools,
      skills: f.skills,
      plugins: f.plugins,
      enableMentionBridge: f.enableMentionBridge,
      workspace: state.workspace,
    };
    if (f.previousName) payload.previousName = f.previousName;
    if (f.sourceScope && f.sourceName) {
      payload.sourceScope = f.sourceScope;
      payload.sourceName = f.sourceName;
      if (f.sourcePluginName) payload.sourcePluginName = f.sourcePluginName;
    }
    const res = await callServer("ad_save_agent", payload);
    if (res.state) applyBootstrap(res.state);
    state.modal = null;
    state.tab = "agents";
    showToast(i18n.t("toastSaved", { name: res.name }));
  } catch (e) {
    state.modal.saving = false;
    state.modal.error = e.message;
    render();
  }
}

async function quickPromoteRadar(item, targetScope) {
  const scope = targetScope || (state.workspace ? "project" : "global");
  if (scope === "project" && !state.workspace) {
    showToast(i18n.t("projectScopeNoWs"), true);
    return;
  }
  const draft = item.suggestedAgent;
  try {
    const res = await callServer("ad_save_agent", {
      ...draft,
      scope,
      workspace: state.workspace,
      enableMentionBridge: true,
    });
    if (res.state) applyBootstrap(res.state);
    showToast(i18n.t("toastSaved", { name: res.name }));
  } catch (err) {
    showToast(err.message, true);
  }
}

async function handleAttachAgent(agent) {
  const caps = getHostCaps();
  if (!caps.canAttach) {
    await copyToClipboard(agent.mentionSyntax);
    showToast(i18n.t("toastGlobalNoChat", { syntax: agent.mentionSyntax }));
    return;
  }
  try {
    await app.updateModelContext({
      content: [{ type: "text", text: buildAttachContextText(agent) }],
    });
    showToast(i18n.t("toastAttached", { name: agent.name }));
  } catch (err) {
    showToast(err.message, true);
  }
}

async function handleDispatchSubmit() {
  const modalEl = root.querySelector(".modal-panel");
  const text = modalEl?.querySelector('[name="dispatchTask"]')?.value?.trim() || "";
  if (!text) return;
  const agent = state.modal.agent;
  const caps = getHostCaps();
  if (!caps.canMessage) {
    const prompt = buildDispatchPrompt(agent, text);
    await copyToClipboard(prompt);
    state.modal = null;
    showToast(i18n.t("toastGlobalNoChat", { syntax: agent.mentionSyntax }));
    return;
  }
  state.modal.saving = true;
  render();
  try {
    const res = await app.sendMessage({
      role: "user",
      content: [{ type: "text", text: buildDispatchPrompt(agent, text) }],
    });
    if (res?.isError) throw new Error("Message rejected by host.");
    state.modal = null;
    showToast(i18n.t("toastDispatched", { name: agent.name }));
  } catch (err) {
    state.modal.saving = false;
    state.modal.error = err.message;
    render();
  }
}

function getFilteredAgents() {
  const q = state.search.trim().toLowerCase();
  return state.agents.filter((a) => {
    if (state.scopeFilter !== "all" && a.scope !== state.scopeFilter) return false;
    if (!q) return true;
    const hay = `${a.name} ${a.description} ${(a.tools || []).join(" ")} ${a.pluginName || ""}`.toLowerCase();
    return hay.includes(q);
  });
}

function getFilteredRadar() {
  const q = state.search.trim().toLowerCase();
  return state.radar.filter((r) => {
    if (state.radarFilter === "current" && !r.isCurrentConversation) return false;
    if (state.radarFilter === "custom" && !r.hasCustomDefinition) return false;
    if (!q) return true;
    const hay = `${r.typeName} ${r.role} ${r.description} ${r.prompt} ${r.systemPrompt}`.toLowerCase();
    return hay.includes(q);
  });
}

function renderAgentsList(t) {
  const list = getFilteredAgents();
  const caps = getHostCaps();
  if (!list.length) {
    return `<div class="empty-state">${escapeHtml(t("emptyAgents"))}</div>`;
  }

  return list
    .map((a) => {
      const scopeBadge =
        a.scope === "project"
          ? `<span class="badge badge-project">${escapeHtml(t("scopeProject"))}</span>`
          : a.scope === "global"
            ? `<span class="badge badge-global">${escapeHtml(t("scopeGlobal"))}</span>`
            : `<span class="badge badge-plugin">${escapeHtml(t("scopePlugin"))}${a.pluginName ? ` · ${escapeHtml(a.pluginName)}` : ""}</span>`;

      const bridgeBtn = a.readonly
        ? ""
        : a.bridgeConflict
          ? `<span class="badge badge-warning">${escapeHtml(t("bridgeConflict"))}</span>`
          : a.bridgeEnabled
            ? `<button type="button" class="mention-chip" data-action="copy-mention" data-id="${escapeHtml(a.id)}" title="Click to copy">${escapeHtml(a.mentionSyntax)}</button>
               <button type="button" class="btn btn-xs" data-action="toggle-bridge" data-id="${escapeHtml(a.id)}" data-next="false">${escapeHtml(t("bridgeOn"))}</button>`
            : `<button type="button" class="btn btn-xs" data-action="toggle-bridge" data-id="${escapeHtml(a.id)}" data-next="true">${escapeHtml(t("bridgeOff"))}</button>`;

      const warnTools = a.unknownTools?.length
        ? `<span class="badge badge-warning" title="${escapeHtml(a.unknownTools.join(", "))}">⚠ ${escapeHtml(a.unknownTools.length)} unknown tool</span>`
        : "";

      const copyScopeBtn =
        a.scope === "project"
          ? `<button type="button" class="btn btn-xs" data-action="copy-scope" data-id="${escapeHtml(a.id)}" data-target="global">${escapeHtml(t("btnCopyGlobal"))}</button>`
          : a.scope === "global" && state.workspace
            ? `<button type="button" class="btn btn-xs" data-action="copy-scope" data-id="${escapeHtml(a.id)}" data-target="project">${escapeHtml(t("btnCopyProject"))}</button>`
            : "";

      const delBtn = a.readonly
        ? ""
        : `<button type="button" class="btn btn-xs btn-danger" data-action="delete" data-id="${escapeHtml(a.id)}">${escapeHtml(
            state.confirmDeleteKey === a.id ? t("btnConfirmDelete") : t("btnDelete")
          )}</button>`;

      return `
        <article class="card" data-agent-id="${escapeHtml(a.id)}">
          <div class="card-head">
            <div class="card-title-row">
              <span class="card-title">${escapeHtml(a.name)}</span>
              ${scopeBadge}
              <span class="badge badge-mono">${escapeHtml(a.model)}</span>
              <span class="badge badge-mono">${escapeHtml(a.commandExecutionPolicy)}</span>
              ${warnTools}
            </div>
            <span class="badge badge-mono">~${escapeHtml(a.estTokens)} tok</span>
          </div>
          <p class="card-desc">${escapeHtml(a.description || "(no description)")}</p>
          <div class="card-meta">
            <span>Tools: ${escapeHtml((a.tools || []).join(", ") || "default")}</span>
            ${bridgeBtn}
          </div>
          <div class="card-actions">
            <button type="button" class="btn btn-primary btn-xs" data-action="attach" data-id="${escapeHtml(a.id)}">${escapeHtml(t("btnAttach"))}</button>
            ${
              caps.canMessage
                ? `<button type="button" class="btn btn-xs" data-action="dispatch" data-id="${escapeHtml(a.id)}">${escapeHtml(t("btnDispatch"))}</button>`
                : ""
            }
            ${
              a.readonly
                ? `<button type="button" class="btn btn-xs" data-action="fork" data-id="${escapeHtml(a.id)}">${escapeHtml(t("btnFork"))}</button>`
                : `<button type="button" class="btn btn-xs" data-action="edit" data-id="${escapeHtml(a.id)}">${escapeHtml(t("btnEdit"))}</button>`
            }
            ${copyScopeBtn}
            ${delBtn}
          </div>
        </article>
      `;
    })
    .join("");
}

function renderRadarList(t) {
  const list = getFilteredRadar();
  if (!list.length) {
    return `<div class="empty-state">${escapeHtml(t("emptyRadar"))}</div>`;
  }

  return `
    <div class="banner">${escapeHtml(t("radarTip"))}</div>
    ${list
      .map((item) => {
        const previewText = item.systemPrompt || item.prompt || "(no prompt text)";
        const savedBadge = item.alreadySavedScopes?.length
          ? `<span class="badge badge-success">${escapeHtml(t("alreadySaved"))} (${escapeHtml(item.alreadySavedScopes.join("/") )})</span>`
          : "";

        return `
          <article class="card" data-radar-id="${escapeHtml(item.id)}" title="${escapeHtml(t("radarTip"))}">
            <div class="card-head">
              <div class="card-title-row">
                <span class="card-title">${escapeHtml(item.role || item.typeName)}</span>
                <span class="badge badge-mono">${escapeHtml(item.typeName)}</span>
                ${item.isCurrentConversation ? `<span class="badge badge-project">${escapeHtml(t("currentConvBadge"))}</span>` : ""}
                ${item.hasCustomDefinition ? `<span class="badge badge-success">${escapeHtml(t("customDefBadge"))}</span>` : ""}
                ${savedBadge}
              </div>
              <span class="badge badge-mono">${escapeHtml(item.source)} · ${escapeHtml(formatRelativeTime(item.capturedAt))}</span>
            </div>
            ${item.description ? `<p class="card-desc">${escapeHtml(item.description)}</p>` : ""}
            <div class="prompt-preview">${escapeHtml(previewText.slice(0, 420))}${previewText.length > 420 ? "…" : ""}</div>
            <div class="card-meta">
              <span>Model: ${escapeHtml(item.model)}</span>
              <span>·</span>
              <span>Status: ${escapeHtml(item.status)}</span>
              <span>·</span>
              <span>→ ${escapeHtml(item.suggestedAgent.name)}</span>
            </div>
            <div class="card-actions">
              <button type="button" class="btn btn-primary btn-xs" data-action="radar-quick-save" data-id="${escapeHtml(item.id)}">${escapeHtml(t("btnSavePermanent"))}</button>
              <button type="button" class="btn btn-xs" data-action="radar-edit-save" data-id="${escapeHtml(item.id)}">${escapeHtml(t("btnEditPromote"))}</button>
            </div>
          </article>
        `;
      })
      .join("")}
  `;
}

function renderModal(t) {
  if (!state.modal) return "";
  if (state.modal.mode === "dispatch") {
    const a = state.modal.agent;
    return `
      <div class="modal-backdrop" data-close-modal="1">
        <div class="modal-panel" role="dialog" aria-modal="true">
          <div class="modal-head">
            <span>${escapeHtml(t("modalDispatchTitle"))}：<code>${escapeHtml(a.name)}</code></span>
            <button type="button" class="btn btn-xs" data-close-modal="1">✕</button>
          </div>
          <div class="modal-body">
            <p class="card-desc">${escapeHtml(a.description)}</p>
            <textarea name="dispatchTask" rows="5" placeholder="${escapeHtml(t("dispatchPlaceholder"))}">${escapeHtml(state.modal.taskText || "")}</textarea>
            ${state.modal.error ? `<div class="form-error">${escapeHtml(state.modal.error)}</div>` : ""}
          </div>
          <div class="modal-foot">
            <button type="button" class="btn" data-close-modal="1">${escapeHtml(t("btnCancel"))}</button>
            <button type="button" class="btn btn-primary" data-action="submit-dispatch" ${state.modal.saving ? "disabled" : ""}>${escapeHtml(t("btnSendDispatch"))}</button>
          </div>
        </div>
      </div>
    `;
  }

  const titleKey =
    state.modal.mode === "edit"
      ? "modalEditTitle"
      : state.modal.mode === "promote"
        ? "modalPromoteTitle"
        : "modalCreateTitle";

  return `
    <div class="modal-backdrop" data-close-modal="1">
      <div class="modal-panel" role="dialog" aria-modal="true">
        <div class="modal-head">
          <span>${escapeHtml(t(titleKey))}</span>
          <button type="button" class="btn btn-xs" data-close-modal="1">✕</button>
        </div>
        <div class="modal-body">
          ${renderAgentFormHtml({
            t,
            form: state.modal.form,
            meta: state.meta,
            hasWorkspace: Boolean(state.workspace),
            compact: false,
            lockScope: state.modal.mode === "edit",
          })}
          ${state.modal.error ? `<div class="form-error">${escapeHtml(state.modal.error)}</div>` : ""}
        </div>
        <div class="modal-foot">
          <button type="button" class="btn" data-close-modal="1">${escapeHtml(t("btnCancel"))}</button>
          <button type="button" class="btn btn-primary" data-action="submit-agent" ${state.modal.saving ? "disabled" : ""}>
            ${escapeHtml(state.modal.saving ? t("btnSaving") : t("btnSave"))}
          </button>
        </div>
      </div>
    </div>
  `;
}

function renderContextMenu(t) {
  if (!state.ctxMenu) return "";
  const { x, y, radarItem } = state.ctxMenu;
  const safeX = Math.min(x, Math.max(12, window.innerWidth - 220));
  const safeY = Math.min(y, Math.max(12, window.innerHeight - 130));
  return `
    <div class="ctx-menu" style="left:${safeX}px;top:${safeY}px;">
      ${
        state.workspace
          ? `<button type="button" class="ctx-item" data-ctx-action="save-project" data-id="${escapeHtml(radarItem.id)}">${escapeHtml(t("ctxSaveProject"))}</button>`
          : ""
      }
      <button type="button" class="ctx-item" data-ctx-action="save-global" data-id="${escapeHtml(radarItem.id)}">${escapeHtml(t("ctxSaveGlobal"))}</button>
      <button type="button" class="ctx-item" data-ctx-action="edit-promote" data-id="${escapeHtml(radarItem.id)}">${escapeHtml(t("ctxEditPromote"))}</button>
    </div>
  `;
}

function render() {
  const t = i18n.t;
  const wsOptions = [
    `<option value="">${escapeHtml(t("workspaceGlobalOnly"))}</option>`,
    ...state.recentWorkspaces.map(
      (w) =>
        `<option value="${escapeHtml(w.path)}" ${w.path === state.workspace ? "selected" : ""}>${escapeHtml(w.name)} — ${escapeHtml(w.path)}</option>`
    ),
  ].join("");

  const filterBar =
    state.tab === "agents"
      ? `
        <div class="filter-pills">
          <button type="button" class="pill-btn ${state.scopeFilter === "all" ? "active" : ""}" data-scope-filter="all">${escapeHtml(t("filterAll"))} (${state.counts.total})</button>
          <button type="button" class="pill-btn ${state.scopeFilter === "project" ? "active" : ""}" data-scope-filter="project">${escapeHtml(t("filterProject"))} (${state.counts.project})</button>
          <button type="button" class="pill-btn ${state.scopeFilter === "global" ? "active" : ""}" data-scope-filter="global">${escapeHtml(t("filterGlobal"))} (${state.counts.global})</button>
          <button type="button" class="pill-btn ${state.scopeFilter === "plugin" ? "active" : ""}" data-scope-filter="plugin">${escapeHtml(t("filterPlugin"))} (${state.counts.plugin})</button>
        </div>
        <input type="search" class="search-input" data-search="1" value="${escapeHtml(state.search)}" placeholder="${escapeHtml(t("searchAgents"))}" />
      `
      : `
        <div class="filter-pills">
          <button type="button" class="pill-btn ${state.radarFilter === "all" ? "active" : ""}" data-radar-filter="all">${escapeHtml(t("filterAll"))}</button>
          <button type="button" class="pill-btn ${state.radarFilter === "current" ? "active" : ""}" data-radar-filter="current">${escapeHtml(t("filterCurrentConv"))}</button>
          <button type="button" class="pill-btn ${state.radarFilter === "custom" ? "active" : ""}" data-radar-filter="custom">${escapeHtml(t("filterHasPrompt"))}</button>
        </div>
        <input type="search" class="search-input" data-search="1" value="${escapeHtml(state.search)}" placeholder="${escapeHtml(t("searchRadar"))}" />
      `;

  root.innerHTML = `
    <header class="topbar">
      <div class="brand">
        <span class="brand-dot"></span>
        <span>${escapeHtml(t("appName"))}</span>
      </div>
      <div class="topbar-actions">
        <button type="button" class="btn btn-xs" data-action="toggle-lang">${escapeHtml(t("langToggle"))}</button>
        <button type="button" class="btn btn-xs" data-action="refresh" ${state.busy ? "disabled" : ""}>${escapeHtml(t("refresh"))}</button>
        <button type="button" class="btn btn-primary btn-xs" data-action="open-create">${escapeHtml(t("newAgent"))}</button>
      </div>
    </header>

    <section class="ws-bar">
      <select class="ws-select" data-ws-select="1" aria-label="${escapeHtml(t("workspaceLabel"))}">${wsOptions}</select>
      <input type="text" data-ws-input="1" placeholder="${escapeHtml(t("workspacePlaceholder"))}" style="width:155px;" />
      <button type="button" class="btn btn-xs" data-action="switch-ws">${escapeHtml(t("workspaceSwitch"))}</button>
    </section>

    <nav class="tabs" role="tablist">
      <button type="button" class="tab-btn ${state.tab === "agents" ? "active" : ""}" data-tab="agents">
        ${escapeHtml(t("tabAgents"))} <span class="count-pill">${state.counts.total}</span>
      </button>
      <button type="button" class="tab-btn ${state.tab === "radar" ? "active" : ""}" data-tab="radar">
        ${escapeHtml(t("tabRadar"))} <span class="count-pill">${state.radar.length}</span>
      </button>
    </nav>

    <div class="toolbar">${filterBar}</div>

    <main class="content">
      ${state.tab === "agents" ? renderAgentsList(t) : renderRadarList(t)}
    </main>

    ${renderModal(t)}
    ${renderContextMenu(t)}
    ${state.toast ? `<div class="toast ${state.toast.isError ? "error" : ""}">${escapeHtml(state.toast.msg)}</div>` : ""}
  `;
}

// ── Event Delegation (CSP-compliant, zero inline handlers) ────

root.addEventListener("click", async (e) => {
  if (state.ctxMenu && !e.target.closest(".ctx-menu")) {
    state.ctxMenu = null;
    render();
  }

  const closeModal = e.target.closest("[data-close-modal]");
  if (closeModal && (e.target === closeModal || closeModal.tagName === "BUTTON")) {
    state.modal = null;
    render();
    return;
  }

  const ctxBtn = e.target.closest("[data-ctx-action]");
  if (ctxBtn) {
    const act = ctxBtn.dataset.ctxAction;
    const item = state.radar.find((r) => r.id === ctxBtn.dataset.id);
    state.ctxMenu = null;
    if (!item) return;
    if (act === "save-project") await quickPromoteRadar(item, "project");
    else if (act === "save-global") await quickPromoteRadar(item, "global");
    else if (act === "edit-promote") openCreateModal(item.suggestedAgent, "promote");
    return;
  }

  const tabBtn = e.target.closest("[data-tab]");
  if (tabBtn) {
    state.tab = tabBtn.dataset.tab;
    state.confirmDeleteKey = "";
    render();
    return;
  }

  const scopeBtn = e.target.closest("[data-scope-filter]");
  if (scopeBtn) {
    state.scopeFilter = scopeBtn.dataset.scopeFilter;
    render();
    return;
  }

  const radarBtn = e.target.closest("[data-radar-filter]");
  if (radarBtn) {
    state.radarFilter = radarBtn.dataset.radarFilter;
    render();
    return;
  }

  const tplBtn = e.target.closest("[data-form-template]");
  if (tplBtn && state.modal?.form) {
    readFormFromDom();
    const tpl = (state.meta.templates || []).find((x) => x.id === tplBtn.dataset.formTemplate);
    if (tpl) {
      state.modal.form = {
        ...state.modal.form,
        name: tpl.name,
        description: tpl.description,
        model: tpl.model,
        commandExecutionPolicy: tpl.commandExecutionPolicy,
        mainAgent: tpl.mainAgent,
        subagent: tpl.subagent,
        tools: [...tpl.tools],
        systemPrompt: tpl.systemPrompt,
      };
      render();
    }
    return;
  }

  const presetBtn = e.target.closest("[data-tool-preset]");
  if (presetBtn && state.modal?.form) {
    readFormFromDom();
    const tools = state.meta.toolPresets?.[presetBtn.dataset.toolPreset];
    if (Array.isArray(tools)) {
      state.modal.form.tools = [...tools];
      render();
    }
    return;
  }

  const toolChip = e.target.closest("[data-form-tool]");
  if (toolChip && state.modal?.form) {
    readFormFromDom();
    const name = toolChip.dataset.formTool;
    const set = new Set(state.modal.form.tools || []);
    if (set.has(name)) set.delete(name);
    else set.add(name);
    state.modal.form.tools = [...set];
    render();
    return;
  }

  const btn = e.target.closest("[data-action]");
  if (!btn) return;
  const act = btn.dataset.action;
  const id = btn.dataset.id || "";

  if (act === "toggle-lang") {
    i18n.toggle();
    render();
  } else if (act === "refresh") {
    await refreshState(state.workspace);
  } else if (act === "open-create") {
    openCreateModal(null, "create");
  } else if (act === "switch-ws") {
    const manual = root.querySelector("[data-ws-input]")?.value?.trim();
    const chosen = manual || root.querySelector("[data-ws-select]")?.value || "";
    await refreshState(chosen);
  } else if (act === "submit-agent") {
    await handleSaveModal();
  } else if (act === "submit-dispatch") {
    await handleDispatchSubmit();
  } else if (act === "attach") {
    const agent = state.agents.find((a) => a.id === id);
    if (agent) await handleAttachAgent(agent);
  } else if (act === "dispatch") {
    const agent = state.agents.find((a) => a.id === id);
    if (agent) openDispatchModal(agent);
  } else if (act === "edit") {
    const agent = state.agents.find((a) => a.id === id);
    if (agent) openCreateModal(agent, "edit");
  } else if (act === "fork") {
    const agent = state.agents.find((a) => a.id === id);
    if (agent) {
      openCreateModal(
        {
          ...agent,
          scope: state.workspace ? "project" : "global",
          sourceScope: agent.scope,
          sourceName: agent.name,
          sourcePluginName: agent.pluginName || "",
          bridgeEnabled: true,
        },
        "create"
      );
    }
  } else if (act === "copy-mention") {
    const agent = state.agents.find((a) => a.id === id);
    if (agent) {
      await copyToClipboard(agent.mentionSyntax);
      showToast(i18n.t("toastCopiedMention", { syntax: agent.mentionSyntax }));
    }
  } else if (act === "toggle-bridge") {
    const agent = state.agents.find((a) => a.id === id);
    if (!agent) return;
    const enabled = btn.dataset.next === "true";
    try {
      const res = await callServer("ad_toggle_bridge", {
        name: agent.name,
        scope: agent.scope,
        workspace: state.workspace,
        enabled,
      });
      if (res.state) applyBootstrap(res.state);
      showToast(i18n.t(enabled ? "toastBridgeOn" : "toastBridgeOff", { name: agent.name }));
    } catch (err) {
      showToast(err.message, true);
    }
  } else if (act === "copy-scope") {
    const agent = state.agents.find((a) => a.id === id);
    const toScope = btn.dataset.target;
    if (!agent) return;
    try {
      const res = await callServer("ad_copy_agent_scope", {
        name: agent.name,
        fromScope: agent.scope,
        toScope,
        workspace: state.workspace,
        pluginName: agent.pluginName,
      });
      if (res.state) applyBootstrap(res.state);
      showToast(
        i18n.t("toastCopiedScope", {
          name: agent.name,
          scope: toScope === "global" ? i18n.t("scopeGlobal") : i18n.t("scopeProject"),
        })
      );
    } catch (err) {
      showToast(err.message, true);
    }
  } else if (act === "delete") {
    const agent = state.agents.find((a) => a.id === id);
    if (!agent) return;
    if (state.confirmDeleteKey !== id) {
      state.confirmDeleteKey = id;
      render();
      return;
    }
    state.confirmDeleteKey = "";
    try {
      const res = await callServer("ad_delete_agent", {
        name: agent.name,
        scope: agent.scope,
        workspace: state.workspace,
      });
      if (res.state) applyBootstrap(res.state);
      showToast(i18n.t("toastDeleted", { name: agent.name }));
    } catch (err) {
      showToast(err.message, true);
    }
  } else if (act === "radar-quick-save") {
    const item = state.radar.find((r) => r.id === id);
    if (item) await quickPromoteRadar(item);
  } else if (act === "radar-edit-save") {
    const item = state.radar.find((r) => r.id === id);
    if (item) openCreateModal(item.suggestedAgent, "promote");
  }
});

// Double-click on any Radar card to open Promote modal immediately
root.addEventListener("dblclick", (e) => {
  const card = e.target.closest("[data-radar-id]");
  if (!card) return;
  const item = state.radar.find((r) => r.id === card.dataset.radarId);
  if (item) openCreateModal(item.suggestedAgent, "promote");
});

// Right-click on any Radar card to show Quick Save Context Menu
root.addEventListener("contextmenu", (e) => {
  const card = e.target.closest("[data-radar-id]");
  if (!card) return;
  e.preventDefault();
  const item = state.radar.find((r) => r.id === card.dataset.radarId);
  if (!item) return;
  state.ctxMenu = { x: e.clientX, y: e.clientY, radarItem: item };
  render();
});

root.addEventListener("change", async (e) => {
  if (e.target.matches("[data-ws-select]")) {
    await refreshState(e.target.value);
  }
});

root.addEventListener("input", (e) => {
  if (e.target.matches("[data-search]")) {
    state.search = e.target.value;
    const contentEl = root.querySelector(".content");
    if (contentEl) {
      contentEl.innerHTML =
        state.tab === "agents" ? renderAgentsList(i18n.t) : renderRadarList(i18n.t);
    }
  } else if (e.target.matches('[name="name"]') && state.modal?.form) {
    state.modal.form.name = e.target.value;
    const hint = root.querySelector("#ad-name + .form-hint");
    if (hint) hint.textContent = `@rules:agent-${e.target.value.trim() || "my-agent"}`;
  }
});

// ── MCP App Handshake & Host Theme Sync ───────────────────────

function syncHostContext(ctx) {
  if (!ctx) return;
  if (ctx.theme) {
    applyDocumentTheme(ctx.theme);
    document.documentElement.dataset.theme = ctx.theme;
  }
  if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
  if (ctx.locale) i18n.setLang(ctx.locale.toLowerCase().startsWith("zh") ? "zh-TW" : "en");
}

app.ontoolresult = (result) => {
  if (result?.structuredContent) {
    applyBootstrap(result.structuredContent);
    render();
  }
};

app.onhostcontextchanged = (ctx) => {
  syncHostContext(ctx);
  render();
};

render();
await app.connect();
syncHostContext(app.getHostContext());
if (!state.loaded) {
  await refreshState("");
} else {
  render();
}
