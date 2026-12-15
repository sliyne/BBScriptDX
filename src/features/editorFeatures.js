const fs = require("fs");
const path = require("path");
const vscode = require("vscode");
const instructions = require("../../generated/instructions.json");
const enums = require("../../generated/enums.json");
const variables = require("../../generated/variables.json");
const argNamesByCommand = require("../../generated/instructionArgNames.json");
const { getCharaFolder } = require("../workflow/settings");
const {
  HITBOX_COLOR_DEFAULTS,
  getHitboxColors,
  resolveAssociatedImage
} = require("../colEditor/ColCustomEditorProvider");
const {
  BLOCK_PAIRS,
  SUBROUTINE_CALL_COMMANDS,
  LABEL_COMMANDS,
  OBJECT_STATE_COMMANDS,
  ANGLE_COMMAND_PATTERNS,
  formatBbscriptIndentation,
  parseScriptStructure,
  findEnclosingContainer,
  parseRoundInitMoves,
  scanRegisterUsage,
  splitArgumentsWithOffsets,
  isEfFilePath
} = require("./bbsAnalysis");
const {
  getBbsCharacterCode,
  resolveColFileForBbs,
  resolveCmnColFileForBbs,
  getParsedBbsSource,
  getCompanionBbsSources,
  readColData
} = require("./bbsWorkspace");

const VARIABLE_NAMES = Object.keys(variables);
const VARIABLE_CHOICE_LIST = VARIABLE_NAMES.join(",");

const INSTRUCTIONS_BY_NAME = new Map();
for (const entry of Object.values(instructions)) {
  if (entry && entry.name && !INSTRUCTIONS_BY_NAME.has(entry.name)) {
    INSTRUCTIONS_BY_NAME.set(entry.name, entry);
  }
}

const S16_COMMANDS = new Set([
  "ifPlayerCharacter",
  "ifOpponentCharacter",
  "ifOpponentCharacterMain",
  "checkEnemyNameNotBoss",
  "checkTeamMemberName",
  "checkTeamMemberAlive",
  "checkEnemyTeamMemberName",
  "checkEnemyTeamMemberAlive",
  "checkTeamMember",
  "eventMessageToDelay",
  "eventMessageToDelayWithArg",
  "priorityVoice",
  "setupVoice",
  "smartDamageRandomVoiceLine",
  "forceRandomDamageVoiceLine",
  "cmnVoiceLine",
  "voiceLine",
  "smartVoiceLine",
  "deathVoice",
  "randomVoiceLine",
  "smartRandomVoiceLine",
  "smartVoiceLineEx",
  "forceRandomVoice",
  "forceRandomVoiceWeak",
  "attackVoiceGG",
  "commonVoiceTable",
  "tutorialVoice",
  "forceDamageVoiceLine",
  "randomVoiceLineTwoOptions",
  "fixAndGetVoicePattern",
  "setupVoiceEx",
  "SetupVoice_IgnoreStatic",
  "charaName",
  "checkStageName",
  "ifCharaID",
  "initCharaNameForVoice"
]);

const GATLING_COMMANDS = new Set([
  "addGatlingOption",
  "addWhiffCancelOption",
  "removeGatlingOption",
  "removeWhiffCancelOption"
]);

const STATE_COMMANDS = new Set([
  "jumpToState",
  "jumpToStateIfNotSame",
  "jumpToStateIfNot",
  "jumpToStateKeepDamage",
  "findState",
  "addMove",
  "moveAlias",
  "checkLastStateName",
  "checkLastAttackHitStateName",
  "checkCurrentStateName",
  "checkCurrentStateEntryName",
  "checkStateEntryNameCopyFrom",
  "stateEntryName"
]);

function formatArgTypeLabel(instrName, argDef) {
  if (!argDef || !argDef.type) return "";
  if (argDef.type === "Enum" && argDef.enumName) return `Enum: ${argDef.enumName}`;
  if (argDef.type === "String") return S16_COMMANDS.has(instrName) ? "s16 String" : "s32 String";
  if (argDef.type === "AccessedValue") return "Val | Mem";
  return argDef.type;
}

function formatInstructionSignature(instr) {
  const args = Array.isArray(instr?.args) ? instr.args : [];
  if (args.length === 0) return `${instr.name}:`;
  const params = args.map((a, idx) => `${a.label || `arg${idx}`}: ${formatArgTypeLabel(instr.name, a)}`);
  return `${instr.name}: ${params.join(", ")}`;
}

function formatInstructionDefinitionMarkdown(instr) {
  const args = Array.isArray(instr?.args) ? instr.args : [];
  const lines = [`**\`${formatInstructionSignature(instr)}\`**`];
  if (instr.desc) {
    lines.push("", instr.desc);
  }
  if (args.length > 0) {
    lines.push("", "**Arguments:**");
    args.forEach((arg, idx) => {
      const label = arg.label || `arg${idx}`;
      const typeLabel = formatArgTypeLabel(instr.name, arg);
      const header = typeLabel ? `\`${label}\` *(${typeLabel})*` : `\`${label}\``;
      lines.push(arg.desc ? `- ${header} — ${arg.desc}` : `- ${header}`);
    });
  }
  return lines.join("\n");
}

function getEditorFeatureConfig() {
  const cfg = vscode.workspace.getConfiguration("bbscript");
  return {
    autoCloseBlocks: cfg.get("snippets.autoCloseBlocks", true),
    preferMemOverVal: cfg.get("snippets.preferMemOverVal", false),
    includeCmnEf: cfg.get("completion.includeCmnEf", true),
    sortUnusedRegistersFirst: cfg.get("completion.sortUnusedRegistersFirst", false),
    paramInfoHover: cfg.get("hover.paramInfo", true),
    angleConversions: cfg.get("hover.angleConversions", true),
    spritePreview: cfg.get("hover.spritePreview", true)
  };
}

function buildSnippetText(instr, options = {}) {
  const autoCloseBlocks = options.autoCloseBlocks !== false;
  const preferMemOverVal = options.preferMemOverVal === true;
  let index = 1;
  const args = instr.args || [];

  if (args.length === 0) {
    const allowedEnds = BLOCK_PAIRS[instr.name];
    if (allowedEnds && autoCloseBlocks) {
      return `${instr.name}:\n\t$0\n${allowedEnds[0]}:`;
    }
    return `${instr.name}:`;
  }

  const parts = args.map((arg) => {
    if (arg.type === "String") {
      const type = S16_COMMANDS.has(instr.name) ? "s16" : "s32";
      return `${type}'\${${index++}:name}'`;
    }

    if (arg.type === "AccessedValue") {
      const kindTab = index++;
      const valueTab = index++;
      const choiceOrder = preferMemOverVal ? "Mem,Val" : "Val,Mem";
      return `\${${kindTab}|${choiceOrder}|}(\${${valueTab}:0})`;
    }

    if (arg.type === "Number") {
      return `\${${index++}:0}`;
    }

    if (arg.type === "Enum") {
      const values = enums[arg.enumName] || [];
      if (values.length > 0) {
        return `(\${${index++}|${values.join(",")}|})`;
      }
      return `(\${${index++}:VALUE})`;
    }

    return `\${${index++}:arg}`;
  });

  const allowedEnds = BLOCK_PAIRS[instr.name];
  if (allowedEnds && autoCloseBlocks) {
    const end = allowedEnds[0];
    const header = parts.length > 0 ? ` ${parts.join(", ")}` : "";
    return `${instr.name}:${header}\n\t$0\n${end}:`;
  }

  return `${instr.name}: ${parts.join(", ")}`;
}

/** Read PNG / JPEG / BMP dimensions synchronously without external dependencies. */
function readImageDimensions(filePath) {
  try {
    const buf = fs.readFileSync(filePath);
    if (buf.length < 24) return null;
    // PNG: signature + IHDR width (offset 16) + height (offset 20)
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
      return {
        width: buf.readUInt32BE(16),
        height: buf.readUInt32BE(20),
        mime: "image/png",
        data: buf
      };
    }
    // BMP
    if (buf[0] === 0x42 && buf[1] === 0x4d && buf.length >= 26) {
      return {
        width: Math.abs(buf.readInt32LE(18)),
        height: Math.abs(buf.readInt32LE(22)),
        mime: "image/bmp",
        data: buf
      };
    }
    // JPEG: scan SOF markers
    if (buf[0] === 0xff && buf[1] === 0xd8) {
      let i = 2;
      while (i + 9 < buf.length) {
        if (buf[i] !== 0xff) {
          i += 1;
          continue;
        }
        const marker = buf[i + 1];
        if (marker >= 0xc0 && marker <= 0xc3) {
          return {
            height: buf.readUInt16BE(i + 5),
            width: buf.readUInt16BE(i + 7),
            mime: "image/jpeg",
            data: buf
          };
        }
        const segLen = buf.readUInt16BE(i + 2);
        if (segLen < 2) break;
        i += 2 + segLen;
      }
    }
    return null;
  } catch {
    return null;
  }
}

const KIND_LABELS = [
  "Hurtbox",
  "Hitbox",
  "ExPoint",
  "ExRect",
  "ExVector",
  "Push",
  "TempCenter",
  "Neck",
  "Abdominal",
  "SPGuard",
  "RLeg",
  "LLeg",
  "Private0",
  "Private1",
  "Private2",
  "Private3",
  "ExtendJon",
  "Unknown",
  "ComboHitbox"
];

/**
 * Render a compact SVG (optionally embedding the sprite PNG/JPEG from Chara Folder) for Hover display.
 */
function buildSpriteHoverSvg(entry, colors, imageInfo) {
  const boxes = [];
  const counts = new Map();
  for (const group of Array.isArray(entry.box_groups) ? entry.box_groups : []) {
    const groupIdx = Number(group.group_index) || 0;
    for (const box of Array.isArray(group.boxes) ? group.boxes : []) {
      const kind = Math.min(Math.max(Number(box.kind ?? groupIdx) || 0, 0), 18);
      const x = Number(box.x_offset) || 0;
      const y = Number(box.y_offset) || 0;
      const w = Number(box.width) || 0;
      const h = Number(box.height) || 0;
      const left = Math.min(x, x + w);
      const right = Math.max(x, x + w);
      const top = Math.min(y, y + h);
      const bottom = Math.max(y, y + h);
      boxes.push({
        kind,
        left,
        right,
        top,
        bottom,
        width: Math.max(right - left, 1),
        height: Math.max(bottom - top, 1),
        color: colors[kind] || HITBOX_COLOR_DEFAULTS.unknown
      });
      counts.set(kind, (counts.get(kind) || 0) + 1);
    }
  }

  const canvasW = 240;
  const canvasH = 180;
  const imgX = -2.5;
  const imgY = 198.5;

  let minX = -120;
  let maxX = 120;
  let minY = -120;
  let maxY = 120;

  if (imageInfo) {
    const halfW = imageInfo.width / 2;
    minX = Math.min(minX, -imgX - halfW);
    maxX = Math.max(maxX, -imgX + halfW);
    minY = Math.min(minY, imgY - imageInfo.height);
    maxY = Math.max(maxY, imgY);
  }

  for (const b of boxes) {
    // COL world X maps to SVG X via (-worldX) matching getColEditorHtml w2c
    minX = Math.min(minX, -b.right);
    maxX = Math.max(maxX, -b.left);
    minY = Math.min(minY, b.top);
    maxY = Math.max(maxY, b.bottom);
  }

  const worldW = Math.max(maxX - minX, 40);
  const worldH = Math.max(maxY - minY, 40);
  const scale = Math.min((canvasW - 20) / worldW, (canvasH - 20) / worldH);
  const originX = canvasW / 2 - ((minX + maxX) / 2) * scale;
  const originY = canvasH / 2 - ((minY + maxY) / 2) * scale;

  const layers = [];
  layers.push(
    `<rect width="${canvasW}" height="${canvasH}" rx="4" fill="#181a1f" stroke="#2f3542"/>`
  );
  // Axes
  layers.push(
    `<line x1="0" y1="${originY.toFixed(1)}" x2="${canvasW}" y2="${originY.toFixed(1)}" stroke="rgba(220,220,220,0.22)" stroke-width="1"/>`
  );
  layers.push(
    `<line x1="${originX.toFixed(1)}" y1="0" x2="${originX.toFixed(1)}" y2="${canvasH}" stroke="rgba(220,220,220,0.22)" stroke-width="1"/>`
  );

  if (imageInfo && imageInfo.data) {
    const w = imageInfo.width * scale;
    const h = imageInfo.height * scale;
    const ax = originX - imgX * scale;
    const ay = originY + imgY * scale;
    const b64 = imageInfo.data.toString("base64");
    layers.push(
      `<g transform="translate(${ax.toFixed(1)},${ay.toFixed(1)}) scale(-1,1)">` +
        `<image href="data:${imageInfo.mime};base64,${b64}" x="${(-w / 2).toFixed(1)}" y="${(-h).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}"/>` +
      `</g>`
    );
  }

  const sortedBoxes = boxes
    .filter((b) => b.kind !== 1)
    .concat(boxes.filter((b) => b.kind === 1));
  for (const b of sortedBoxes) {
    const sx = originX - b.right * scale;
    const sy = originY + b.top * scale;
    const sw = b.width * scale;
    const sh = b.height * scale;
    layers.push(
      `<rect x="${sx.toFixed(1)}" y="${sy.toFixed(1)}" width="${sw.toFixed(1)}" height="${sh.toFixed(1)}" fill="${b.color}" fill-opacity="0.22" stroke="${b.color}" stroke-width="1.5"/>`
    );
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${canvasW}" height="${canvasH}" viewBox="0 0 ${canvasW} ${canvasH}">${layers.join("")}</svg>`;
  const summaryParts = Array.from(counts.entries()).map(
    ([kind, count]) => `${count} ${KIND_LABELS[kind] || `Kind${kind}`}${count === 1 ? "" : "s"}`
  );

  return {
    svgDataUri: `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`,
    summary: summaryParts.length > 0 ? summaryParts.join(" · ") : "No boxes"
  };
}

/** Minimal indentation-only Format Document provider (Shift+Alt+F). */
class BbscriptFormattingProvider {
  provideDocumentFormattingEdits(document, options) {
    const indentUnit = options.insertSpaces === false
      ? "\t"
      : " ".repeat(options.tabSize || 2);
    const formatted = formatBbscriptIndentation(document.getText(), indentUnit);
    if (formatted === null) {
      return [];
    }
    const lastLine = document.lineCount - 1;
    const fullRange = new vscode.Range(
      0,
      0,
      lastLine,
      document.lineAt(lastLine).text.length
    );
    return [vscode.TextEdit.replace(fullRange, formatted)];
  }
}

/** Compact Hover provider: Sprite preview, millidegree Angle conversions, and Parameter info on hover. */
class BbscriptHoverProvider {
  constructor(context) {
    this.context = context;
  }

  provideHover(document, position) {
    const cfg = getEditorFeatureConfig();
    const rawLine = document.lineAt(position.line).text;
    const cmdMatch = rawLine.match(/^\s*(\w+):/);
    if (!cmdMatch) return null;
    const command = cmdMatch[1];

    // 1. Sprite preview hover (takes precedence when hovering sprite name)
    if (cfg.spritePreview && command === "sprite") {
      const spriteMatch = rawLine.match(/^\s*sprite:\s*s32'([^']+)'/);
      if (spriteMatch) {
        const spriteName = spriteMatch[1];
        const col = rawLine.indexOf(spriteName);
        if (
          col >= 0 &&
          position.character >= col &&
          position.character <= col + spriteName.length &&
          spriteName !== "null" &&
          spriteName !== "keep"
        ) {
          const charColPath = resolveColFileForBbs(document, this.context);
          const cmnColPath = resolveCmnColFileForBbs(document, this.context);
          const charData = readColData(charColPath);
          const cmnData = readColData(cmnColPath);
          const lower = spriteName.toLowerCase();

          let colPath = "";
          let entry = null;
          if (charData && charData.entryByLowerName.has(lower)) {
            colPath = charColPath;
            entry = charData.entryByLowerName.get(lower);
          } else if (cmnData && cmnData.entryByLowerName.has(lower)) {
            colPath = cmnColPath;
            entry = cmnData.entryByLowerName.get(lower);
          }

          if (entry) {
            const charaFolder = getCharaFolder(this.context) || "";
            const shorthand = /^COL_CMN/i.test(path.basename(colPath))
              ? "CMN"
              : getBbsCharacterCode(document);
            const associated =
              (Array.isArray(entry.names) && entry.names[0]) || entry.name || spriteName;
            const resolvedImg = charaFolder
              ? resolveAssociatedImage(charaFolder, shorthand, associated)
              : { filePath: "" };
            const imgInfo = resolvedImg.filePath ? readImageDimensions(resolvedImg.filePath) : null;
            const colors = getHitboxColors();
            const preview = buildSpriteHoverSvg(entry, colors, imgInfo);

            const md = new vscode.MarkdownString();
            md.isTrusted = true;
            md.appendMarkdown(`**${spriteName}** — ${preview.summary}\n\n`);
            md.appendMarkdown(`![${spriteName}](${preview.svgDataUri})\n\n`);
            const openArgs = encodeURIComponent(
              JSON.stringify([document.uri.toString(), spriteName])
            );
            md.appendMarkdown(
              `[Open in COL Editor](command:bbscript.openSpriteInCol?${openArgs})`
            );
            return new vscode.Hover(
              md,
              new vscode.Range(position.line, col, position.line, col + spriteName.length)
            );
          }
        }
      }
    }

    const argNames = argNamesByCommand[command] || [];
    const args = splitArgumentsWithOffsets(rawLine);
    const md = new vscode.MarkdownString();
    let hoverRange = null;
    let hasContent = false;

    // 2. Angle conversion hover (only for millidegree conversions, skip direct 1:1 values like atkAngle: 45)
    if (cfg.angleConversions && !/^atkAngle$/i.test(command)) {
      const isAngleCommand = ANGLE_COMMAND_PATTERNS.some((p) => p.test(command));
      for (let i = 0; i < args.length; i++) {
        const arg = args[i];
        if (position.character < arg.start || position.character > arg.end) continue;
        const argName = argNames[i] || "";
        const isAngleArg =
          isAngleCommand || /angle/i.test(argName) || /^rot/i.test(argName);
        if (!isAngleArg) continue;

        const numMatch = arg.text.match(/^(?:Val\()?\s*(-?\d+)\s*\)?$/);
        if (!numMatch) continue;
        const rawVal = Number(numMatch[1]);
        if (!Number.isFinite(rawVal) || rawVal === 0) continue;

        const degrees = rawVal / 1000;
        if (degrees === rawVal) continue;
        const degText = Number.isInteger(degrees)
          ? String(degrees)
          : degrees.toFixed(2).replace(/\.?0+$/, "");
        md.appendMarkdown(`**Angle:** \`${degText}°\``);
        hoverRange = new vscode.Range(position.line, arg.start, position.line, arg.end);
        hasContent = true;
        break;
      }
    }

    // 3. Instruction definitions & parameter descriptions on hover
    const instrDef = INSTRUCTIONS_BY_NAME.get(command) || null;
    const argDefs = Array.isArray(instrDef?.args) ? instrDef.args : [];
    if (cfg.paramInfoHover && instrDef) {
      const cmdStart = rawLine.indexOf(command);
      const cmdEnd = cmdStart + command.length;

      if (position.character >= cmdStart && position.character <= cmdEnd) {
        md.appendMarkdown(
          `${hasContent ? "\n\n" : ""}${formatInstructionDefinitionMarkdown(instrDef)}`
        );
        hoverRange = new vscode.Range(position.line, cmdStart, position.line, cmdEnd);
        hasContent = true;
      } else {
        for (let i = 0; i < args.length && i < argDefs.length; i++) {
          const arg = args[i];
          if (position.character < arg.start || position.character > arg.end) continue;
          const argDef = argDefs[i];
          const argName = argDef?.label || argNames[i] || `param${i}`;
          const typeLabel = formatArgTypeLabel(command, argDef);
          const header = typeLabel
            ? `**Argument:** \`${argName}\` *(${typeLabel})*`
            : `**Argument:** \`${argName}\``;
          const argBlock = argDef?.desc ? `${header}\n\n${argDef.desc}` : header;
          md.appendMarkdown(`${hasContent ? "\n\n" : ""}${argBlock}`);
          if (!hoverRange) {
            hoverRange = new vscode.Range(position.line, arg.start, position.line, arg.end);
          }
          hasContent = true;
          break;
        }
      }
    }

    return hasContent ? new vscode.Hover(md, hoverRange) : null;
  }
}

function registerCompletionProviders(context) {
  // 1. Main command/Val/Mem snippet provider
  const commandProvider = vscode.languages.registerCompletionItemProvider(
    "bbscript",
    {
      provideCompletionItems(document, position) {
        const line = document.lineAt(position.line).text;
        const before = line.substring(0, position.character);

        if (/Mem\([^)]*$/.test(before) || /Val\([^)]*$/.test(before) || /s(32|16)'[^']*$/.test(before)) {
          return [];
        }

        const cfg = getEditorFeatureConfig();
        const range = document.getWordRangeAtPosition(position);
        const word = range ? document.getText(range) : "";
        const items = [];

        if (before.includes(":") && !/\([^)]*$/.test(before)) {
          const valItem = new vscode.CompletionItem("Val", vscode.CompletionItemKind.Snippet);
          valItem.insertText = new vscode.SnippetString("Val(${1:0})");
          if (range) valItem.range = range;
          valItem.filterText = "Val";
          valItem.sortText = cfg.preferMemOverVal ? "000_b_Val" : "000_a_Val";

          const memItem = new vscode.CompletionItem("Mem", vscode.CompletionItemKind.Snippet);
          memItem.insertText = new vscode.SnippetString(`Mem(\${1|${VARIABLE_CHOICE_LIST}|})`);
          if (range) memItem.range = range;
          memItem.filterText = "Mem";
          memItem.sortText = cfg.preferMemOverVal ? "000_a_Mem" : "000_b_Mem";

          for (const candidate of [valItem, memItem]) {
            if (!word || candidate.label.toLowerCase().startsWith(word.toLowerCase())) {
              items.push(candidate);
            }
          }
        }

        for (const id in instructions) {
          const instr = instructions[id];
          if (!instr.name) continue;
          if (word && !instr.name.startsWith(word)) continue;

          const item = new vscode.CompletionItem(
            instr.name,
            vscode.CompletionItemKind.Snippet
          );
          item.insertText = new vscode.SnippetString(buildSnippetText(instr, cfg));
          if (range) item.range = range;
          item.filterText = instr.name;
          const firstLineDesc = (instr.desc || "").split("\n")[0].trim();
          item.detail = firstLineDesc
            ? `${formatInstructionSignature(instr)} — ${firstLineDesc}`
            : formatInstructionSignature(instr);
          item.documentation = new vscode.MarkdownString(
            formatInstructionDefinitionMarkdown(instr)
          );
          items.push(item);
        }

        return items;
      }
    },
    ".",
    ":",
    " "
  );

  // 2. Two-layer Mem(...) provider with unobtrusive free/used status + optional sort toggle
  const memProvider = vscode.languages.registerCompletionItemProvider(
    "bbscript",
    {
      provideCompletionItems(document, position) {
        const line = document.lineAt(position.line).text;
        const before = line.substring(0, position.character);

        const match = before.match(/Mem\(([^)]*)$/);
        if (!match) return undefined;

        let typedPrefix = match[1];
        const prefixStart = position.translate(0, -typedPrefix.length);
        let replaceEnd = position;
        const wordRange = document.getWordRangeAtPosition(position);
        if (wordRange && wordRange.end.isAfter(replaceEnd)) {
          replaceEnd = wordRange.end;
        }

        const activeEditor = vscode.window.activeTextEditor;
        const activeSelection =
          activeEditor && activeEditor.document === document
            ? activeEditor.selection
            : null;
        const isZeroPlaceholder =
          activeSelection &&
          !activeSelection.isEmpty &&
          activeSelection.start.isEqual(prefixStart) &&
          document.getText(activeSelection) === "0";
        const isTmpPlaceholder =
          activeSelection &&
          !activeSelection.isEmpty &&
          activeSelection.start.isEqual(prefixStart) &&
          document.getText(activeSelection) === "Tmp";

        if (isZeroPlaceholder || isTmpPlaceholder) {
          typedPrefix = "";
          replaceEnd = activeSelection.end;
        }

        const cfg = getEditorFeatureConfig();
        const replaceRange = new vscode.Range(prefixStart, replaceEnd);
        const prefixLower = typedPrefix.toLowerCase();

        const currentStructure = parseScriptStructure(document.getText());
        const { isEf, mainSource, efSource } = getCompanionBbsSources(document, context);
        const companionStruct = !isEf && efSource
          ? getParsedBbsSource(efSource)
          : isEf && mainSource
            ? getParsedBbsSource(mainSource)
            : null;
        const regUsage = scanRegisterUsage(currentStructure, position.line, [companionStruct]);

        return VARIABLE_NAMES
          .filter((name) => !prefixLower || name.toLowerCase().includes(prefixLower))
          .map((name) => {
            const status = regUsage.getStatus(name);
            const kind = status.used
              ? vscode.CompletionItemKind.Reference
              : vscode.CompletionItemKind.Variable;
            const item = new vscode.CompletionItem(
              { label: name, description: status.label },
              kind
            );
            item.insertText = name;
            item.filterText = isZeroPlaceholder ? `0 ${name}` : name;

            if (name === "Tmp") {
              item.sortText = "0000_Tmp";
            } else if (cfg.sortUnusedRegistersFirst) {
              item.sortText = `${status.used ? "0002" : "0001"}_${name}`;
            } else {
              item.sortText = `0001_${name}`;
            }

            item.range = replaceRange;
            return item;
          });
      }
    },
    "("
  );

  // Preserve Val -> Mem auto-suggest trigger when tabbing into Mem(0)
  let pendingMemSuggest = null;
  context.subscriptions.push(
    vscode.workspace.onDidChangeTextDocument((event) => {
      if (event.document.languageId !== "bbscript") return;
      for (const change of event.contentChanges) {
        if (!change.text) continue;
        const lineNum = change.range.start.line;
        if (lineNum >= event.document.lineCount) continue;
        const lineText = event.document.lineAt(lineNum).text;
        const cursorCol = change.range.start.character + change.text.length;
        const searchFrom = Math.max(0, change.range.start.character - 5);
        let memZeroIdx = lineText.indexOf("Mem(0)", searchFrom);
        if (memZeroIdx === -1) memZeroIdx = lineText.lastIndexOf("Mem(0)", cursorCol);
        if (memZeroIdx !== -1) {
          pendingMemSuggest = {
            uri: event.document.uri.toString(),
            line: lineNum,
            col: memZeroIdx + 4
          };
        }
      }
    }),
    vscode.window.onDidChangeTextEditorSelection((event) => {
      if (!pendingMemSuggest) return;
      const editor = event.textEditor;
      if (!editor || editor.document.languageId !== "bbscript") return;
      if (editor.document.uri.toString() !== pendingMemSuggest.uri) return;

      const sel = event.selections[0];
      if (!sel) return;

      if (sel.start.line === pendingMemSuggest.line && sel.start.character === pendingMemSuggest.col) {
        const selectedText = editor.document.getText(sel);
        if (selectedText === "0" || selectedText === "") {
          const target = pendingMemSuggest;
          pendingMemSuggest = null;
          setTimeout(() => {
            const active = vscode.window.activeTextEditor;
            if (!active || active.document.uri.toString() !== target.uri) return;
            const curSel = active.selection;
            if (!curSel || curSel.start.line !== target.line || curSel.start.character !== target.col) return;
            const curText = active.document.getText(curSel);
            if (curText !== "0" && curText !== "") return;
            vscode.commands.executeCommand("editor.action.triggerSuggest");
          }, 15);
        }
      } else if (sel.start.line !== pendingMemSuggest.line) {
        pendingMemSuggest = null;
      }
    })
  );

  // 3. Context-aware s32'...' completion provider
  const s32Provider = vscode.languages.registerCompletionItemProvider(
    "bbscript",
    {
      provideCompletionItems(document, position) {
        const line = document.lineAt(position.line).text;
        const before = line.substring(0, position.character);
        const prefixMatch = before.match(/s32'([^']*)$/);
        if (!prefixMatch) return undefined;

        const commandMatch = before.match(/^\s*(\w+):/);
        const command = commandMatch ? commandMatch[1] : "";
        const typedPrefix = prefixMatch[1];
        const replaceRange = new vscode.Range(
          position.translate(0, -typedPrefix.length),
          position
        );
        const cfg = getEditorFeatureConfig();

        // A. Sprites (character COL + CMN COL if loaded)
        if (command === "sprite") {
          const colFiles = [
            resolveColFileForBbs(document, context),
            resolveCmnColFileForBbs(document, context)
          ].filter(Boolean);
          if (colFiles.length === 0) return [];

          const seen = new Set();
          const candidates = [];
          for (const colPath of colFiles) {
            const colData = readColData(colPath);
            if (!colData) continue;
            const fileLabel = path.basename(colPath);
            for (const entry of colData.entries) {
              const name = typeof entry?.name === "string" ? entry.name : "";
              if (!name) continue;
              const lower = name.toLowerCase();
              if (seen.has(lower)) continue;
              seen.add(lower);
              if (!typedPrefix || lower.startsWith(typedPrefix.toLowerCase())) {
                candidates.push({ name, fileLabel });
              }
            }
          }

          candidates.sort((a, b) =>
            a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true })
          );

          return candidates.map(({ name, fileLabel }) => {
            const item = new vscode.CompletionItem(name, vscode.CompletionItemKind.File);
            item.insertText = name;
            item.range = replaceRange;
            item.filterText = name;
            item.sortText = "000_" + name.toLowerCase();
            item.detail = fileLabel;
            return item;
          });
        }

        const structure = parseScriptStructure(document.getText());
        const { isEf, mainSource, efSource, cmnSource } = getCompanionBbsSources(document, context);
        const mainStructure = mainSource ? getParsedBbsSource(mainSource) : structure;
        const efStructure = efSource ? getParsedBbsSource(efSource) : null;
        const cmnStructure = cfg.includeCmnEf && cmnSource ? getParsedBbsSource(cmnSource) : null;

        // B. Scoped labels (enclosing block only!)
        if (LABEL_COMMANDS.has(command)) {
          const container = findEnclosingContainer(structure, position.line);
          if (!container) return [];
          return container.labels.map((lbl) => {
            const item = new vscode.CompletionItem(
              { label: lbl.name, description: `label (${container.name})` },
              vscode.CompletionItemKind.Constant
            );
            item.insertText = lbl.name;
            item.range = replaceRange;
            item.sortText = `000_${lbl.name}`;
            return item;
          });
        }

        // C. Input-driven addGatlingOption / addWhiffCancelOption completion
        if (GATLING_COMMANDS.has(command)) {
          const roundInitInfo = parseRoundInitMoves(mainStructure);
          const items = [];
          const seenTargets = new Set();

          const sortedMoves = [...roundInitInfo.moves].sort(
            (a, b) => a.priorityBucket - b.priorityBucket || a.startLine - b.startLine
          );

          for (const move of sortedMoves) {
            const targetName = move.aliases[0] || move.name;
            if (!targetName) continue;
            const notations = move.notations || [];
            const primaryNotation = notations[0] || "";
            const stateTag =
              move.priorityBucket === 0
                ? "Grounded"
                : move.priorityBucket === 1
                  ? "Air"
                  : "Followup";

            // Ensure both typing notation ("214K") and typing state name ("KAO_SP08") match smoothly
            const dedupeKey = `${targetName}::${notations.join(",")}`;
            if (seenTargets.has(dedupeKey)) continue;
            seenTargets.add(dedupeKey);

            const item = new vscode.CompletionItem(
              {
                label: primaryNotation ? `${primaryNotation} → ${targetName}` : targetName,
                description: stateTag
              },
              vscode.CompletionItemKind.Method
            );
            item.insertText = targetName;
            item.range = replaceRange;
            item.filterText = `${notations.join(" ")} ${targetName} ${move.name}`;
            item.sortText = `${move.priorityBucket}_${String(move.startLine).padStart(5, "0")}`;
            item.detail = `${stateTag} (${move.name})`;
            items.push(item);
          }

          return items;
        }

        // D. Cross-file subroutine completion
        if (SUBROUTINE_CALL_COMMANDS.has(command)) {
          const items = [];
          const seen = new Set();
          const addFrom = (struct, sourceLabel, rank) => {
            if (!struct) return;
            for (const subName of struct.subroutineMap.keys()) {
              if (seen.has(subName)) continue;
              seen.add(subName);
              const item = new vscode.CompletionItem(
                { label: subName, description: sourceLabel },
                vscode.CompletionItemKind.Function
              );
              item.insertText = subName;
              item.range = replaceRange;
              item.sortText = `${rank}_${subName}`;
              items.push(item);
            }
          };

          addFrom(structure, "local", "0");
          if (!isEf) addFrom(efStructure, "EF", "1");
          else addFrom(mainStructure, "main", "1");
          if (cmnStructure) addFrom(cmnStructure, "CMNEF", "2");
          return items;
        }

        // E. Object-state completion (createObject*, sendSignal*, deactivateObjectByName*)
        if (OBJECT_STATE_COMMANDS.has(command)) {
          const items = [];
          const seen = new Set();
          const addStates = (struct, sourceLabel, rank) => {
            if (!struct) return;
            for (const stateName of struct.stateMap.keys()) {
              if (seen.has(stateName)) continue;
              seen.add(stateName);
              const item = new vscode.CompletionItem(
                { label: stateName, description: sourceLabel },
                vscode.CompletionItemKind.Module
              );
              item.insertText = stateName;
              item.range = replaceRange;
              item.sortText = `${rank}_${stateName}`;
              items.push(item);
            }
          };

          addStates(efStructure, "EF", "0");
          if (cmnStructure) addStates(cmnStructure, "CMNEF", "1");
          return items;
        }

        // F. General state commands
        if (STATE_COMMANDS.has(command)) {
          const items = [];
          for (const stateName of structure.stateMap.keys()) {
            const item = new vscode.CompletionItem(stateName, vscode.CompletionItemKind.Method);
            item.insertText = stateName;
            item.range = replaceRange;
            item.sortText = `000_${stateName}`;
            items.push(item);
          }
          return items;
        }

        return undefined;
      }
    },
    "'"
  );

  context.subscriptions.push(commandProvider, memProvider, s32Provider);
}

module.exports = {
  buildSnippetText,
  BbscriptFormattingProvider,
  BbscriptHoverProvider,
  registerCompletionProviders
};
