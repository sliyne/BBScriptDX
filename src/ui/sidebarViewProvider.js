const vscode = require("vscode");
const path = require("path");
const {
  getProjectFolder,
  getModFolder,
  getCharaFolder,
  getSigSource,
  getRonOverride,
  getOverwriteRebuild,
  getOverwritePackage,
  getOverwriteDeploy,
  getOverwriteRebuildPackage,
  getOverwriteFullDeploy,
  setOverwriteRebuild,
  setOverwritePackage,
  setOverwriteDeploy,
  setOverwriteRebuildPackage,
  setOverwriteFullDeploy
} = require("../workflow/settings");
const { loadProjectConfig } = require("../workflow/project");
const {
  HITBOX_COLOR_DEFAULTS,
  HITBOX_COLOR_KEYS
} = require("../colEditor/ColCustomEditorProvider");
const {
  getSyntaxColorEntries,
  setSyntaxScopeColor
} = require("../theme");

const HITBOX_LABELS = {
  hurtbox: "Hurtbox",
  hitbox: "Hitbox",
  exPoint: "ExPoint",
  exRect: "ExRect",
  exVector: "ExVector",
  push: "Push",
  tempCenter: "TempCenter",
  neck: "Neck",
  abdominal: "Abdominal",
  spGuard: "SPGuard",
  rLeg: "RLeg",
  lLeg: "LLeg",
  private0: "Private 0",
  private1: "Private 1",
  private2: "Private 2",
  private3: "Private 3",
  extendJon: "ExtendJon",
  unknown: "Unknown",
  comboHitbox: "ComboHitbox"
};

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

class SidebarViewProvider {
  constructor(extensionUri, context) {
    this.extensionUri = extensionUri;
    this.context = context;
    this.view = null;
    this.activePage = "project";
    this.colorsExpanded = false;
  }

  resolveWebviewView(webviewView) {
    this.view = webviewView;

    webviewView.webview.options = {
      enableScripts: true
    };

    webviewView.webview.html = this.getHtml();

    webviewView.webview.onDidReceiveMessage(async (message) => {
      try {
        switch (message.command) {
          case "bbscript.selectProjectFolder":
          case "bbscript.setModFolder":
          case "bbscript.setCharaFolder":
          case "bbscript.setSigSource":
          case "bbscript.setRonOverride":
          case "bbscript.useDefaultRon":
          case "bbscript.extractParse":
          case "bbscript.rebuildReinject":
          case "bbscript.package":
          case "bbscript.deploy":
          case "bbscript.rebuildPackage":
          case "bbscript.fullDeploy":
          case "bbscript.reformatFiles":
            await vscode.commands.executeCommand(message.command);
            this.refresh();
            break;

          case "bbscript.applyDefaultTheme":
            await vscode.commands.executeCommand("bbscript.applyDefaultTheme");
            this.refresh();
            break;

          case "bbscript.switchPage":
            this.activePage = message.page === "editor" ? "editor" : "project";
            break;

          case "bbscript.setColorsExpanded":
            this.colorsExpanded = !!message.expanded;
            break;

          case "bbscript.setEditorSetting": {
            const config = vscode.workspace.getConfiguration("bbscript");
            await config.update(
              message.key,
              Boolean(message.value),
              vscode.ConfigurationTarget.Global
            );
            break;
          }

          case "bbscript.setSyntaxColor":
            await setSyntaxScopeColor(this.context, message.scope, message.value);
            break;

          case "bbscript.setHitboxColor": {
            if (/^#[0-9a-f]{6}$/i.test(String(message.value))) {
              await vscode.workspace
                .getConfiguration("bbscript.hitboxColors")
                .update(message.key, message.value, vscode.ConfigurationTarget.Global);
            }
            break;
          }

          case "bbscript.toggleCustomRon":
            if (message.enabled) {
              await vscode.commands.executeCommand("bbscript.setRonOverride");
            } else {
              await vscode.commands.executeCommand("bbscript.useDefaultRon");
            }
            this.refresh();
            break;

          case "bbscript.refreshSidebar":
            this.refresh();
            break;

          case "bbscript.setCheckboxState":
            switch (message.key) {
              case "overwriteRebuild":
                await setOverwriteRebuild(this.context, message.value);
                break;
              case "overwritePackage":
                await setOverwritePackage(this.context, message.value);
                break;
              case "overwriteDeploy":
                await setOverwriteDeploy(this.context, message.value);
                break;
              case "overwriteRebuildPackage":
                await setOverwriteRebuildPackage(this.context, message.value);
                break;
              case "overwriteFullDeploy":
                await setOverwriteFullDeploy(this.context, message.value);
                break;
            }
            break;
        }
      } catch (err) {
        vscode.window.showErrorMessage(`BBScript sidebar action failed: ${err.message}`);
      }
    });
  }

  refresh() {
    if (this.view) {
      this.view.webview.html = this.getHtml();
    }
  }

  getHtml() {
    const projectRoot = getProjectFolder(this.context);
    const modFolder = getModFolder(this.context);
    const charaFolder = getCharaFolder(this.context);
    const sigSource = getSigSource(this.context);
    const ronOverride = getRonOverride(this.context);
    const overwriteRebuild = getOverwriteRebuild(this.context);
    const overwritePackage = getOverwritePackage(this.context);
    const overwriteDeploy = getOverwriteDeploy(this.context);
    const overwriteRebuildPackage = getOverwriteRebuildPackage(this.context);
    const overwriteFullDeploy = getOverwriteFullDeploy(this.context);

    let projectConfig = null;
    if (projectRoot) {
      try {
        projectConfig = loadProjectConfig(projectRoot);
      } catch {
        projectConfig = null;
      }
    }

    const projectName =
      projectConfig?.projectName ||
      (projectRoot ? path.basename(projectRoot) : "(not set)");

    const missingProject = !projectRoot;
    const missingModFolder = !modFolder;
    const missingCharaFolder = !charaFolder;
    const missingSigSource = !sigSource;
    const ronChecked = !!ronOverride;

    const setupNeedsAttention =
      missingProject || missingModFolder || missingSigSource || missingCharaFolder;

    const projectSection = `
      <div class="section">
        <div class="section-title">Project</div>
        <div class="meta-label">Project Name:</div>
        <div class="meta-value">${escapeHtml(projectName)}</div>
        <div class="meta-label">Project Path:</div>
        <div class="meta-value">${escapeHtml(projectRoot || "Path/To/Project/Folder")}</div>
      </div>
    `;

    const toolsSection = `
      <div class="section">
        <div class="section-title">Tools</div>

        <div class="action-row">
          <button class="action-button" onclick="sendCommand('bbscript.extractParse')">
            Extract
          </button>
          <label class="inline-check">
            <span>Custom Ron</span>
            <input
              type="checkbox"
              ${ronChecked ? "checked" : ""}
              onchange="toggleCustomRon(this.checked)" />
          </label>
        </div>

        <div class="action-row">
          <button class="action-button" onclick="sendCommand('bbscript.rebuildPackage')">
            Save and Package
          </button>
          <label class="inline-check">
            <span>Overwrite</span>
            <input
              type="checkbox"
              ${overwriteRebuildPackage ? "checked" : ""}
              onchange="setCheckboxState('overwriteRebuildPackage', this.checked)" />
          </label>
        </div>

        <div class="action-row">
          <button class="action-button" onclick="sendCommand('bbscript.fullDeploy')">
            Build in Mods Folder
          </button>
          <label class="inline-check">
            <span>Overwrite</span>
            <input
              type="checkbox"
              ${overwriteFullDeploy ? "checked" : ""}
              onchange="setCheckboxState('overwriteFullDeploy', this.checked)" />
          </label>
        </div>

        <details class="more-tools">
          <summary>More Tools</summary>

          <div class="action-row nested">
            <button class="action-button" onclick="sendCommand('bbscript.reformatFiles')">
              Reformat Files
            </button>
          </div>

          <div class="action-row nested">
            <button class="action-button" onclick="sendCommand('bbscript.rebuildReinject')">
              Save to UASSETS
            </button>
            <label class="inline-check">
              <span>Overwrite</span>
              <input
                type="checkbox"
                ${overwriteRebuild ? "checked" : ""}
                onchange="setCheckboxState('overwriteRebuild', this.checked)" />
            </label>
          </div>

          <div class="action-row nested">
            <button class="action-button" onclick="sendCommand('bbscript.package')">
              Create PAK
            </button>
            <label class="inline-check">
              <span>Overwrite</span>
              <input
                type="checkbox"
                ${overwritePackage ? "checked" : ""}
                onchange="setCheckboxState('overwritePackage', this.checked)" />
            </label>
          </div>

          <div class="action-row nested">
            <button class="action-button" onclick="sendCommand('bbscript.deploy')">
              Send PAK to Mods
            </button>
            <label class="inline-check">
              <span>Overwrite</span>
              <input
                type="checkbox"
                ${overwriteDeploy ? "checked" : ""}
                onchange="setCheckboxState('overwriteDeploy', this.checked)" />
            </label>
          </div>
        </details>
      </div>
    `;

    const setupSection = `
      <div class="section">
        <div class="section-title">Setup</div>

        <div class="setup-block">
          <button
            class="action-button ${missingProject ? "needed-button" : ""}"
            onclick="sendCommand('bbscript.selectProjectFolder')">
            Select Project Folder
          </button>
          <div class="meta-value">
            Project Folder: ${escapeHtml(projectRoot || "Path/To/Project/Folder")}
          </div>
        </div>

        <div class="setup-block">
          <button
            class="action-button ${missingModFolder ? "needed-button" : ""}"
            onclick="sendCommand('bbscript.setModFolder')">
            Set Mod Folder
          </button>
          <div class="meta-value">
            Mod Folder: ${escapeHtml(modFolder || "Path/To/Mod/Folder")}
          </div>
        </div>

        <div class="setup-block">
          <button
            class="action-button ${missingCharaFolder ? "needed-button" : ""}"
            onclick="sendCommand('bbscript.setCharaFolder')">
            Select Chara Folder
          </button>
          <div class="meta-value">
            Chara Folder: ${escapeHtml(charaFolder || "Path/To/Chara/Folder")}
          </div>
        </div>

        <div class="setup-block">
          <button
            class="action-button ${missingSigSource ? "needed-button" : ""}"
            onclick="sendCommand('bbscript.setSigSource')">
            Set Sig Source
          </button>
          <div class="meta-value">
            Sig Source: ${escapeHtml(sigSource || "Path/To/Sig/Source")}
          </div>
        </div>

        <div class="setup-block">
          <button
            class="action-button ${!ronOverride ? "needed-button" : ""}"
            onclick="sendCommand('bbscript.setRonOverride')">
            Set Custom Ron
          </button>
          <div class="meta-value">
            Custom Ron: ${escapeHtml(ronOverride || "Path/To/Custom/Ron")}
          </div>
        </div>
      </div>
    `;

    const projectPageSections = setupNeedsAttention
      ? `${projectSection}${setupSection}${toolsSection}`
      : `${projectSection}${toolsSection}${setupSection}`;

    // Page 2: Editor settings + compact color dropdown
    const cfg = vscode.workspace.getConfiguration("bbscript");
    const filterOutline = cfg.get("outline.filterByRelevance", true);
    const showHelpers = cfg.get("outline.showHelperSubroutines", true);
    const showLabels = cfg.get("outline.showLabels", true);
    const autoCloseBlocks = cfg.get("snippets.autoCloseBlocks", true);
    const preferMem = cfg.get("snippets.preferMemOverVal", false);
    const includeCmnEf = cfg.get("completion.includeCmnEf", true);
    const sortUnusedFirst = cfg.get("completion.sortUnusedRegistersFirst", false);
    const paramInfoHover = cfg.get("hover.paramInfo", true);
    const spritePreview = cfg.get("hover.spritePreview", true);
    const angleConversions = cfg.get("hover.angleConversions", true);
    const followCursor = cfg.get("colSync.followCursor", false);

    const renderToggleRow = (key, label, checked, hint = "") => `
      <label class="setting-row" title="${escapeHtml(hint)}">
        <span class="setting-label">${escapeHtml(label)}</span>
        <input
          type="checkbox"
          ${checked ? "checked" : ""}
          onchange="setEditorSetting('${escapeHtml(key)}', this.checked)" />
      </label>
    `;

    const syntaxColors = getSyntaxColorEntries(this.context);
    const syntaxColorRows = syntaxColors
      .map(
        (entry) => `
          <div class="color-row">
            <span class="color-label">${escapeHtml(entry.label)}</span>
            <span class="color-controls">
              <span class="hex-code">${escapeHtml(entry.foreground)}</span>
              <input
                type="color"
                value="${escapeHtml(entry.foreground)}"
                oninput="updateColorReadout(this)"
                onchange="setSyntaxColor('${escapeHtml(entry.scope)}', this.value)" />
            </span>
          </div>
        `
      )
      .join("");

    const hitboxCfg = vscode.workspace.getConfiguration("bbscript.hitboxColors");
    const hitboxColorRows = HITBOX_COLOR_KEYS.map((key) => {
      const value = hitboxCfg.get(key, HITBOX_COLOR_DEFAULTS[key]);
      const hex = /^#[0-9a-f]{6}$/i.test(String(value))
        ? String(value)
        : HITBOX_COLOR_DEFAULTS[key];
      return `
        <div class="color-row">
          <span class="color-label">${escapeHtml(HITBOX_LABELS[key] || key)}</span>
          <span class="color-controls">
            <span class="hex-code">${escapeHtml(hex)}</span>
            <input
              type="color"
              value="${escapeHtml(hex)}"
              oninput="updateColorReadout(this)"
              onchange="setHitboxColor('${escapeHtml(key)}', this.value)" />
          </span>
        </div>
      `;
    }).join("");

    const editorPageHtml = `
      <div class="section">
        <div class="section-title">Outline</div>
        ${renderToggleRow(
          "outline.filterByRelevance",
          "Filtered Outline Mode",
          filterOutline,
          "Hide secondary callbacks and non-gameplay EF clutter"
        )}
        ${renderToggleRow(
          "outline.showHelperSubroutines",
          "Show Helper Subroutines",
          showHelpers,
          "Toggle helper subroutines on/off in Outline (attack hit-data stays hidden)"
        )}
        ${renderToggleRow(
          "outline.showLabels",
          "Labels Inside States",
          showLabels,
          "Nest beginLabel entries inside states/subroutines in the Outline"
        )}
      </div>

      <div class="section">
        <div class="section-title">Snippets & Completion</div>

        <div class="switch-row" title="Default placeholder order for AccessedValue arguments">
          <span class="setting-label">Default AccessedValue</span>
          <label class="pill-switch">
            <span class="pill-option ${!preferMem ? "active" : ""}" id="pill-val">Val</span>
            <input
              type="checkbox"
              ${preferMem ? "checked" : ""}
              onchange="toggleValMemSwitch(this.checked)" />
            <span class="pill-slider"></span>
            <span class="pill-option ${preferMem ? "active" : ""}" id="pill-mem">Mem</span>
          </label>
        </div>

        ${renderToggleRow(
          "snippets.autoCloseBlocks",
          "Auto-Close Block Snippets",
          autoCloseBlocks,
          "Automatically insert matching endIf / endUpon / endState when completing block starters"
        )}
        ${renderToggleRow(
          "completion.includeCmnEf",
          "Include CMNEF.bbs in s32'",
          includeCmnEf,
          "Show cmn* entries from CMNEF.bbs in subroutine/object autocomplete"
        )}
        ${renderToggleRow(
          "completion.sortUnusedRegistersFirst",
          "Sort Unused Mem() First",
          sortUnusedFirst,
          "Float unused registers above used ones inside Mem(...) autocomplete"
        )}
      </div>

      <div class="section">
        <div class="section-title">Editor & COL Preview</div>
        ${renderToggleRow(
          "hover.paramInfo",
          "Parameter Names on Hover",
          paramInfoHover,
          "Show parameter names when hovering commands or arguments"
        )}
        ${renderToggleRow(
          "hover.spritePreview",
          "Sprite + Box Hover Preview",
          spritePreview,
          "Show compact sprite image & collision boxes when hovering sprite lines"
        )}
        ${renderToggleRow(
          "hover.angleConversions",
          "Angle Degrees on Hover",
          angleConversions,
          "Convert millidegree angle integers to degrees on hover"
        )}
        ${renderToggleRow(
          "colSync.followCursor",
          "Sync Cursor to Open COL Editor",
          followCursor,
          "Automatically reveal the active sprite line in an already-open COL Editor"
        )}
      </div>

      <div class="section">
        <details class="more-tools" ${this.colorsExpanded ? "open" : ""} ontoggle="setColorsExpanded(this.open)">
          <summary>Color Settings</summary>

          <div class="color-subgroup-title">BBScript Syntax Colors</div>
          <div class="color-list">${syntaxColorRows}</div>

          <div class="color-subgroup-title">COL Hitbox Colors</div>
          <div class="color-list">${hitboxColorRows}</div>

          <div class="action-row" style="margin-top: 10px;">
            <button class="action-button secondary-button" onclick="sendCommand('bbscript.applyDefaultTheme')">
              Reset Default Colors
            </button>
          </div>
        </details>
      </div>
    `;

    return /* html */ `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <style>
    body {
      font-family: var(--vscode-font-family);
      font-size: 13px;
      color: var(--vscode-foreground);
      padding: 0 10px 18px 10px;
      margin: 0;
    }

    .tab-bar {
      position: sticky;
      top: 0;
      z-index: 10;
      display: flex;
      gap: 4px;
      padding: 8px 0;
      margin-bottom: 12px;
      background: var(--vscode-sideBar-background);
      border-bottom: 1px solid var(--vscode-panel-border);
    }

    .tab-btn {
      flex: 1;
      padding: 6px 8px;
      border: 1px solid transparent;
      border-radius: 3px;
      background: transparent;
      color: var(--vscode-foreground);
      opacity: 0.72;
      font: inherit;
      font-weight: 600;
      cursor: pointer;
      text-align: center;
    }

    .tab-btn:hover {
      opacity: 0.95;
      background: var(--vscode-toolbar-hoverBackground);
    }

    .tab-btn.active {
      opacity: 1;
      background: var(--vscode-button-secondaryBackground);
      color: var(--vscode-button-secondaryForeground);
      border-color: var(--vscode-focusBorder);
    }

    .page-panel {
      display: none;
    }

    .page-panel.active {
      display: block;
    }

    .section {
      margin-bottom: 16px;
      padding-bottom: 12px;
      border-bottom: 1px solid var(--vscode-panel-border);
    }

    .section-title {
      font-size: 12px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      margin-bottom: 8px;
      opacity: 0.92;
    }

    .meta-label {
      font-weight: 600;
      margin-top: 8px;
      margin-bottom: 2px;
    }

    .meta-value {
      word-break: break-word;
      opacity: 0.9;
      margin-bottom: 8px;
    }

    .setup-block {
      margin-bottom: 12px;
    }

    .action-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      margin-top: 8px;
    }

    .action-row.nested {
      margin-top: 12px;
    }

    .action-button {
      flex: 1 1 200px;
      min-height: 32px;
      background: var(--vscode-button-background);
      color: var(--vscode-button-foreground);
      border: none;
      border-radius: 3px;
      padding: 6px 10px;
      font: inherit;
      text-align: left;
      cursor: pointer;
      box-sizing: border-box;
    }

    .action-button:hover {
      background: var(--vscode-button-hoverBackground);
    }

    .secondary-button {
      background: var(--vscode-button-secondaryBackground);
      color: var(--vscode-button-secondaryForeground);
      text-align: center;
    }

    .secondary-button:hover {
      background: var(--vscode-button-secondaryHoverBackground);
    }

    .needed-button {
      background: var(--vscode-inputValidation-warningBackground);
      color: var(--vscode-editor-foreground);
      outline: 1px solid var(--vscode-inputValidation-warningBorder);
    }

    .inline-check {
      flex: 0 0 auto;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      white-space: nowrap;
      font-size: 12px;
      opacity: 0.95;
    }

    .inline-check input[type="checkbox"] {
      margin: 0;
    }

    .setting-row,
    .switch-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 5px 2px;
      cursor: pointer;
    }

    .setting-row:hover {
      background: var(--vscode-list-hoverBackground);
      border-radius: 3px;
    }

    .setting-label {
      font-size: 12.5px;
      line-height: 1.3;
    }

    .pill-switch {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      cursor: pointer;
      user-select: none;
    }

    .pill-switch input {
      position: absolute;
      opacity: 0;
      width: 0;
      height: 0;
    }

    .pill-option {
      font-size: 11px;
      opacity: 0.55;
      font-weight: 600;
    }

    .pill-option.active {
      opacity: 1;
      color: var(--vscode-textLink-foreground);
    }

    .pill-slider {
      position: relative;
      width: 30px;
      height: 16px;
      border-radius: 999px;
      background: var(--vscode-input-background);
      border: 1px solid var(--vscode-input-border, var(--vscode-panel-border));
      transition: background 0.15s;
    }

    .pill-slider::after {
      content: "";
      position: absolute;
      top: 2px;
      left: 2px;
      width: 10px;
      height: 10px;
      border-radius: 50%;
      background: var(--vscode-button-background);
      transition: transform 0.15s;
    }

    .pill-switch input:checked + .pill-slider::after {
      transform: translateX(14px);
    }

    .color-subgroup-title {
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      opacity: 0.78;
      margin: 10px 0 6px 0;
    }

    .color-list {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .color-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 2px 2px;
    }

    .color-label {
      font-size: 12px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .color-controls {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }

    .hex-code {
      font-family: var(--vscode-editor-font-family);
      font-size: 11px;
      opacity: 0.8;
    }

    .color-controls input[type="color"] {
      width: 24px;
      height: 20px;
      padding: 0;
      border: 1px solid var(--vscode-panel-border);
      border-radius: 3px;
      background: transparent;
      cursor: pointer;
    }

    details.more-tools {
      margin-top: 6px;
      padding-top: 4px;
    }

    details.more-tools summary {
      cursor: pointer;
      font-weight: 600;
      margin-bottom: 8px;
      list-style: none;
    }

    details.more-tools summary::-webkit-details-marker {
      display: none;
    }

    details.more-tools summary::before {
      content: "▸ ";
      display: inline-block;
    }

    details.more-tools[open] summary::before {
      content: "▾ ";
    }
  </style>
</head>
<body>
  <div class="tab-bar">
    <button
      id="tab-project"
      class="tab-btn ${this.activePage === "project" ? "active" : ""}"
      onclick="switchPage('project')">
      Project
    </button>
    <button
      id="tab-editor"
      class="tab-btn ${this.activePage === "editor" ? "active" : ""}"
      onclick="switchPage('editor')">
      Editor
    </button>
  </div>

  <div id="page-project" class="page-panel ${this.activePage === "project" ? "active" : ""}">
    ${projectPageSections}
  </div>

  <div id="page-editor" class="page-panel ${this.activePage === "editor" ? "active" : ""}">
    ${editorPageHtml}
  </div>

  <script>
    const vscode = acquireVsCodeApi();
    const state = vscode.getState();
    if (state && (state.page === "project" || state.page === "editor")) {
      applyPageUi(state.page);
    }

    function applyPageUi(page) {
      document.getElementById("tab-project")?.classList.toggle("active", page === "project");
      document.getElementById("tab-editor")?.classList.toggle("active", page === "editor");
      document.getElementById("page-project")?.classList.toggle("active", page === "project");
      document.getElementById("page-editor")?.classList.toggle("active", page === "editor");
    }

    function switchPage(page) {
      applyPageUi(page);
      vscode.setState({ page });
      vscode.postMessage({ command: "bbscript.switchPage", page });
    }

    function sendCommand(command) {
      vscode.postMessage({ command });
    }

    function toggleCustomRon(enabled) {
      vscode.postMessage({
        command: "bbscript.toggleCustomRon",
        enabled
      });
    }

    function setCheckboxState(key, value) {
      vscode.postMessage({
        command: "bbscript.setCheckboxState",
        key,
        value
      });
    }

    function setEditorSetting(key, value) {
      vscode.postMessage({
        command: "bbscript.setEditorSetting",
        key,
        value
      });
    }

    function toggleValMemSwitch(preferMem) {
      document.getElementById("pill-val")?.classList.toggle("active", !preferMem);
      document.getElementById("pill-mem")?.classList.toggle("active", preferMem);
      setEditorSetting("snippets.preferMemOverVal", preferMem);
    }

    function setColorsExpanded(expanded) {
      vscode.postMessage({
        command: "bbscript.setColorsExpanded",
        expanded
      });
    }

    function updateColorReadout(input) {
      const readout = input.previousElementSibling;
      if (readout) readout.textContent = input.value;
    }

    function setSyntaxColor(scope, value) {
      vscode.postMessage({
        command: "bbscript.setSyntaxColor",
        scope,
        value
      });
    }

    function setHitboxColor(key, value) {
      vscode.postMessage({
        command: "bbscript.setHitboxColor",
        key,
        value
      });
    }
  </script>
</body>
</html>`;
  }
}

module.exports = {
  SidebarViewProvider
};
