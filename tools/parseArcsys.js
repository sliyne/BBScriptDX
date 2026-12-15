const fs = require("fs");

/**
 * Parse ArcsysRonGGST.ron (JSON-formatted dataset) into instruction maps keyed by ID.
 * Keeps `parseArcsys(filePath)` compatible with build.js while preserving full argument
 * and enum/variable metadata via `parseArcsysFull(filePath)`.
 */
function parseArcsysFull(filePath) {
  const data = JSON.parse(fs.readFileSync(filePath, "utf8"));
  const rawInstructions = data.Instructions || {};
  const instructions = {};

  for (const [id, entry] of Object.entries(rawInstructions)) {
    if (!entry || typeof entry !== "object") continue;
    const desc = typeof entry.desc === "string" ? entry.desc.trim() : "";
    instructions[Number(id)] = {
      name: entry.name || "",
      arguments: Array.isArray(entry.arguments) ? entry.arguments : [],
      desc,
      indent: entry.indent ?? null
    };
  }

  return {
    instructions,
    variables: data.Variables || {},
    enums: data.Enums || {}
  };
}

function parseArcsys(filePath) {
  const { instructions } = parseArcsysFull(filePath);
  const withDesc = Object.values(instructions).filter((x) => x.desc).length;
  console.log(`Parsed ${withDesc} descriptions (${Object.keys(instructions).length} total entries)`);
  return instructions;
}

module.exports = { parseArcsys, parseArcsysFull };
