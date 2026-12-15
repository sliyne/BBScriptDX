const fs = require("fs");
const path = require("path");
const vscode = require("vscode");

function loadDefaultThemeRules(context) {
  const themePath = context.asAbsolutePath(
    path.join("Color Themes", "Default Theme.json")
  );
  if (!fs.existsSync(themePath)) {
    return null;
  }
  return JSON.parse(fs.readFileSync(themePath, "utf8"));
}

async function ensureLanguageDefault(languageId, key, value, overwrite) {
  const editorConfig = vscode.workspace.getConfiguration("editor", {
    languageId
  });
  const inspected = editorConfig.inspect(key);
  const hasExplicit =
    inspected && inspected.globalLanguageValue !== undefined;
  if (overwrite || !hasExplicit) {
    await editorConfig.update(
      key,
      value,
      vscode.ConfigurationTarget.Global,
      true
    );
  }
}

/**
 * Apply BBScript syntax and hitbox color defaults to global VS Code User settings
 * so every .bbs file and project shares the theme without per-project .vscode/settings.json.
 */
async function applyUniversalThemeDefaults(context, { overwrite = false } = {}) {
  const theme = loadDefaultThemeRules(context);
  if (!theme) return false;

  const bbscriptConfig = vscode.workspace.getConfiguration("bbscript");
  if (!overwrite && !bbscriptConfig.get("autoApplyColorTheme", true)) {
    return false;
  }

  await ensureLanguageDefault("bbscript", "semanticHighlighting.enabled", false, overwrite);
  await ensureLanguageDefault("bbscript", "suggest.snippetsPreventQuickSuggestions", false, overwrite);

  const defaultRules = Array.isArray(
    theme?.["editor.tokenColorCustomizations"]?.textMateRules
  )
    ? theme["editor.tokenColorCustomizations"].textMateRules
    : [];

  if (defaultRules.length > 0) {
    const rootEditorConfig = vscode.workspace.getConfiguration("editor");
    const tokenInspect = rootEditorConfig.inspect("tokenColorCustomizations");
    const existingGlobal =
      tokenInspect &&
      tokenInspect.globalValue &&
      typeof tokenInspect.globalValue === "object"
        ? { ...tokenInspect.globalValue }
        : {};

    const existingRules = Array.isArray(existingGlobal.textMateRules)
      ? existingGlobal.textMateRules.slice()
      : [];

    let changed = false;
    const mergedRules = existingRules.slice();

    for (const rule of defaultRules) {
      const idx = mergedRules.findIndex(
        (existing) => existing && existing.scope === rule.scope
      );
      if (idx === -1) {
        mergedRules.push(rule);
        changed = true;
      } else if (overwrite) {
        mergedRules[idx] = rule;
        changed = true;
      }
    }

    if (changed) {
      existingGlobal.textMateRules = mergedRules;
      await rootEditorConfig.update(
        "tokenColorCustomizations",
        existingGlobal,
        vscode.ConfigurationTarget.Global
      );
    }
  }

  if (overwrite) {
    const hitboxConfig = vscode.workspace.getConfiguration("bbscript.hitboxColors");
    for (const [key, value] of Object.entries(theme)) {
      if (!key.startsWith("bbscript.hitboxColors.")) continue;
      const colorKey = key.slice("bbscript.hitboxColors.".length);
      await hitboxConfig.update(colorKey, value, vscode.ConfigurationTarget.Global);
    }
  }

  return true;
}

const SYNTAX_SCOPE_LABELS = {
  "support.function.sprite.bbscript": "Sprite Call",
  "keyword.instruction.bbscript": "Instructions",
  "keyword.control.state.bbscript": "State / Sub Begin",
  "keyword.control.state.end.bbscript": "State / Sub End",
  "keyword.control.flow.bbscript": "Flow (if / upon / move)",
  "keyword.control.jump.bbscript": "Labels / Jumps",
  "support.function.variable.modify.bbscript": "Var Modify",
  "entity.name.function.bbscript": "Function Name",
  "constant.other.s32.bbscript": "s32 / s16 Strings",
  "keyword.hit.bbscript": "Hit",
  "support.function.mem.bbscript": "Mem(...)",
  "support.function.val.bbscript": "Val(...)",
  "variable.other.bbscript": "Variable Name",
  "constant.language.enum.bbscript": "Enums (...)",
  "constant.numeric.bbscript": "Numbers"
};

function getSyntaxColorEntries(context) {
  const theme = loadDefaultThemeRules(context);
  const defaults = Array.isArray(
    theme?.["editor.tokenColorCustomizations"]?.textMateRules
  )
    ? theme["editor.tokenColorCustomizations"].textMateRules
    : [];

  const tokenCustomizations = vscode.workspace
    .getConfiguration("editor")
    .get("tokenColorCustomizations");
  const currentRules = Array.isArray(tokenCustomizations?.textMateRules)
    ? tokenCustomizations.textMateRules
    : [];

  return defaults.map((rule) => {
    const custom = currentRules.find((r) => r && r.scope === rule.scope);
    const fg = custom?.settings?.foreground || rule?.settings?.foreground || "#ffffff";
    return {
      scope: rule.scope,
      label: SYNTAX_SCOPE_LABELS[rule.scope] || rule.scope,
      foreground: fg
    };
  });
}

async function setSyntaxScopeColor(context, scope, hexColor) {
  if (!/^#[0-9a-f]{6}$/i.test(String(hexColor))) return false;
  const theme = loadDefaultThemeRules(context);
  const defaults = Array.isArray(
    theme?.["editor.tokenColorCustomizations"]?.textMateRules
  )
    ? theme["editor.tokenColorCustomizations"].textMateRules
    : [];
  const defaultRule = defaults.find((r) => r && r.scope === scope);

  const rootEditorConfig = vscode.workspace.getConfiguration("editor");
  const tokenInspect = rootEditorConfig.inspect("tokenColorCustomizations");
  const existingGlobal =
    tokenInspect &&
    tokenInspect.globalValue &&
    typeof tokenInspect.globalValue === "object"
      ? { ...tokenInspect.globalValue }
      : {};

  const mergedRules = Array.isArray(existingGlobal.textMateRules)
    ? existingGlobal.textMateRules.map((r) => (r ? { ...r, settings: { ...r.settings } } : r))
    : [];

  const idx = mergedRules.findIndex((r) => r && r.scope === scope);
  if (idx >= 0) {
    mergedRules[idx].settings = {
      ...(mergedRules[idx].settings || {}),
      foreground: hexColor
    };
  } else {
    mergedRules.push({
      scope,
      settings: {
        ...(defaultRule?.settings || {}),
        foreground: hexColor
      }
    });
  }

  existingGlobal.textMateRules = mergedRules;
  await rootEditorConfig.update(
    "tokenColorCustomizations",
    existingGlobal,
    vscode.ConfigurationTarget.Global
  );
  return true;
}

module.exports = {
  loadDefaultThemeRules,
  applyUniversalThemeDefaults,
  getSyntaxColorEntries,
  setSyntaxScopeColor
};
