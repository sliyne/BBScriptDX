const path = require("path");
const vscode = require("vscode");
const { getColProvider } = require("../colEditor/registerColEditor");
const {
  SUBROUTINE_CALL_COMMANDS,
  LABEL_COMMANDS,
  OBJECT_STATE_COMMANDS,
  isEfFilePath,
  parseScriptStructure,
  findEnclosingContainer,
  parseRoundInitMoves,
  classifySubroutine,
  isGameplayRelevantEfState,
  collectMoveHierarchy
} = require("./bbsAnalysis");
const {
  getBbsCharacterCode,
  resolveColFileForBbs,
  getParsedBbsSource,
  getCompanionBbsSources,
  readColEntryNames
} = require("./bbsWorkspace");

function makeDestinationUri(targetUri, line, column) {
  return targetUri.with({ fragment: `L${line + 1},${column + 1}` });
}

function findS32OccurrencesInLine(lineText, allowedCommands) {
  const cmdMatch = lineText.match(/^\s*(\w+):/);
  if (!cmdMatch) return [];
  const command = cmdMatch[1];
  if (!allowedCommands.has(command)) return [];

  const results = [];
  const regex = /s32'([^']+)'/g;
  let match;
  while ((match = regex.exec(lineText))) {
    const value = match[1];
    const colStart = match.index + match[0].indexOf("'") + 1;
    results.push({
      command,
      value,
      startCol: colStart,
      endCol: colStart + value.length
    });
  }
  return results;
}

function provideCreateObjectLinks(document, context) {
  const links = [];
  const { isEf, mainSource, efSource, cmnSource } = getCompanionBbsSources(document, context);
  const currentStructure = parseScriptStructure(document.getText());
  const efStructure = efSource ? getParsedBbsSource(efSource) : null;
  const mainStructure = mainSource ? getParsedBbsSource(mainSource) : null;
  const cmnStructure = cmnSource ? getParsedBbsSource(cmnSource) : null;

  for (let lineNum = 0; lineNum < document.lineCount; lineNum++) {
    const lineText = document.lineAt(lineNum).text;
    const cmdMatch = lineText.match(/^\s*(\w+):/);
    if (!cmdMatch) continue;
    const command = cmdMatch[1];

    // 1. Object-state references (createObject*, sendSignalTo*, deactivateObjectByName*)
    if (OBJECT_STATE_COMMANDS.has(command)) {
      for (const occ of findS32OccurrencesInLine(lineText, OBJECT_STATE_COMMANDS)) {
        const range = new vscode.Range(lineNum, occ.startCol, lineNum, occ.endCol);
        let destUri = null;
        let loc = null;

        if (efStructure && efStructure.stateMap.has(occ.value)) {
          destUri = efSource.uri;
          loc = efStructure.stateMap.get(occ.value);
        } else if (/^cmn/i.test(occ.value) && cmnStructure && cmnStructure.stateMap.has(occ.value)) {
          destUri = cmnSource.uri;
          loc = cmnStructure.stateMap.get(occ.value);
        }

        if (destUri && loc) {
          const link = new vscode.DocumentLink(
            range,
            makeDestinationUri(destUri, loc.startLine, loc.selectionColumn)
          );
          link.tooltip = `Go to ${occ.value} in ${path.basename(destUri.fsPath)} (line ${loc.startLine + 1})`;
          links.push(link);
        }
      }
      continue;
    }

    // 2. Cross-file subroutine references
    if (SUBROUTINE_CALL_COMMANDS.has(command)) {
      for (const occ of findS32OccurrencesInLine(lineText, SUBROUTINE_CALL_COMMANDS)) {
        const range = new vscode.Range(lineNum, occ.startCol, lineNum, occ.endCol);
        let destUri = null;
        let loc = null;

        if (currentStructure.subroutineMap.has(occ.value)) {
          destUri = document.uri;
          loc = currentStructure.subroutineMap.get(occ.value);
        } else if (!isEf && efStructure && efStructure.subroutineMap.has(occ.value)) {
          destUri = efSource.uri;
          loc = efStructure.subroutineMap.get(occ.value);
        } else if (isEf && mainStructure && mainStructure.subroutineMap.has(occ.value)) {
          destUri = mainSource.uri;
          loc = mainStructure.subroutineMap.get(occ.value);
        } else if (
          /^cmn/i.test(occ.value) &&
          cmnStructure &&
          cmnStructure.subroutineMap.has(occ.value)
        ) {
          destUri = cmnSource.uri;
          loc = cmnStructure.subroutineMap.get(occ.value);
        }

        if (destUri && loc) {
          const link = new vscode.DocumentLink(
            range,
            makeDestinationUri(destUri, loc.startLine, loc.selectionColumn)
          );
          link.tooltip = `Go to subroutine ${occ.value} in ${path.basename(destUri.fsPath)} (line ${loc.startLine + 1})`;
          links.push(link);
        }
      }
      continue;
    }

    // 3. Scoped label links (restricted strictly to enclosing state or subroutine)
    if (LABEL_COMMANDS.has(command)) {
      const container = findEnclosingContainer(currentStructure, lineNum);
      if (!container) continue;
      for (const occ of findS32OccurrencesInLine(lineText, LABEL_COMMANDS)) {
        const labelLoc = container.labelMap.get(occ.value);
        if (!labelLoc) continue;
        const range = new vscode.Range(lineNum, occ.startCol, lineNum, occ.endCol);
        const link = new vscode.DocumentLink(
          range,
          makeDestinationUri(document.uri, labelLoc.line, labelLoc.column)
        );
        link.tooltip = `Go to label '${occ.value}' in ${container.name} (line ${labelLoc.line + 1})`;
        links.push(link);
      }
    }
  }

  return links;
}

/**
 * Provides scoped Definition targets for labels and cross-file subroutines/objects.
 */
class BbscriptDefinitionProvider {
  constructor(context) {
    this.context = context;
  }

  provideDefinition(document, position) {
    const lineText = document.lineAt(position.line).text;
    const cmdMatch = lineText.match(/^\s*(\w+):/);
    if (!cmdMatch) return null;
    const command = cmdMatch[1];

    const regex = /s32'([^']+)'/g;
    let targetValue = null;
    let m;
    while ((m = regex.exec(lineText))) {
      const start = m.index + m[0].indexOf("'") + 1;
      const end = start + m[1].length;
      if (position.character >= start && position.character <= end) {
        targetValue = m[1];
        break;
      }
    }
    if (!targetValue) return null;

    const structure = parseScriptStructure(document.getText());

    if (LABEL_COMMANDS.has(command)) {
      const container = findEnclosingContainer(structure, position.line);
      if (!container) return null;
      const labelLoc = container.labelMap.get(targetValue);
      if (!labelLoc) return null;
      return new vscode.Location(
        document.uri,
        new vscode.Position(labelLoc.line, labelLoc.column)
      );
    }

    if (SUBROUTINE_CALL_COMMANDS.has(command)) {
      const { isEf, mainSource, efSource, cmnSource } = getCompanionBbsSources(
        document,
        this.context
      );
      const sources = [
        { uri: document.uri, structure },
        !isEf && efSource ? { uri: efSource.uri, structure: getParsedBbsSource(efSource) } : null,
        isEf && mainSource ? { uri: mainSource.uri, structure: getParsedBbsSource(mainSource) } : null,
        /^cmn/i.test(targetValue) && cmnSource
          ? { uri: cmnSource.uri, structure: getParsedBbsSource(cmnSource) }
          : null
      ].filter(Boolean);

      for (const src of sources) {
        if (src.structure && src.structure.subroutineMap.has(targetValue)) {
          const loc = src.structure.subroutineMap.get(targetValue);
          return new vscode.Location(
            src.uri,
            new vscode.Position(loc.startLine, loc.selectionColumn)
          );
        }
      }
    }

    return null;
  }
}

/**
 * Filtered Outline provider with toggleable helper subroutines and nested beginLabel children.
 */
class BbscriptDocumentSymbolProvider {
  provideDocumentSymbols(document) {
    const config = vscode.workspace.getConfiguration("bbscript");
    const filterByRelevance = config.get("outline.filterByRelevance", true);
    const showHelpers = config.get("outline.showHelperSubroutines", true);
    const showLabels = config.get("outline.showLabels", true);

    const text = document.getText();
    const structure = parseScriptStructure(text);
    const filePath = document.uri.scheme === "file" ? document.uri.fsPath : "";
    const isEf = isEfFilePath(filePath);

    let includedMoves = null;
    if (filterByRelevance && !isEf) {
      const roundInitInfo = parseRoundInitMoves(structure);
      includedMoves = collectMoveHierarchy(structure, roundInitInfo, false).includedMoveStates;
    }

    const symbols = [];
    for (const container of structure.containers) {
      if (filterByRelevance) {
        if (container.kind === "subroutine") {
          const role = classifySubroutine(container, structure, isEf);
          if (role === "excluded" || role === "secondary_callback" || role === "attack_data") {
            continue;
          }
          if (role === "helper" && !showHelpers) {
            continue;
          }
        } else if (container.kind === "state") {
          if (isEf) {
            if (!isGameplayRelevantEfState(container)) continue;
          } else {
            if (!includedMoves || !includedMoves.has(container.name)) continue;
          }
        }
      }

      const endLine = Math.max(container.startLine, container.endLine ?? container.startLine);
      const endLineLen = document.lineAt(endLine).text.length;
      const startLineLen = document.lineAt(container.startLine).text.length;
      const fullRange = new vscode.Range(container.startLine, 0, endLine, endLineLen);
      const selCol = Math.min(container.selectionColumn, startLineLen);
      const selEndCol = Math.min(selCol + container.name.length, startLineLen);
      const selectionRange = new vscode.Range(
        container.startLine,
        selCol,
        container.startLine,
        selEndCol
      );

      const sym = new vscode.DocumentSymbol(
        container.name || "(unnamed)",
        container.kind === "subroutine" ? "subroutine" : "state",
        container.kind === "subroutine"
          ? vscode.SymbolKind.Function
          : vscode.SymbolKind.Method,
        fullRange,
        selectionRange
      );

      if (showLabels && container.labels.length > 0) {
        for (const lbl of container.labels) {
          if (lbl.line < container.startLine || lbl.line > endLine) continue;
          const lblLineLen = document.lineAt(lbl.line).text.length;
          const lblStart = Math.min(lbl.column, lblLineLen);
          const lblEnd = Math.min(lblStart + lbl.name.length, lblLineLen);
          const lblRange = new vscode.Range(lbl.line, 0, lbl.line, lblLineLen);
          const lblSel = new vscode.Range(lbl.line, lblStart, lbl.line, lblEnd);
          sym.children.push(
            new vscode.DocumentSymbol(
              lbl.name,
              "label",
              vscode.SymbolKind.Key,
              lblRange,
              lblSel
            )
          );
        }
      }

      symbols.push(sym);
    }

    return symbols;
  }
}

/**
 * Custom Moves sidebar TreeView showing Moves -> Followups/_exe/_Add -> Spawned EF Objects.
 */
class BbscriptMovesTreeProvider {
  constructor(context) {
    this.context = context;
    this._onDidChangeTreeData = new vscode.EventEmitter();
    this.onDidChangeTreeData = this._onDidChangeTreeData.event;
    this.lastBbsDocument = null;
  }

  refresh(document = null) {
    if (document && document.languageId === "bbscript") {
      this.lastBbsDocument = document;
    }
    this._onDidChangeTreeData.fire();
  }

  getActiveBbsDocument() {
    const active = vscode.window.activeTextEditor?.document;
    if (active && active.languageId === "bbscript") {
      this.lastBbsDocument = active;
      return active;
    }
    if (this.lastBbsDocument && !this.lastBbsDocument.isClosed) {
      return this.lastBbsDocument;
    }
    return vscode.workspace.textDocuments.find((doc) => doc.languageId === "bbscript") || null;
  }

  getTreeItem(element) {
    return element;
  }

  getChildren(element) {
    const doc = this.getActiveBbsDocument();
    if (!doc) {
      const empty = new vscode.TreeItem("Open a .bbs file to inspect moves");
      empty.collapsibleState = vscode.TreeItemCollapsibleState.None;
      return [empty];
    }

    const { mainSource, efSource, cmnSource } = getCompanionBbsSources(doc, this.context);
    if (!mainSource) return [];

    const mainStructure = getParsedBbsSource(mainSource);
    const efStructure = efSource ? getParsedBbsSource(efSource) : null;
    const cmnStructure = cmnSource ? getParsedBbsSource(cmnSource) : null;
    const roundInitInfo = parseRoundInitMoves(mainStructure);
    const hierarchy = collectMoveHierarchy(mainStructure, roundInitInfo, false);

    if (!element) {
      return hierarchy.moveRoots.map(({ stateName, moveInfo }) => {
        const followups = hierarchy.followupsByRoot.get(stateName) || [];
        const container = mainStructure.stateMap.get(stateName);
        const objects = container ? container.createdObjects : [];
        const hasChildren = followups.length > 0 || objects.length > 0;

        const item = new vscode.TreeItem(
          stateName,
          hasChildren
            ? vscode.TreeItemCollapsibleState.Collapsed
            : vscode.TreeItemCollapsibleState.None
        );
        const primaryNotation = moveInfo?.notations?.[0] || "";
        item.description = primaryNotation || (moveInfo?.characterState || "");
        item.tooltip = `${stateName}${primaryNotation ? ` (${primaryNotation})` : ""}`;
        item.contextValue = "bbscriptMove";
        item.iconPath = new vscode.ThemeIcon("symbol-method");
        item.moveData = {
          kind: "move",
          stateName,
          moveInfo,
          mainUri: mainSource.uri,
          followups,
          objects
        };
        if (container) {
          item.command = {
            command: "bbscript.revealBbsLocation",
            title: "Go to Move",
            arguments: [mainSource.uri, container.startLine, container.selectionColumn]
          };
        }
        return item;
      });
    }

    if (element.moveData?.kind === "move") {
      const children = [];
      for (const followupName of element.moveData.followups || []) {
        const container = mainStructure.stateMap.get(followupName);
        const fObjects = container ? container.createdObjects : [];
        const item = new vscode.TreeItem(
          followupName,
          fObjects.length > 0
            ? vscode.TreeItemCollapsibleState.Collapsed
            : vscode.TreeItemCollapsibleState.None
        );
        item.description = "followup / variant";
        item.contextValue = "bbscriptFollowup";
        item.iconPath = new vscode.ThemeIcon("arrow-right");
        item.moveData = {
          kind: "followup",
          stateName: followupName,
          objects: fObjects
        };
        if (container) {
          item.command = {
            command: "bbscript.revealBbsLocation",
            title: "Go to Followup",
            arguments: [mainSource.uri, container.startLine, container.selectionColumn]
          };
        }
        children.push(item);
      }

      for (const objRef of dedupeObjects(element.moveData.objects || [])) {
        children.push(makeObjectTreeItem(objRef.name, efSource, efStructure, cmnSource, cmnStructure));
      }
      return children;
    }

    if (element.moveData?.kind === "followup") {
      return dedupeObjects(element.moveData.objects || []).map((objRef) =>
        makeObjectTreeItem(objRef.name, efSource, efStructure, cmnSource, cmnStructure)
      );
    }

    return [];
  }
}

function dedupeObjects(list) {
  const seen = new Set();
  const out = [];
  for (const item of list) {
    if (seen.has(item.name)) continue;
    seen.add(item.name);
    out.push(item);
  }
  return out;
}

function makeObjectTreeItem(objName, efSource, efStructure, cmnSource, cmnStructure) {
  const item = new vscode.TreeItem(objName, vscode.TreeItemCollapsibleState.None);
  item.contextValue = "bbscriptObject";
  item.iconPath = new vscode.ThemeIcon("sparkle");

  let targetUri = null;
  let targetLoc = null;
  if (efStructure && efStructure.stateMap.has(objName)) {
    targetUri = efSource.uri;
    targetLoc = efStructure.stateMap.get(objName);
    item.description = path.basename(targetUri.fsPath);
  } else if (/^cmn/i.test(objName) && cmnStructure && cmnStructure.stateMap.has(objName)) {
    targetUri = cmnSource.uri;
    targetLoc = cmnStructure.stateMap.get(objName);
    item.description = "CMNEF.bbs";
  } else {
    item.description = "object";
  }

  if (targetUri && targetLoc) {
    item.command = {
      command: "bbscript.revealBbsLocation",
      title: "Go to Object State",
      arguments: [targetUri, targetLoc.startLine, targetLoc.selectionColumn]
    };
  }
  return item;
}

/**
 * Duplicate a move's addMove block, its registerMove entry (directly below original), and its beginState block.
 */
async function duplicateMoveAction(treeProvider, treeItem) {
  const doc = treeProvider.getActiveBbsDocument();
  if (!doc) return;

  let sourceStateName = treeItem?.moveData?.stateName;
  let moveInfo = treeItem?.moveData?.moveInfo;

  const { mainSource } = getCompanionBbsSources(doc, treeProvider.context);
  const targetDoc = mainSource
    ? await vscode.workspace.openTextDocument(mainSource.uri)
    : doc;
  const text = targetDoc.getText();
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text.split(/\r?\n/);
  const structure = parseScriptStructure(text);
  const roundInitInfo = parseRoundInitMoves(structure);

  if (!sourceStateName) {
    const candidates = roundInitInfo.moves
      .map((m) => m.aliases[0] || m.name)
      .filter((n) => structure.stateMap.has(n));
    if (candidates.length === 0) {
      vscode.window.showWarningMessage("No moves found in RoundInit to duplicate.");
      return;
    }
    sourceStateName = await vscode.window.showQuickPick(candidates, {
      placeHolder: "Select move to duplicate"
    });
    if (!sourceStateName) return;
  }

  if (!moveInfo) {
    moveInfo =
      roundInitInfo.moves.find(
        (m) => m.name === sourceStateName || m.aliases.includes(sourceStateName)
      ) || null;
  }

  const newMoveName = await vscode.window.showInputBox({
    prompt: `New state/move name for duplicate of ${sourceStateName}`,
    value: `${sourceStateName}_Copy`,
    validateInput: (val) => {
      const trimmed = val.trim();
      if (!trimmed || /\s|'/.test(trimmed)) {
        return "Enter a valid identifier without spaces or quotes.";
      }
      if (structure.stateMap.has(trimmed)) {
        return `State '${trimmed}' already exists.`;
      }
      return undefined;
    }
  });
  if (!newMoveName) return;
  const cleanName = newMoveName.trim();

  const stateContainer = structure.stateMap.get(sourceStateName);
  if (!stateContainer) {
    vscode.window.showErrorMessage(`Could not find beginState for '${sourceStateName}'.`);
    return;
  }

  const edits = [];

  // 1. Clone addMove block right after the source addMove block
  if (moveInfo) {
    const blockLines = lines.slice(moveInfo.startLine, moveInfo.endLine + 1);
    blockLines[0] = blockLines[0].replace(/s32'[^']*'/, `s32'${cleanName}'`);
    for (let i = 1; i < blockLines.length; i++) {
      if (/^\s*moveAlias:/.test(blockLines[i])) {
        blockLines[i] = blockLines[i].replace(/s32'[^']*'/, `s32'${cleanName}'`);
      }
    }
    const insertPos = new vscode.Position(
      moveInfo.endLine,
      lines[moveInfo.endLine].length
    );
    edits.push(vscode.TextEdit.insert(insertPos, eol + blockLines.join(eol)));
  }

  // 2. Insert registerMove directly BELOW each matching registerMove line
  const matchNames = new Set([sourceStateName]);
  if (moveInfo?.name) matchNames.add(moveInfo.name);
  let matchedReg = false;
  for (const reg of roundInitInfo.registerLines) {
    if (!matchNames.has(reg.name)) continue;
    matchedReg = true;
    const rawReg = lines[reg.line];
    const indent = rawReg.match(/^\s*/)[0];
    const insertPos = new vscode.Position(reg.line, rawReg.length);
    edits.push(
      vscode.TextEdit.insert(insertPos, `${eol}${indent}registerMove: s32'${cleanName}'`)
    );
  }
  if (!matchedReg && roundInitInfo.registerLines.length > 0) {
    const lastReg = roundInitInfo.registerLines[roundInitInfo.registerLines.length - 1];
    const rawReg = lines[lastReg.line];
    const indent = rawReg.match(/^\s*/)[0];
    edits.push(
      vscode.TextEdit.insert(
        new vscode.Position(lastReg.line, rawReg.length),
        `${eol}${indent}registerMove: s32'${cleanName}'`
      )
    );
  }

  // 3. Clone beginState ... endState directly below the source state
  const stateEnd = Math.max(stateContainer.startLine, stateContainer.endLine ?? stateContainer.startLine);
  const stateLines = lines.slice(stateContainer.startLine, stateEnd + 1);
  stateLines[0] = stateLines[0].replace(/s32'[^']*'/, `s32'${cleanName}'`);
  const stateInsertPos = new vscode.Position(stateEnd, lines[stateEnd].length);
  edits.push(vscode.TextEdit.insert(stateInsertPos, eol + eol + stateLines.join(eol)));

  const workspaceEdit = new vscode.WorkspaceEdit();
  workspaceEdit.set(targetDoc.uri, edits);
  await vscode.workspace.applyEdit(workspaceEdit);

  // Reveal newly created state in editor
  const updatedText = targetDoc.getText();
  const updatedStructure = parseScriptStructure(updatedText);
  const createdState = updatedStructure.stateMap.get(cleanName);
  const editor = await vscode.window.showTextDocument(targetDoc);
  if (createdState) {
    const pos = new vscode.Position(createdState.startLine, createdState.selectionColumn);
    editor.selection = new vscode.Selection(pos, pos);
    editor.revealRange(new vscode.Range(pos, pos), vscode.TextEditorRevealType.InCenter);
  }
  treeProvider.refresh(targetDoc);
}

/**
 * Sync cursor movement on sprite lines to an already-open COL Editor when toggled on.
 */
function setupColCursorSync(context, colProviderArg = null) {
  let timer = null;
  let lastSyncedKey = "";

  const trySyncEditor = (editor, force = false, explicitLine = null) => {
    const enabled = vscode.workspace
      .getConfiguration("bbscript")
      .get("colSync.followCursor", false);
    if (!enabled || !editor || editor.document.languageId !== "bbscript") {
      return;
    }

    const lineNum =
      explicitLine !== null
        ? explicitLine
        : editor.selection?.active?.line ?? -1;
    if (lineNum < 0 || lineNum >= editor.document.lineCount) return;

    const lineText = editor.document.lineAt(lineNum).text;
    const match = lineText.match(/^\s*sprite:\s*s32'([^']+)'/);
    if (!match) return;
    const spriteName = match[1].trim();
    if (!spriteName || spriteName === "null" || spriteName === "keep") {
      return;
    }

    const colProvider = colProviderArg || getColProvider() || context.__bbscriptColProvider;
    if (!colProvider || colProvider.editors.size === 0) {
      return;
    }

    const charCode = getBbsCharacterCode(editor.document);
    const syncKey = `${charCode}::${spriteName.toLowerCase()}`;
    if (!force && syncKey === lastSyncedKey) return;

    if (timer) clearTimeout(timer);
    timer = setTimeout(async () => {
      const synced = await colProvider.syncSpriteToOpenEditors(spriteName, charCode);
      if (synced) lastSyncedKey = syncKey;
    }, 45);
  };

  const subs = [
    vscode.window.onDidChangeTextEditorSelection((event) => {
      const line = event.selections?.[0]?.active?.line ?? null;
      trySyncEditor(event.textEditor, false, line);
    }),
    vscode.window.onDidChangeActiveTextEditor((editor) => {
      lastSyncedKey = "";
      if (editor) trySyncEditor(editor, true);
    }),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration("bbscript.colSync.followCursor")) {
        lastSyncedKey = "";
        const nowEnabled = vscode.workspace
          .getConfiguration("bbscript")
          .get("colSync.followCursor", false);
        if (nowEnabled && vscode.window.activeTextEditor) {
          trySyncEditor(vscode.window.activeTextEditor, true);
        }
      }
    })
  ];

  return vscode.Disposable.from(...subs);
}

module.exports = {
  provideCreateObjectLinks,
  BbscriptDefinitionProvider,
  BbscriptDocumentSymbolProvider,
  BbscriptMovesTreeProvider,
  duplicateMoveAction,
  setupColCursorSync
};
