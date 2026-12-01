/**
 * Agent Dock Inline Chat Card MCP App UI (<= 800px inline stream card)
 * - Mode "create"  (/new-agent):  Compact interactive permanent agent creator in chat
 * - Mode "capture" (/save-agent): Interactive list of live/recent subagents to promote in 1 click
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

const app = new App({ name: "Agent Dock Inline", version: "1.0.0" }, {});
const i18n = createTranslator();
const root = document.getElementById("root");

const state = {
  loaded: false,
  mode: "create", // "create" | "capture"
  workspace: "",
  radar: [],
  agents: [],
  meta: { knownTools: [], toolPresets: {}, templates: [] },
  form: {
    name: "",
    scope: "project",
    description: "",
    model: "inherit",
    commandExecutionPolicy: "sandbox",
    mainAgent: true,
    subagent: true,
    tools: ["read_file", "edit_file", "write_file", "run_command", "send_message"],
    skills: [],
    systemPrompt: "",
    enableMentionBridge: true,
  },
  saving: false,
  error: "",
  lastSaved: null, // { name, scope, filePath, mentionSyntax, agent }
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
  }, 3000);
}

function applyBootstrap(sc) {
  if (!sc || sc.ok === false) return;
  state.loaded = true;
  state.workspace = sc.workspace || "";
  state.agents = sc.agentsData?.agents || [];
  state.radar = sc.radarData?.items || [];
  if (sc.meta) state.meta = sc.meta;
  if (sc.mode === "capture" || sc.mode === "create") {
    state.mode = sc.mode;
  }
  if (sc.prefill) {
    const p = sc.prefill;
    state.form = {
      ...state.form,
      name: p.name || state.form.name,
      description: p.description || state.form.description,
      systemPrompt: p.systemPrompt || state.form.systemPrompt,
      scope: p.scope || (state.workspace ? "project" : "global"),
      model: p.model || "inherit",
      commandExecutionPolicy: p.commandExecutionPolicy || "sandbox",
      tools: Array.isArray(p.tools) && p.tools.length ? p.tools : state.form.tools,
      enableMentionBridge: true,
    };
  } else if (!state.workspace) {
    state.form.scope = "global";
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

function readFormFromDom() {
  const f = state.form;
  const val = (sel) => root.querySelector(sel)?.value;
  const checked = (sel) => root.querySelector(sel)?.checked;
  if (val('[name="name"]') !== undefined) f.name = val('[name="name"]');
  if (val('[name="scope"]') !== undefined) f.scope = val('[name="scope"]');
  if (val('[name="description"]') !== undefined) f.description = val('[name="description"]');
  if (val('[name="model"]') !== undefined) f.model = val('[name="model"]');
  if (val('[name="commandExecutionPolicy"]') !== undefined) {
    f.commandExecutionPolicy = val('[name="commandExecutionPolicy"]');
  }
  if (val('[name="systemPrompt"]') !== undefined) f.systemPrompt = val('[name="systemPrompt"]');
  if (checked('[name="enableMentionBridge"]') !== undefined) {
    f.enableMentionBridge = checked('[name="enableMentionBridge"]');
  }
}

async function handleSaveForm() {
  readFormFromDom();
  const err = validateFormData(state.form, Boolean(state.workspace), i18n.t);
  if (err) {
    state.error = err;
    render();
    return;
  }
  state.saving = true;
  state.error = "";
  render();
  try {
    const res = await callServer("ad_save_agent", {
      ...state.form,
      name: state.form.name.trim(),
      description: state.form.description.trim(),
      systemPrompt: state.form.systemPrompt.trim(),
      workspace: state.workspace,
    });
    if (res.state) {
      state.agents = res.state.agentsData?.agents || [];
      state.radar = res.state.radarData?.items || [];
    }
    const savedAgent =
      state.agents.find((a) => a.name === res.name && a.scope === res.scope) || {
        ...state.form,
        name: res.name,
        scope: res.scope,
        filePath: res.filePath,
        mentionSyntax: res.mentionSyntax,
        bridgeEnabled: Boolean(res.bridge?.enabled),
      };
    state.lastSaved = { ...res, agent: savedAgent };
    state.saving = false;
    showToast(i18n.t("toastSaved", { name: res.name }));
  } catch (e) {
    state.saving = false;
    state.error = e.message;
    render();
  }
}

async function quickSaveRadar(item) {
  const scope = state.workspace ? "project" : "global";
  try {
    const res = await callServer("ad_save_agent", {
      ...item.suggestedAgent,
      scope,
      workspace: state.workspace,
      enableMentionBridge: true,
    });
    if (res.state) {
      state.agents = res.state.agentsData?.agents || [];
      state.radar = res.state.radarData?.items || [];
    }
    const savedAgent =
      state.agents.find((a) => a.name === res.name && a.scope === res.scope) || {
        ...item.suggestedAgent,
        name: res.name,
        scope: res.scope,
        filePath: res.filePath,
        mentionSyntax: res.mentionSyntax,
        bridgeEnabled: true,
      };
    state.lastSaved = { ...res, agent: savedAgent };
    showToast(i18n.t("toastSaved", { name: res.name }));
  } catch (e) {
    showToast(e.message, true);
  }
}

function renderSavedBanner(t) {
  if (!state.lastSaved) return "";
  const s = state.lastSaved;
  const caps = app.getHostCapabilities() || {};
  return `
    <div class="banner banner-success">
      <div>
        <strong>${escapeHtml(t("savedBannerTitle", { name: s.name }))}</strong>
        <div style="font-size:11.5px;margin-top:2px;">${escapeHtml(t("savedMentionHint"))}</div>
        <div style="font-family:var(--ad-mono);font-size:11px;margin-top:2px;opacity:.9;">${escapeHtml(s.filePath)}</div>
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;">
        <button type="button" class="btn btn-xs" data-action="copy-saved-mention">${escapeHtml(s.mentionSyntax)}</button>
        ${
          caps.updateModelContext
            ? `<button type="button" class="btn btn-primary btn-xs" data-action="attach-saved">${escapeHtml(t("btnAttach"))}</button>`
            : ""
        }
        ${
          caps.message
            ? `<button type="button" class="btn btn-xs" data-action="test-dispatch-saved">${escapeHtml(t("btnDispatch"))}</button>`
            : ""
        }
      </div>
    </div>
  `;
}

function renderCaptureBody(t) {
  if (!state.radar.length) {
    return `<div class="empty-state">${escapeHtml(t("emptyRadar"))}</div>`;
  }
  return state.radar
    .slice(0, 10)
    .map(
      (item) => `
      <article class="card" data-radar-id="${escapeHtml(item.id)}">
        <div class="card-head">
          <div class="card-title-row">
            <span class="card-title">${escapeHtml(item.role || item.typeName)}</span>
            <span class="badge badge-mono">${escapeHtml(item.typeName)}</span>
            ${item.isCurrentConversation ? `<span class="badge badge-project">${escapeHtml(t("currentConvBadge"))}</span>` : ""}
            ${item.alreadySavedScopes?.length ? `<span class="badge badge-success">${escapeHtml(t("alreadySaved"))}</span>` : ""}
          </div>
          <span class="badge badge-mono">${escapeHtml(formatRelativeTime(item.capturedAt))}</span>
        </div>
        <div class="prompt-preview">${escapeHtml((item.systemPrompt || item.prompt || "").slice(0, 220))}</div>
        <div class="card-actions">
          <button type="button" class="btn btn-primary btn-xs" data-action="radar-quick-save" data-id="${escapeHtml(item.id)}">${escapeHtml(t("btnSavePermanent"))} (${escapeHtml(item.suggestedAgent.name)})</button>
          <button type="button" class="btn btn-xs" data-action="radar-load-form" data-id="${escapeHtml(item.id)}">${escapeHtml(t("btnEditPromote"))}</button>
        </div>
      </article>
    `
    )
    .join("");
}

function render() {
  const t = i18n.t;
  const title =
    state.mode === "capture" ? t("inlineCaptureTitle") : t("inlineCreateTitle");

  root.innerHTML = `
    <header class="topbar">
      <div class="brand">
        <span class="brand-dot"></span>
        <span>${escapeHtml(title)}</span>
      </div>
      <div class="topbar-actions">
        <button type="button" class="pill-btn ${state.mode === "create" ? "active" : ""}" data-switch-mode="create">${escapeHtml(t("inlineSwitchCreate"))}</button>
        <button type="button" class="pill-btn ${state.mode === "capture" ? "active" : ""}" data-switch-mode="capture">${escapeHtml(t("inlineSwitchCapture"))} (${state.radar.length})</button>
        <button type="button" class="btn btn-xs" data-action="toggle-lang">${escapeHtml(t("langToggle"))}</button>
      </div>
    </header>

    <main class="content">
      ${renderSavedBanner(t)}
      ${
        state.mode === "create"
          ? `
            ${renderAgentFormHtml({
              t,
              form: state.form,
              meta: state.meta,
              hasWorkspace: Boolean(state.workspace),
              compact: true,
            })}
            ${state.error ? `<div class="form-error">${escapeHtml(state.error)}</div>` : ""}
            <div style="display:flex;justify-content:flex-end;gap:8px;padding-top:4px;">
              <button type="button" class="btn btn-primary" data-action="save-form" ${state.saving ? "disabled" : ""}>
                ${escapeHtml(state.saving ? t("btnSaving") : t("btnSave"))}
              </button>
            </div>
          `
          : renderCaptureBody(t)
      }
    </main>

    ${state.toast ? `<div class="toast ${state.toast.isError ? "error" : ""}">${escapeHtml(state.toast.msg)}</div>` : ""}
  `;
}

root.addEventListener("click", async (e) => {
  const modeBtn = e.target.closest("[data-switch-mode]");
  if (modeBtn) {
    if (state.mode === "create") readFormFromDom();
    state.mode = modeBtn.dataset.switchMode;
    render();
    return;
  }

  const tplBtn = e.target.closest("[data-form-template]");
  if (tplBtn) {
    readFormFromDom();
    const tpl = (state.meta.templates || []).find((x) => x.id === tplBtn.dataset.formTemplate);
    if (tpl) {
      state.form = {
        ...state.form,
        name: tpl.name,
        description: tpl.description,
        model: tpl.model,
        commandExecutionPolicy: tpl.commandExecutionPolicy,
        tools: [...tpl.tools],
        systemPrompt: tpl.systemPrompt,
      };
      render();
    }
    return;
  }

  const presetBtn = e.target.closest("[data-tool-preset]");
  if (presetBtn) {
    readFormFromDom();
    const tools = state.meta.toolPresets?.[presetBtn.dataset.toolPreset];
    if (Array.isArray(tools)) {
      state.form.tools = [...tools];
      render();
    }
    return;
  }

  const toolChip = e.target.closest("[data-form-tool]");
  if (toolChip) {
    readFormFromDom();
    const name = toolChip.dataset.formTool;
    const set = new Set(state.form.tools || []);
    if (set.has(name)) set.delete(name);
    else set.add(name);
    state.form.tools = [...set];
    render();
    return;
  }

  const btn = e.target.closest("[data-action]");
  if (!btn) return;
  const act = btn.dataset.action;

  if (act === "toggle-lang") {
    i18n.toggle();
    render();
  } else if (act === "save-form") {
    await handleSaveForm();
  } else if (act === "radar-quick-save") {
    const item = state.radar.find((r) => r.id === btn.dataset.id);
    if (item) await quickSaveRadar(item);
  } else if (act === "radar-load-form") {
    const item = state.radar.find((r) => r.id === btn.dataset.id);
    if (item) {
      state.form = {
        ...state.form,
        ...item.suggestedAgent,
        scope: state.workspace ? "project" : "global",
        enableMentionBridge: true,
      };
      state.mode = "create";
      render();
    }
  } else if (act === "copy-saved-mention" && state.lastSaved) {
    await copyToClipboard(state.lastSaved.mentionSyntax);
    showToast(i18n.t("toastCopiedMention", { syntax: state.lastSaved.mentionSyntax }));
  } else if (act === "attach-saved" && state.lastSaved?.agent) {
    try {
      await app.updateModelContext({
        content: [{ type: "text", text: buildAttachContextText(state.lastSaved.agent) }],
      });
      showToast(i18n.t("toastAttached", { name: state.lastSaved.name }));
    } catch (err) {
      showToast(err.message, true);
    }
  } else if (act === "test-dispatch-saved" && state.lastSaved?.agent) {
    try {
      const res = await app.sendMessage({
        role: "user",
        content: [
          {
            type: "text",
            text: buildDispatchPrompt(
              state.lastSaved.agent,
              "請先簡短自我介紹你的職責、可用工具與執行策略，並確認準備就緒。"
            ),
          },
        ],
      });
      if (res?.isError) throw new Error("Message rejected.");
      showToast(i18n.t("toastDispatched", { name: state.lastSaved.name }));
    } catch (err) {
      showToast(err.message, true);
    }
  }
});

root.addEventListener("input", (e) => {
  if (e.target.matches('[name="name"]')) {
    state.form.name = e.target.value;
    const hint = root.querySelector("#ad-name + .form-hint");
    if (hint) hint.textContent = `@rules:agent-${e.target.value.trim() || "my-agent"}`;
  }
});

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
  try {
    const sc = await callServer("ad_get_state", {});
    applyBootstrap(sc);
  } catch {}
  render();
} else {
  render();
}
