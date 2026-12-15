const fs = require("fs");
const path = require("path");
const vscode = require("vscode");
const { getProjectFolder } = require("../workflow/settings");
const { getBbsRoot } = require("../workflow/paths");
const { parseScriptStructure, isEfFilePath, getCharacterCodeFromPath } = require("./bbsAnalysis");

const colCache = new Map();
const bbsStructureCache = new Map();

function getBbsCharacterCode(document) {
  if (!document || document.uri.scheme !== "file") return "";
  return getCharacterCodeFromPath(document.uri.fsPath);
}

function findBbsFilesRoot(filePath) {
  let current = path.dirname(filePath);
  while (true) {
    if (path.basename(current).toLowerCase() === "bbs files") return current;
    const parent = path.dirname(current);
    if (parent === current) return "";
    current = parent;
  }
}

function findFileRecursive(root, targetName) {
  if (!root || !fs.existsSync(root)) return "";
  const target = targetName.toLowerCase();
  const stack = [root];
  while (stack.length) {
    const current = stack.pop();
    let entries = [];
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const fullPath = path.join(current, entry.name);
      if (entry.isFile() && entry.name.toLowerCase() === target) return fullPath;
      if (entry.isDirectory() && entry.name !== ".bbscript Files") stack.push(fullPath);
    }
  }
  return "";
}

function resolveBbsCompanionFile(document, targetName, projectRoot = "") {
  if (!targetName) return "";
  if (document && document.uri.scheme === "file") {
    const sameDirectory = path.join(path.dirname(document.uri.fsPath), targetName);
    if (fs.existsSync(sameDirectory)) return sameDirectory;
    const bbsRoot = findBbsFilesRoot(document.uri.fsPath);
    if (bbsRoot) {
      const found = findFileRecursive(bbsRoot, targetName);
      if (found) return found;
    }
  }
  if (projectRoot) {
    const projectBbsRoot = getBbsRoot(projectRoot);
    if (fs.existsSync(projectBbsRoot)) {
      return findFileRecursive(projectBbsRoot, targetName);
    }
  }
  return "";
}

function getBbsVariantSuffix(document) {
  const baseName = path.basename(document.uri.fsPath, path.extname(document.uri.fsPath));
  const stylishSuffix = /_STYLISH(?:_EF|_\d+)?$/i.test(baseName) || /EF_STYLISH/i.test(baseName)
    ? "_STYLISH"
    : "";
  const numMatch = baseName.match(/(_\d+)$/);
  return `${stylishSuffix}${numMatch ? numMatch[1] : ""}`;
}

function getEfFileCandidates(document) {
  if (!document || document.uri.scheme !== "file") return [];
  const charCode = getBbsCharacterCode(document);
  if (!charCode) return [];
  const variantSuffix = getBbsVariantSuffix(document);
  const candidates = [`${charCode}EF${variantSuffix}.bbs`];
  if (variantSuffix) candidates.push(`${charCode}EF.bbs`);
  return candidates;
}

function getMainFileCandidates(document) {
  if (!document || document.uri.scheme !== "file") return [];
  if (!isEfFilePath(document.uri.fsPath)) return [];
  const charCode = getBbsCharacterCode(document);
  if (!charCode) return [];
  const variantSuffix = getBbsVariantSuffix(document);
  const candidates = [`${charCode}${variantSuffix}.bbs`];
  if (variantSuffix) candidates.push(`${charCode}.bbs`);
  return candidates;
}

function resolveColFileForBbs(document, context) {
  if (!document || document.uri.scheme !== "file") return "";
  const characterCode = getBbsCharacterCode(document);
  if (!characterCode) return "";
  const projectRoot = context ? getProjectFolder(context) || "" : "";
  return resolveBbsCompanionFile(document, `COL_${characterCode}.json`, projectRoot);
}

function resolveCmnColFileForBbs(document, context) {
  if (!document || document.uri.scheme !== "file") return "";
  const projectRoot = context ? getProjectFolder(context) || "" : "";
  return resolveBbsCompanionFile(document, "COL_CMN.json", projectRoot);
}

function readBbsSource(filePath, currentDocument) {
  if (!filePath) return null;
  const targetLower = filePath.toLowerCase();
  if (
    currentDocument &&
    currentDocument.uri.scheme === "file" &&
    currentDocument.uri.fsPath.toLowerCase() === targetLower
  ) {
    return { uri: currentDocument.uri, text: currentDocument.getText() };
  }
  const openDoc = vscode.workspace.textDocuments.find(
    (doc) => doc.uri.scheme === "file" && doc.uri.fsPath.toLowerCase() === targetLower
  );
  if (openDoc) {
    return { uri: openDoc.uri, text: openDoc.getText() };
  }
  try {
    return { uri: vscode.Uri.file(filePath), text: fs.readFileSync(filePath, "utf8") };
  } catch {
    return null;
  }
}

function getParsedBbsSource(source) {
  if (!source) return null;
  const key = source.uri.toString();
  const cached = bbsStructureCache.get(key);
  if (cached && cached.text === source.text) {
    return cached.structure;
  }
  const structure = parseScriptStructure(source.text);
  bbsStructureCache.set(key, { text: source.text, structure });
  return structure;
}

function getCompanionBbsSources(document, context) {
  const projectRoot = context ? getProjectFolder(context) || "" : "";
  const docPath = document && document.uri.scheme === "file" ? document.uri.fsPath : "";
  const isEf = isEfFilePath(docPath);

  let efSource = null;
  let mainSource = null;
  let cmnSource = null;

  if (!isEf) {
    for (const candidate of getEfFileCandidates(document)) {
      const p = resolveBbsCompanionFile(document, candidate, projectRoot);
      if (p) {
        efSource = readBbsSource(p, document);
        break;
      }
    }
    mainSource = document ? { uri: document.uri, text: document.getText() } : null;
  } else {
    efSource = document ? { uri: document.uri, text: document.getText() } : null;
    for (const candidate of getMainFileCandidates(document)) {
      const p = resolveBbsCompanionFile(document, candidate, projectRoot);
      if (p) {
        mainSource = readBbsSource(p, document);
        break;
      }
    }
  }

  const cmnPath = resolveBbsCompanionFile(document, "CMNEF.bbs", projectRoot);
  if (cmnPath) {
    cmnSource = readBbsSource(cmnPath, document);
  }

  return { isEf, mainSource, efSource, cmnSource };
}

function readColData(colPath) {
  if (!colPath) return null;
  try {
    const stat = fs.statSync(colPath);
    const cached = colCache.get(colPath);
    if (cached && cached.mtimeMs === stat.mtimeMs) {
      return cached.data;
    }
    const parsed = JSON.parse(fs.readFileSync(colPath, "utf8"));
    const entries = Array.isArray(parsed.entries) ? parsed.entries : [];
    const nameSet = new Set();
    const entryByLowerName = new Map();

    for (const entry of entries) {
      const name = typeof entry?.name === "string" ? entry.name : "";
      if (!name) continue;
      const lower = name.toLowerCase();
      nameSet.add(lower);
      if (!entryByLowerName.has(lower)) {
        entryByLowerName.set(lower, entry);
      }
    }

    const data = { colPath, entries, nameSet, entryByLowerName };
    colCache.set(colPath, { mtimeMs: stat.mtimeMs, data });
    return data;
  } catch {
    return null;
  }
}

function readColEntryNames(colPath) {
  const data = readColData(colPath);
  return data ? data.nameSet : new Set();
}

module.exports = {
  getBbsCharacterCode,
  resolveBbsCompanionFile,
  getEfFileCandidates,
  getMainFileCandidates,
  resolveColFileForBbs,
  resolveCmnColFileForBbs,
  readBbsSource,
  getParsedBbsSource,
  getCompanionBbsSources,
  readColData,
  readColEntryNames
};
