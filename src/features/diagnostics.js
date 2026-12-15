const vscode = require("vscode");
const instructions = require("../../generated/instructions.json");
const enums = require("../../generated/enums.json");
const variables = require("../../generated/variables.json");
const {
  BLOCK_PAIRS,
  BLOCK_ENDERS,
  LABEL_COMMANDS,
  SUBROUTINE_CALL_COMMANDS,
  countBlockBalance,
  parseScriptStructure,
  findEnclosingContainer,
  splitArgumentsWithOffsets
} = require("./bbsAnalysis");
const {
  resolveColFileForBbs,
  resolveCmnColFileForBbs,
  getCompanionBbsSources,
  getParsedBbsSource,
  readColData
} = require("./bbsWorkspace");

const INSTRUCTION_BY_NAME = new Map();
for (const id in instructions) {
  const instr = instructions[id];
  if (instr?.name && !INSTRUCTION_BY_NAME.has(instr.name)) {
    INSTRUCTION_BY_NAME.set(instr.name, instr);
  }
}

const VARIABLE_LOWER_MAP = new Map(
  Object.keys(variables).map((k) => [k.toLowerCase(), k])
);

const GLOBAL_STATE_CHECK_COMMANDS = new Set([
  "jumpToState",
  "jumpToStateIfNotSame",
  "jumpToStateIfNot",
  "jumpToStateKeepDamage",
  "findState",
  "addMove",
  "moveAlias"
]);

function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function makeDiag(range, message, severity, code) {
  const diag = new vscode.Diagnostic(range, message, severity);
  if (code) diag.code = code;
  return diag;
}

function processBlockBoundary(command, lineNum, rawLine, lines, stack, diagnostics) {
  const cmdStart = rawLine.indexOf(command);
  const cmdRange = new vscode.Range(
    lineNum,
    cmdStart >= 0 ? cmdStart : 0,
    lineNum,
    cmdStart >= 0 ? cmdStart + command.length : rawLine.length
  );

  if (Object.prototype.hasOwnProperty.call(BLOCK_PAIRS, command)) {
    stack.push({ name: command, line: lineNum });
    return true;
  }

  if (!BLOCK_ENDERS.has(command)) {
    return false;
  }

  if (stack.length === 0) {
    diagnostics.push(
      makeDiag(
        cmdRange,
        `Unexpected block end '${command}': no matching block start`,
        vscode.DiagnosticSeverity.Error,
        "unexpectedBlockEnd"
      )
    );
    return true;
  }

  const top = stack[stack.length - 1];
  if (BLOCK_PAIRS[top.name].includes(command)) {
    stack.pop();
    return true;
  }

  let matchIdx = -1;
  for (let i = stack.length - 2; i >= 0; i--) {
    if (BLOCK_PAIRS[stack[i].name].includes(command)) {
      matchIdx = i;
      break;
    }
  }

  if (matchIdx !== -1) {
    while (stack.length - 1 > matchIdx) {
      const unclosed = stack.pop();
      const unclosedLine = lines[unclosed.line];
      const uStart = unclosedLine.indexOf(unclosed.name);
      const uRange = new vscode.Range(
        unclosed.line,
        uStart >= 0 ? uStart : 0,
        unclosed.line,
        uStart >= 0 ? uStart + unclosed.name.length : unclosedLine.length
      );
      diagnostics.push(
        makeDiag(
          uRange,
          `Missing end for ${unclosed.name}`,
          vscode.DiagnosticSeverity.Error,
          "missingBlockEnd"
        )
      );
    }
    stack.pop();
    return true;
  }

  const expected = BLOCK_PAIRS[top.name].join(" or ");
  diagnostics.push(
    makeDiag(
      cmdRange,
      `Mismatched block end '${command}' (expected ${expected})`,
      vscode.DiagnosticSeverity.Error,
      `mismatchedBlockEnd:${BLOCK_PAIRS[top.name].join(",")}`
    )
  );
  return true;
}

/**
 * Validate a BBScript document with token-scoped diagnostic ranges,
 * block-scoped label checks, and dual-COL sprite validation.
 */
function validateDocument(document, context = null) {
  const diagnostics = [];
  const text = document.getText();
  const lines = text.split(/\r?\n/);
  const structure = parseScriptStructure(text);

  // Resolve companion files when available (optional in unit tests without context)
  const companions = context
    ? getCompanionBbsSources(document, context)
    : { isEf: false, mainSource: null, efSource: null, cmnSource: null };
  const efStructure = companions.efSource ? getParsedBbsSource(companions.efSource) : null;
  const mainStructure = companions.mainSource ? getParsedBbsSource(companions.mainSource) : null;

  // Dual COL + COL_CMN guard for sprite validation
  let combinedColNames = null;
  if (context) {
    const charColPath = resolveColFileForBbs(document, context);
    const cmnColPath = resolveCmnColFileForBbs(document, context);
    const charCol = charColPath ? readColData(charColPath) : null;
    const cmnCol = cmnColPath ? readColData(cmnColPath) : null;
    if (charCol && cmnCol) {
      combinedColNames = new Set([...charCol.nameSet, ...cmnCol.nameSet]);
    }
  }

  const stack = [];

  for (let lineNum = 0; lineNum < lines.length; lineNum++) {
    const rawLine = lines[lineNum];
    const line = rawLine.trim();
    if (!line) continue;

    // 1. Double/extra colon check (e.g. endElse:: -> endElse:)
    const doubleColonMatch = rawLine.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)(:{2,})/);
    if (doubleColonMatch) {
      const colons = doubleColonMatch[2];
      const colonStart = rawLine.indexOf(colons);
      diagnostics.push(
        makeDiag(
          new vscode.Range(lineNum, colonStart, lineNum, colonStart + colons.length),
          `Extra ':' after '${doubleColonMatch[1]}'`,
          vscode.DiagnosticSeverity.Error,
          "doubleColon"
        )
      );
      continue;
    }

    // 2. Missing colon on known command line (e.g. "endIf" without ":")
    const noColonMatch = rawLine.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)(?:\s+.*)?$/);
    if (noColonMatch && !rawLine.includes(":")) {
      const bareCmd = noColonMatch[1];
      if (INSTRUCTION_BY_NAME.has(bareCmd)) {
        const start = rawLine.indexOf(bareCmd);
        diagnostics.push(
          makeDiag(
            new vscode.Range(lineNum, start, lineNum, start + bareCmd.length),
            `Missing ':' after '${bareCmd}'`,
            vscode.DiagnosticSeverity.Error,
            "missingColon"
          )
        );
      }
      continue;
    }

    // 3. Unclosed Mem(...), parens, and string literals (underlining only the unclosed token)
    const unclosedMemMatch = rawLine.match(/Mem\(\s*[^)]*$/);
    if (unclosedMemMatch) {
      const idx = rawLine.lastIndexOf("Mem(");
      diagnostics.push(
        makeDiag(
          new vscode.Range(lineNum, idx, lineNum, rawLine.length),
          "Unclosed Mem(...)",
          vscode.DiagnosticSeverity.Error,
          "unclosedParen"
        )
      );
    }

    if (!unclosedMemMatch) {
      const unclosedParenMatch = rawLine.match(/\([^)]*$/);
      if (unclosedParenMatch) {
        const idx = rawLine.lastIndexOf("(");
        diagnostics.push(
          makeDiag(
            new vscode.Range(lineNum, idx, lineNum, rawLine.length),
            "Unclosed enum/Mem/Val parentheses",
            vscode.DiagnosticSeverity.Error,
            "unclosedParen"
          )
        );
      }
    }

    const unclosedStrMatch = rawLine.match(/s(?:32|16)'[^']*$/);
    if (unclosedStrMatch) {
      const idx = unclosedStrMatch.index;
      diagnostics.push(
        makeDiag(
          new vscode.Range(lineNum, idx, lineNum, rawLine.length),
          "Unclosed string literal",
          vscode.DiagnosticSeverity.Error,
          "unclosedString"
        )
      );
    }

    const commandMatch = rawLine.match(/^\s*(\w+):\s*(.*)/);
    if (!commandMatch) continue;
    const command = commandMatch[1];
    const instr = INSTRUCTION_BY_NAME.get(command);

    // 4. Argument count & Enum validation (exact argument ranges)
    if (instr && Array.isArray(instr.args)) {
      const argTokens = splitArgumentsWithOffsets(rawLine);
      const expectedCount = instr.args.length;
      const actualCount = argTokens.length;

      if (actualCount < expectedCount) {
        const cmdEnd = rawLine.indexOf(":") + 1;
        const errStart = argTokens.length > 0 ? argTokens[argTokens.length - 1].end : cmdEnd;
        const errEnd = Math.max(errStart, rawLine.length);
        const startCol = errStart === errEnd ? rawLine.indexOf(command) : errStart;
        diagnostics.push(
          makeDiag(
            new vscode.Range(lineNum, startCol, lineNum, Math.max(startCol + 1, errEnd)),
            `Expected ${expectedCount} arguments, got ${actualCount}`,
            vscode.DiagnosticSeverity.Error,
            "argCountMissing"
          )
        );
      } else if (actualCount > expectedCount) {
        const extraStart = argTokens[expectedCount].start;
        const extraEnd = argTokens[actualCount - 1].end;
        diagnostics.push(
          makeDiag(
            new vscode.Range(lineNum, extraStart, lineNum, extraEnd),
            `Too many arguments: expected ${expectedCount}, got ${actualCount}`,
            vscode.DiagnosticSeverity.Warning,
            "argCountExtra"
          )
        );
      }

      for (let i = 0; i < instr.args.length; i++) {
        const argDef = instr.args[i];
        if (argDef.type !== "Enum") continue;
        const argToken = argTokens[i];
        if (!argToken) continue;

        const enumMatch = argToken.text.match(/^\(\s*([^)]+?)\s*\)$/);
        if (!enumMatch) continue;
        const value = enumMatch[1].trim();
        const enumValues = enums[argDef.enumName] || [];
        if (!enumValues.includes(value)) {
          const valStart = argToken.start + argToken.text.indexOf(value);
          diagnostics.push(
            makeDiag(
              new vscode.Range(lineNum, valStart, lineNum, valStart + value.length),
              `Invalid enum value: ${value}`,
              vscode.DiagnosticSeverity.Error,
              `invalidEnum:${argDef.enumName}`
            )
          );
        }
      }
    }

    // 5. Block boundary stack
    if (processBlockBoundary(command, lineNum, rawLine, lines, stack, diagnostics)) {
      continue;
    }

    // 6. s32 reference checks (scoped labels, states, subroutines, dual-COL sprites)
    const s32Match = rawLine.match(/^\s*(\w+):.*?(s32'([^']*)')/);
    if (s32Match) {
      const value = s32Match[3];
      const strToken = s32Match[2];
      const valStart = rawLine.indexOf(strToken) + 4;
      const valRange = new vscode.Range(lineNum, valStart, lineNum, valStart + value.length);

      // A. Labels: strictly scoped to enclosing state/subroutine
      if (LABEL_COMMANDS.has(command)) {
        const container = findEnclosingContainer(structure, lineNum);
        const valid = container ? container.labelMap.has(value) : false;
        if (!valid) {
          diagnostics.push(
            makeDiag(
              valRange,
              `Unknown label in ${container ? container.name : "current scope"}: ${value}`,
              vscode.DiagnosticSeverity.Warning,
              "unknownLabel"
            )
          );
        }
      }

      // B. States (file-local except _NEUTRAL)
      if (GLOBAL_STATE_CHECK_COMMANDS.has(command) && value !== "_NEUTRAL") {
        if (!structure.stateMap.has(value)) {
          diagnostics.push(
            makeDiag(
              valRange,
              `Unknown state reference: ${value}`,
              vscode.DiagnosticSeverity.Warning,
              "unknownState"
            )
          );
        }
      }

      // C. Subroutines (skip cmn*, check local + companion EF/Main if loaded)
      if (SUBROUTINE_CALL_COMMANDS.has(command) && !value.startsWith("cmn")) {
        const foundLocal = structure.subroutineMap.has(value);
        const foundCompanion =
          (efStructure && efStructure.subroutineMap.has(value)) ||
          (mainStructure && mainStructure.subroutineMap.has(value));
        if (!foundLocal && !foundCompanion) {
          diagnostics.push(
            makeDiag(
              valRange,
              `Unknown subroutine reference: ${value}`,
              vscode.DiagnosticSeverity.Warning,
              "unknownSubroutine"
            )
          );
        }
      }

      // D. Sprites (ONLY validate when BOTH COL_<CHAR>.json and COL_CMN.json are loaded)
      if (
        command === "sprite" &&
        combinedColNames &&
        value !== "null" &&
        value !== "keep" &&
        !combinedColNames.has(value.toLowerCase())
      ) {
        diagnostics.push(
          makeDiag(
            valRange,
            `Unknown sprite in COL + COL_CMN: ${value}`,
            vscode.DiagnosticSeverity.Warning,
            "unknownSprite"
          )
        );
      }
    }

    // 7. Mem(...) variable checks (exact variable name range)
    const memRegex = /Mem\(\s*([^)]+?)\s*\)/g;
    let memMatch;
    while ((memMatch = memRegex.exec(rawLine))) {
      const varName = memMatch[1].trim();
      if (varName.includes("(") || /^\d+$/.test(varName)) continue;
      if (!(varName in variables)) {
        const innerOffset = memMatch[0].indexOf(varName);
        const start = memMatch.index + innerOffset;
        diagnostics.push(
          makeDiag(
            new vscode.Range(lineNum, start, lineNum, start + varName.length),
            `Unknown variable: ${varName}`,
            vscode.DiagnosticSeverity.Warning,
            "unknownVariable"
          )
        );
      }
    }
  }

  for (const item of stack) {
    const openLine = lines[item.line];
    const start = openLine.indexOf(item.name);
    const range = new vscode.Range(
      item.line,
      start >= 0 ? start : 0,
      item.line,
      start >= 0 ? start + item.name.length : openLine.length
    );
    diagnostics.push(
      makeDiag(
        range,
        `Missing end for ${item.name}`,
        vscode.DiagnosticSeverity.Error,
        "missingBlockEnd"
      )
    );
  }

  return diagnostics;
}

/**
 * Reliable Quick Fixes for deterministic typos (never guesses missing-end insertion locations).
 */
class BbscriptCodeActionProvider {
  provideCodeActions(document, range, context) {
    const actions = [];
    const lines = document.getText().split(/\r?\n/);

    for (const diag of context.diagnostics) {
      const code = typeof diag.code === "string" ? diag.code : "";
      const lineNum = diag.range.start.line;
      if (lineNum < 0 || lineNum >= lines.length) continue;
      const rawLine = lines[lineNum];

      // 1. Extra colons: endElse:: -> endElse:
      if (code === "doubleColon") {
        const fix = new vscode.CodeAction(
          "Replace '::' with ':'",
          vscode.CodeActionKind.QuickFix
        );
        fix.edit = new vscode.WorkspaceEdit();
        fix.edit.replace(document.uri, diag.range, ":");
        fix.diagnostics = [diag];
        fix.isPreferred = true;
        actions.push(fix);
        continue;
      }

      // 2. Missing colon: endIf -> endIf:
      if (code === "missingColon") {
        const cmd = document.getText(diag.range);
        const fix = new vscode.CodeAction(
          `Add ':' after '${cmd}'`,
          vscode.CodeActionKind.QuickFix
        );
        fix.edit = new vscode.WorkspaceEdit();
        fix.edit.insert(document.uri, diag.range.end, ":");
        fix.diagnostics = [diag];
        fix.isPreferred = true;
        actions.push(fix);
        continue;
      }

      // 3. Mismatched block end — ONLY offer when total block opens == total block closes
      if (code.startsWith("mismatchedBlockEnd:")) {
        const expectedList = code.slice("mismatchedBlockEnd:".length).split(",").filter(Boolean);
        if (expectedList.length === 1 && countBlockBalance(lines).balanced) {
          const expected = expectedList[0];
          const fix = new vscode.CodeAction(
            `Replace with '${expected}'`,
            vscode.CodeActionKind.QuickFix
          );
          fix.edit = new vscode.WorkspaceEdit();
          fix.edit.replace(document.uri, diag.range, expected);
          fix.diagnostics = [diag];
          fix.isPreferred = true;
          actions.push(fix);
        }
        continue;
      }

      // 4. Unclosed parentheses / Mem(...)
      if (code === "unclosedParen") {
        const openCount = (rawLine.match(/\(/g) || []).length;
        const closeCount = (rawLine.match(/\)/g) || []).length;
        const missing = Math.max(1, openCount - closeCount);
        const suffix = ")".repeat(missing);
        const fix = new vscode.CodeAction(
          `Close parentheses with '${suffix}'`,
          vscode.CodeActionKind.QuickFix
        );
        fix.edit = new vscode.WorkspaceEdit();
        fix.edit.insert(
          document.uri,
          new vscode.Position(lineNum, rawLine.length),
          suffix
        );
        fix.diagnostics = [diag];
        fix.isPreferred = true;
        actions.push(fix);
        continue;
      }

      // 5. Unclosed string literal s32' / s16'
      if (code === "unclosedString") {
        const fix = new vscode.CodeAction(
          "Close string with \"'\"",
          vscode.CodeActionKind.QuickFix
        );
        fix.edit = new vscode.WorkspaceEdit();
        fix.edit.insert(
          document.uri,
          new vscode.Position(lineNum, rawLine.length),
          "'"
        );
        fix.diagnostics = [diag];
        fix.isPreferred = true;
        actions.push(fix);
        continue;
      }

      // 6. Case-insensitive exact matches for Enum / Variable / Scoped Label
      if (code.startsWith("invalidEnum:")) {
        const enumName = code.slice("invalidEnum:".length);
        const badVal = document.getText(diag.range);
        const match = (enums[enumName] || []).find(
          (v) => v.toLowerCase() === badVal.toLowerCase()
        );
        if (match) {
          const fix = new vscode.CodeAction(
            `Change to '${match}'`,
            vscode.CodeActionKind.QuickFix
          );
          fix.edit = new vscode.WorkspaceEdit();
          fix.edit.replace(document.uri, diag.range, match);
          fix.diagnostics = [diag];
          fix.isPreferred = true;
          actions.push(fix);
        }
        continue;
      }

      if (code === "unknownVariable") {
        const badVar = document.getText(diag.range);
        const exact = VARIABLE_LOWER_MAP.get(badVar.toLowerCase());
        if (exact) {
          const fix = new vscode.CodeAction(
            `Change to '${exact}'`,
            vscode.CodeActionKind.QuickFix
          );
          fix.edit = new vscode.WorkspaceEdit();
          fix.edit.replace(document.uri, diag.range, exact);
          fix.diagnostics = [diag];
          fix.isPreferred = true;
          actions.push(fix);
        }
        continue;
      }

      if (code === "unknownLabel") {
        const badLabel = document.getText(diag.range);
        const structure = parseScriptStructure(document.getText());
        const container = findEnclosingContainer(structure, lineNum);
        if (container) {
          for (const lbl of container.labelMap.keys()) {
            if (lbl.toLowerCase() === badLabel.toLowerCase()) {
              const fix = new vscode.CodeAction(
                `Change to '${lbl}'`,
                vscode.CodeActionKind.QuickFix
              );
              fix.edit = new vscode.WorkspaceEdit();
              fix.edit.replace(document.uri, diag.range, lbl);
              fix.diagnostics = [diag];
              fix.isPreferred = true;
              actions.push(fix);
              break;
            }
          }
        }
      }
    }

    return actions;
  }
}

module.exports = {
  validateDocument,
  BbscriptCodeActionProvider,
  escapeRegExp
};
