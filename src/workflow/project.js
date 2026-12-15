const fs = require("fs");
const path = require("path");
const vscode = require("vscode");
const {
  getProjectName,
  getProjectConfigPath,
  ensureProjectFolders
} = require("./paths");
const { setProjectFolder } = require("./settings");
const { log, info } = require("./output");

async function selectProjectFolder(context) {
  const result = await vscode.window.showOpenDialog({
    canSelectFiles: false,
    canSelectFolders: true,
    canSelectMany: false,
    openLabel: "Select BBScript Project Folder"
  });

  if (!result || result.length === 0) {
    return;
  }

  const projectRoot = result[0].fsPath;
  await initializeProject(context, projectRoot);
}

async function initializeProject(context, projectRoot) {
  ensureProjectFolders(projectRoot);

  const configPath = getProjectConfigPath(projectRoot);

  if (!fs.existsSync(configPath)) {
    const config = {
      projectName: getProjectName(projectRoot)
    };

    fs.writeFileSync(configPath, JSON.stringify(config, null, 2), "utf8");
    log(`Created project config: ${configPath}`);
  }

  await setProjectFolder(context, projectRoot);
  info(`Selected BBScript project: ${projectRoot}`);
}

function loadProjectConfig(projectRoot) {
  const configPath = getProjectConfigPath(projectRoot);

  if (!fs.existsSync(configPath)) {
    return null;
  }

  return JSON.parse(fs.readFileSync(configPath, "utf8"));
}

module.exports = {
  selectProjectFolder,
  initializeProject,
  loadProjectConfig
};