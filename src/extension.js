const vscode = require("vscode");
const path = require("path");

const selectProjectCommand = require("./commands/selectProject");
const setModFolderCommand = require("./commands/setModFolder");
const setCharaFolderCommand = require("./commands/setCharaFolder");
const extractParseCommand = require("./commands/extractParse");
const setSigSourceCommand = require("./commands/setSigSource");
const setRonOverrideCommand = require("./commands/setRonOverride");
const useDefaultRonCommand = require("./commands/useDefaultRon");
const { getRuntimeEnvironment } = require("./workflow/runtime");
const { getOutputChannel } = require("./workflow/output");
const debugAssetDiscoveryCommand = require("./commands/debugAssetDiscovery");
const rebuildReinjectCommand = require("./commands/rebuildReinject");
const packageCommand = require("./commands/package");
const deployCommand = require("./commands/deploy");
const rebuildPackageCommand = require("./commands/rebuildPackage");
const reformatCommand = require("./commands/reformatFiles");
const fullDeployCommand = require("./commands/fullDeploy");
const { SidebarViewProvider } = require("./ui/sidebarViewProvider");
const { registerColEditor } = require("./colEditor/registerColEditor");
const { applyUniversalThemeDefaults } = require("./theme");

const { BLOCK_PAIRS } = require("./features/bbsAnalysis");
const {
  getBbsCharacterCode,
  resolveColFileForBbs,
  resolveCmnColFileForBbs,
  readColEntryNames
} = require("./features/bbsWorkspace");
const {
  provideCreateObjectLinks,
  BbscriptDefinitionProvider,
  BbscriptDocumentSymbolProvider,
  BbscriptMovesTreeProvider,
  duplicateMoveAction,
  setupColCursorSync
} = require("./features/navigation");
const {
  buildSnippetText,
  BbscriptFormattingProvider,
  BbscriptHoverProvider,
  registerCompletionProviders
} = require("./features/editorFeatures");
const {
  validateDocument,
  BbscriptCodeActionProvider
} = require("./features/diagnostics");

function findSpriteReferences(document) {
  const references = [];
  const regex = /\bsprite\s*:\s*s32'([^']+)'\s*,/gi;
  for (let line = 0; line < document.lineCount; line += 1) {
    const text = document.lineAt(line).text;
    let match;
    while ((match = regex.exec(text))) {
      const full = match[0];
      const name = match[1];
      const relativeStart = full.indexOf(name);
      const start = match.index + relativeStart;
      references.push({
        name,
        range: new vscode.Range(line, start, line, start + name.length)
      });
    }
    regex.lastIndex = 0;
  }
  return references;
}

function getAvailableSpriteEntryNames(document, context) {
  const charColPath = resolveColFileForBbs(document, context);
  const cmnColPath = resolveCmnColFileForBbs(document, context);
  const charNames = charColPath ? readColEntryNames(charColPath) : new Set();
  const cmnNames = cmnColPath ? readColEntryNames(cmnColPath) : new Set();
  return { charColPath, cmnColPath, charNames, cmnNames };
}

function activate(context) {
  console.log("✅ BBScript extension active");

  applyUniversalThemeDefaults(context).catch((err) => {
    console.warn("Failed to apply universal BBScript theme defaults:", err);
  });

  context.subscriptions.push(
    vscode.commands.registerCommand("bbscript.applyDefaultTheme", async () => {
      await applyUniversalThemeDefaults(context, { overwrite: true });
      vscode.window.showInformationMessage(
        "Applied default BBScript color theme to VS Code User settings."
      );
    })
  );

  // Two-page workflow & editor settings sidebar
  const sidebarProvider = new SidebarViewProvider(context.extensionUri, context);
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider("bbscript.sidebar", sidebarProvider)
  );

  // COL custom editor
  const colProvider = registerColEditor(context);

  // Custom Moves sidebar tree view + reveal/duplicate commands
  const movesTreeProvider = new BbscriptMovesTreeProvider(context);
  context.subscriptions.push(
    vscode.window.registerTreeDataProvider("bbscript.movesTree", movesTreeProvider),
    vscode.commands.registerCommand(
      "bbscript.revealBbsLocation",
      async (uri, line, column = 0) => {
        const doc = await vscode.workspace.openTextDocument(uri);
        const editor = await vscode.window.showTextDocument(doc);
        const pos = new vscode.Position(line, column);
        editor.selection = new vscode.Selection(pos, pos);
        editor.revealRange(new vscode.Range(pos, pos), vscode.TextEditorRevealType.InCenter);
      }
    ),
    vscode.commands.registerCommand("bbscript.duplicateMove", async (treeItem) => {
      await duplicateMoveAction(movesTreeProvider, treeItem);
    })
  );

  // Sprite underlines & "Open in COL Editor" links
  const spriteLinkDecoration = vscode.window.createTextEditorDecorationType({
    textDecoration: "underline",
    cursor: "pointer"
  });

  function updateSpriteLinkDecorations(editor) {
    if (!editor || editor.document.languageId !== "bbscript") return;
    const { charNames, cmnNames } = getAvailableSpriteEntryNames(editor.document, context);
    if (charNames.size === 0 && cmnNames.size === 0) {
      editor.setDecorations(spriteLinkDecoration, []);
      return;
    }
    const ranges = findSpriteReferences(editor.document)
      .filter((ref) => {
        const lower = ref.name.toLowerCase();
        return charNames.has(lower) || cmnNames.has(lower);
      })
      .map((ref) => ref.range);
    editor.setDecorations(spriteLinkDecoration, ranges);
  }

  context.subscriptions.push(spriteLinkDecoration);
  context.subscriptions.push(
    vscode.commands.registerCommand("bbscript.openSpriteInCol", async (bbsUri, spriteName) => {
      const document = await vscode.workspace.openTextDocument(vscode.Uri.parse(bbsUri));
      const { charColPath, cmnColPath, charNames, cmnNames } = getAvailableSpriteEntryNames(
        document,
        context
      );
      const lower = String(spriteName).toLowerCase();
      let targetCol = "";
      if (charColPath && charNames.has(lower)) {
        targetCol = charColPath;
      } else if (cmnColPath && cmnNames.has(lower)) {
        targetCol = cmnColPath;
      } else if (!charColPath && !cmnColPath) {
        vscode.window.showWarningMessage(
          `Could not find COL_${getBbsCharacterCode(document)}.json for ${path.basename(document.uri.fsPath)}.`
        );
        return;
      } else {
        vscode.window.showWarningMessage(`No COL entry named ${spriteName} was found.`);
        return;
      }
      await vscode.commands.executeCommand(
        "bbscript.openColSprite",
        vscode.Uri.file(targetCol),
        String(spriteName)
      );
    })
  );

  // Document links (sprites + createObject*/sendSignal*/deactivate* + subroutines + scoped labels)
  context.subscriptions.push(
    vscode.languages.registerDocumentLinkProvider("bbscript", {
      provideDocumentLinks(document) {
        const spriteLinks = [];
        const { charNames, cmnNames } = getAvailableSpriteEntryNames(document, context);
        if (charNames.size > 0 || cmnNames.size > 0) {
          for (const ref of findSpriteReferences(document)) {
            const lower = ref.name.toLowerCase();
            if (!charNames.has(lower) && !cmnNames.has(lower)) continue;
            const args = encodeURIComponent(JSON.stringify([document.uri.toString(), ref.name]));
            const link = new vscode.DocumentLink(
              ref.range,
              vscode.Uri.parse(`command:bbscript.openSpriteInCol?${args}`)
            );
            link.tooltip = `Open ${ref.name} in COL Editor`;
            spriteLinks.push(link);
          }
        }
        return spriteLinks.concat(provideCreateObjectLinks(document, context));
      }
    })
  );

  // Scoped Definitions + Filtered Outline (re-registered when outline toggles change for live UI update)
  const symbolProvider = new BbscriptDocumentSymbolProvider();
  let symbolProviderRegistration = vscode.languages.registerDocumentSymbolProvider(
    "bbscript",
    symbolProvider
  );

  context.subscriptions.push(
    vscode.languages.registerDefinitionProvider("bbscript", new BbscriptDefinitionProvider(context)),
    vscode.languages.registerDocumentFormattingEditProvider("bbscript", new BbscriptFormattingProvider()),
    vscode.languages.registerHoverProvider("bbscript", new BbscriptHoverProvider(context)),
    vscode.languages.registerCodeActionsProvider("bbscript", new BbscriptCodeActionProvider(), {
      providedCodeActionKinds: [vscode.CodeActionKind.QuickFix]
    }),
    { dispose: () => symbolProviderRegistration.dispose() },
    setupColCursorSync(context, colProvider)
  );

  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration("bbscript.outline")) {
        symbolProviderRegistration.dispose();
        symbolProviderRegistration = vscode.languages.registerDocumentSymbolProvider(
          "bbscript",
          symbolProvider
        );
      }
    })
  );

  // Workflow commands
  context.subscriptions.push(
    vscode.commands.registerCommand("bbscript.selectProjectFolder", () =>
      selectProjectCommand.run(context)
    ),
    vscode.commands.registerCommand("bbscript.extractParse", () =>
      extractParseCommand.run(context)
    ),
    vscode.commands.registerCommand("bbscript.setModFolder", () =>
      setModFolderCommand.run(context)
    ),
    vscode.commands.registerCommand("bbscript.setCharaFolder", () =>
      setCharaFolderCommand.run(context)
    ),
    vscode.commands.registerCommand("bbscript.setSigSource", () =>
      setSigSourceCommand.run(context)
    ),
    vscode.commands.registerCommand("bbscript.setRonOverride", () =>
      setRonOverrideCommand.run(context)
    ),
    vscode.commands.registerCommand("bbscript.useDefaultRon", () =>
      useDefaultRonCommand.run(context)
    ),
    vscode.commands.registerCommand("bbscript.debugRuntimeEnvironment", () => {
      getOutputChannel().show(true);
      getRuntimeEnvironment(context);
    }),
    vscode.commands.registerCommand("bbscript.debugAssetDiscovery", () =>
      debugAssetDiscoveryCommand.run(context)
    ),
    vscode.commands.registerCommand("bbscript.rebuildReinject", () =>
      rebuildReinjectCommand.run(context)
    ),
    vscode.commands.registerCommand("bbscript.package", () =>
      packageCommand.run(context)
    ),
    vscode.commands.registerCommand("bbscript.deploy", () =>
      deployCommand.run(context)
    ),
    vscode.commands.registerCommand("bbscript.rebuildPackage", () =>
      rebuildPackageCommand.run(context)
    ),
    vscode.commands.registerCommand("bbscript.reformatFiles", () =>
      reformatCommand.run(context)
    ),
    vscode.commands.registerCommand("bbscript.fullDeploy", () =>
      fullDeployCommand.run(context)
    )
  );

  // Completions (commands, 2-layer Mem + free/used status, scoped/input-driven s32)
  registerCompletionProviders(context);

  // Diagnostics wiring
  const diagnosticCollection = vscode.languages.createDiagnosticCollection("bbscript");
  function updateDiagnostics(document) {
    if (!document || document.languageId !== "bbscript") return;
    diagnosticCollection.set(document.uri, validateDocument(document, context));
  }

  context.subscriptions.push(
    vscode.workspace.onDidOpenTextDocument((doc) => {
      updateDiagnostics(doc);
      const editor = vscode.window.visibleTextEditors.find(
        (candidate) => candidate.document.uri.toString() === doc.uri.toString()
      );
      if (editor) updateSpriteLinkDecorations(editor);
      if (doc.languageId === "bbscript") movesTreeProvider.refresh(doc);
    }),
    vscode.workspace.onDidChangeTextDocument((event) => {
      updateDiagnostics(event.document);
      const editor = vscode.window.visibleTextEditors.find(
        (candidate) => candidate.document.uri.toString() === event.document.uri.toString()
      );
      if (editor) updateSpriteLinkDecorations(editor);
      if (event.document.languageId === "bbscript") movesTreeProvider.refresh(event.document);
    }),
    vscode.workspace.onDidCloseTextDocument((doc) => diagnosticCollection.delete(doc.uri)),
    vscode.window.onDidChangeActiveTextEditor((editor) => {
      if (!editor) return;
      updateDiagnostics(editor.document);
      updateSpriteLinkDecorations(editor.document ? editor : null);
      if (editor.document.languageId === "bbscript") movesTreeProvider.refresh(editor.document);
    }),
    diagnosticCollection
  );

  vscode.workspace.textDocuments.forEach(updateDiagnostics);
  vscode.window.visibleTextEditors.forEach(updateSpriteLinkDecorations);
}

function deactivate() {}

module.exports = {
  activate,
  deactivate,
  BLOCK_PAIRS,
  buildSnippetText,
  validateDocument,
  provideCreateObjectLinks
};
