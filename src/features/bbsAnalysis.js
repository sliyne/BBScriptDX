const path = require("path");

const BLOCK_PAIRS = {
  "if": ["endIf"],
  "ifNot": ["endIf"],
  "ifOperation": ["endIf"],
  "ifPlayerCharacter": ["endIf"],
  "ifOpponentCharacter": ["endIf"],
  "ifCharaID": ["endIf"],
  "ifOnFrame": ["endIf"],
  "ifPlayerAlive": ["endIf"],
  "ifEnemyPlayerAlive": ["endIf"],
  "ifGameMode": ["endIf"],
  "ifTrueInObject": ["endIf"],
  "ifNotInObject": ["endIf"],
  "ifOperationInObject": ["endIf"],
  "else": ["endElse", "endIf"],
  "upon": ["endUpon"],
  "beginState": ["endState"],
  "preSubroutineBegin": ["endSubroutine"],
  "postSubroutineBegin": ["endSubroutine"],
  "beginSubroutine": ["endSubroutine"],
  "runOnObject": ["endRunOnObject"],
  "eventControlObject": ["endRunOnObject"],
  "addMove": ["endMove"],
  "beginStylishComboSlot": ["endMove"],
  "beginMeshSet": ["endMeshSet"],
  "sfxSetBeginArg": ["sfxSetEnd"],
  "dramaticSetBegin": ["dramaticSetEnd"]
};

const BLOCK_ENDERS = new Set(Object.values(BLOCK_PAIRS).flat());

const IMPORTANT_MAIN_CALLBACKS = new Set([
  "RoundInit",
  "OnFrameStep",
  "OnActionBegin"
]);

const SUBROUTINE_CALL_COMMANDS = new Set([
  "callSubroutine",
  "callSubroutineWithArgs",
  "preSubroutineBegin",
  "postSubroutineBegin",
  "moveCallSubroutine",
  "moveConditionCheckSubroutine"
]);

const LABEL_COMMANDS = new Set([
  "gotoLabel",
  "gotoLabelRequests",
  "gotoLabelIf",
  "gotoLabelIfNot",
  "gotoLabelUpon",
  "gotoIfOperation",
  "gotoForLoop"
]);

const OBJECT_STATE_COMMANDS = new Set([
  "createObject",
  "createObjectWithArg",
  "sendSignalToAction",
  "sendSignalToOldestAction",
  "deactivateObjectByName",
  "deactivateObjectByNameExceptSelf",
  "deactivateObjectByNameAll"
]);

const STATE_TRANSITION_COMMANDS = new Set([
  "attackLockAction",
  "nextHitActionName",
  "addGatlingOption",
  "addWhiffCancelOption",
  "beginStylishComboSlot",
  "jumpToState",
  "jumpToStateIfNotSame",
  "jumpToStateIfNot",
  "jumpToStateKeepDamage"
]);

const EF_COMBAT_COMMANDS = new Set([
  "hit",
  "damage",
  "attackRange",
  "attackLevel",
  "specialAttack",
  "damagePercent",
  "modifyHP",
  "setProjectileDurability",
  "initializeDestroy",
  "destroyOnHit",
  "destroyOnEnemyDamage",
  "destroyOnEnemyGuard",
  "destroyOnClash",
  "attackReflect",
  "hitAirPushbackX",
  "hitAirPushbackY",
  "groundHitEffect",
  "airHitEffect"
]);

const NON_MOVE_PREFIXES = /^(?:Cmn|WSB_|Event)/i;
const EF_EXCLUDED_STATE_NAME = /^(?:ArcadeEvt|Cam_|camera|.*_Event$|.*_arcade_|.*_acd_|.*_camera|.*_BGM$|DUMMY$)/i;

const VAR_READ_COMMANDS = new Set([
  "if",
  "ifNot",
  "ifOperation",
  "ifOperationInObject",
  "ifTrueInObject",
  "ifNotInObject",
  "gotoLabelIf",
  "gotoLabelIfNot",
  "gotoIfOperation",
  "checkMoveFlag"
]);

const VAR_WRITE_COMMANDS = new Set([
  "storeValue",
  "storeValueInObject",
  "modifyVar",
  "modifyVar2",
  "modifyVarAfterOperation",
  "modifyVarAfterOperation2",
  "setRandom",
  "storeValueFromObject",
  "modifyHP"
]);

const ANGLE_COMMAND_PATTERNS = [
  /Angle/i,
  /^atkAngle$/i
];

/** Return true if filename indicates an effect/common-effect BBScript file (e.g. KAOEF.bbs, KAOEF_STYLISH.bbs, CMNEF.bbs). */
function isEfFilePath(filePath) {
  if (!filePath) return false;
  const base = path.basename(filePath, path.extname(filePath));
  return /(?:EF(?:_STYLISH)?|_STYLISH_EF)(?:_\d+)?$/i.test(base);
}

/** Return true if filename indicates CMNEF.bbs. */
function isCmnEfFilePath(filePath) {
  if (!filePath) return false;
  const base = path.basename(filePath, path.extname(filePath));
  return /^CMN(?:EF(?:_STYLISH)?|_STYLISH_EF)(?:_\d+)?$/i.test(base);
}

/** Extract character code prefix from a .bbs path (e.g. KAO from KAO.bbs, KAOEF.bbs, or KAO_STYLISH.bbs). */
function getCharacterCodeFromPath(filePath) {
  if (!filePath) return "";
  const base = path.basename(filePath, path.extname(filePath));
  return base
    .replace(/_\d+$/, "")
    .replace(/_STYLISH$/i, "")
    .replace(/EF$/i, "")
    .replace(/_STYLISH$/i, "")
    .replace(/_\d+$/, "");
}

/**
 * Count block openers and closers across lines cleanly without allocating full diagnostics.
 */
function countBlockBalance(lines) {
  let opens = 0;
  let closes = 0;
  for (const rawLine of lines) {
    const match = rawLine.match(/^\s*(\w+):/);
    if (!match) continue;
    const cmd = match[1];
    if (Object.prototype.hasOwnProperty.call(BLOCK_PAIRS, cmd)) opens += 1;
    else if (BLOCK_ENDERS.has(cmd)) closes += 1;
  }
  return { opens, closes, balanced: opens === closes };
}

/**
 * Minimal indentation-only formatter using BLOCK_PAIRS.
 * Returns formatted text, or null if block structure is unbalanced/mismatched so broken files are never corrupted.
 */
function formatBbscriptIndentation(text, indentUnit = "  ") {
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text.split(/\r?\n/);
  const stack = [];
  const out = new Array(lines.length);

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();
    if (!trimmed) {
      out[i] = "";
      continue;
    }

    const cmdMatch = trimmed.match(/^(\w+):/);
    const command = cmdMatch ? cmdMatch[1] : "";

    if (BLOCK_ENDERS.has(command)) {
      if (stack.length === 0) return null;
      const top = stack[stack.length - 1];
      if (!BLOCK_PAIRS[top].includes(command)) return null;
      stack.pop();
      out[i] = `${indentUnit.repeat(stack.length)}${trimmed}`;
      continue;
    }

    out[i] = `${indentUnit.repeat(stack.length)}${trimmed}`;
    if (command && Object.prototype.hasOwnProperty.call(BLOCK_PAIRS, command)) {
      stack.push(command);
    }
  }

  if (stack.length > 0) return null;
  const formatted = out.join(eol);
  return formatted === text ? null : formatted;
}

/**
 * Parse all top-level beginState and beginSubroutine blocks plus nested beginLabel entries and call/reference signals.
 */
function parseScriptStructure(text) {
  const lines = text.split(/\r?\n/);
  const containers = [];
  const localSubroutineCalls = new Set();
  let current = null;
  let roundInitContainer = null;

  for (let lineNum = 0; lineNum < lines.length; lineNum++) {
    const rawLine = lines[lineNum];
    const stateMatch = rawLine.match(/^\s*beginState:\s*s32'([^']*)'/);
    if (stateMatch) {
      if (current && current.endLine === null) {
        current.endLine = Math.max(current.startLine, lineNum - 1);
      }
      const quoteIdx = rawLine.indexOf("'");
      current = {
        kind: "state",
        name: stateMatch[1],
        startLine: lineNum,
        endLine: null,
        selectionColumn: quoteIdx >= 0 ? quoteIdx + 1 : 0,
        labels: [],
        labelMap: new Map(),
        calls: [],
        transitions: [],
        createdObjects: [],
        commands: [],
        memReads: [],
        memWrites: [],
        sprites: []
      };
      containers.push(current);
      continue;
    }

    const subMatch = rawLine.match(/^\s*beginSubroutine:\s*s32'([^']*)'/);
    if (subMatch) {
      if (current && current.endLine === null) {
        current.endLine = Math.max(current.startLine, lineNum - 1);
      }
      const quoteIdx = rawLine.indexOf("'");
      current = {
        kind: "subroutine",
        name: subMatch[1],
        startLine: lineNum,
        endLine: null,
        selectionColumn: quoteIdx >= 0 ? quoteIdx + 1 : 0,
        labels: [],
        labelMap: new Map(),
        calls: [],
        transitions: [],
        createdObjects: [],
        commands: [],
        memReads: [],
        memWrites: [],
        sprites: []
      };
      containers.push(current);
      if (subMatch[1] === "RoundInit") roundInitContainer = current;
      continue;
    }

    if (current && /^\s*endState:\s*$/.test(rawLine) && current.kind === "state") {
      current.endLine = lineNum;
      current = null;
      continue;
    }

    if (current && /^\s*endSubroutine:\s*$/.test(rawLine) && current.kind === "subroutine") {
      current.endLine = lineNum;
      current = null;
      continue;
    }

    const cmdMatch = rawLine.match(/^\s*(\w+):\s*(.*)$/);
    if (!cmdMatch) continue;
    const command = cmdMatch[1];
    const argsText = cmdMatch[2];

    const s32First = argsText.match(/s32'([^']*)'/);
    const strVal = s32First ? s32First[1] : null;

    if (SUBROUTINE_CALL_COMMANDS.has(command) && strVal) {
      localSubroutineCalls.add(strVal);
      if (current) current.calls.push(strVal);
    }

    if (!current) continue;
    current.commands.push({ command, line: lineNum, argsText });

    if (command === "beginLabel" && strVal !== null) {
      const quoteIdx = rawLine.indexOf("'");
      const entry = { name: strVal, line: lineNum, column: quoteIdx >= 0 ? quoteIdx + 1 : 0 };
      current.labels.push(entry);
      if (!current.labelMap.has(strVal)) current.labelMap.set(strVal, entry);
    }

    if (STATE_TRANSITION_COMMANDS.has(command) && strVal) {
      current.transitions.push(strVal);
    }

    if ((command === "createObject" || command === "createObjectWithArg") && strVal) {
      current.createdObjects.push({ name: strVal, line: lineNum });
    }

    if (command === "sprite" && strVal !== null) {
      current.sprites.push({ name: strVal, line: lineNum });
    }

    const memMatches = [...argsText.matchAll(/Mem\(\s*([A-Za-z_][A-Za-z0-9_]*)\s*\)/g)];
    if (memMatches.length > 0) {
      if (VAR_WRITE_COMMANDS.has(command)) {
        // First Mem argument is the destination target for standard store/modify instructions.
        current.memWrites.push({ name: memMatches[0][1], line: lineNum, command });
        for (let m = 1; m < memMatches.length; m++) {
          current.memReads.push({ name: memMatches[m][1], line: lineNum, command });
        }
      } else {
        for (const mm of memMatches) {
          current.memReads.push({ name: mm[1], line: lineNum, command });
        }
      }
    }
  }

  if (current && current.endLine === null) {
    current.endLine = Math.max(current.startLine, lines.length - 1);
  }

  return {
    lines,
    containers,
    stateMap: new Map(containers.filter(c => c.kind === "state").map(c => [c.name, c])),
    subroutineMap: new Map(containers.filter(c => c.kind === "subroutine").map(c => [c.name, c])),
    localSubroutineCalls,
    roundInitContainer
  };
}

/** Find the enclosing state or subroutine container for a 0-based line number. */
function findEnclosingContainer(structure, lineNum) {
  for (const container of structure.containers) {
    if (lineNum >= container.startLine && lineNum <= container.endLine) {
      return container;
    }
  }
  return null;
}

/**
 * Convert an array of INPUT_* enum values + characterState + flags inside an addMove block
 * into human fighting-game notations (e.g. ["214K"], ["6P"], ["j.S"], ["c.S"]).
 */
function deriveMoveNotations(moveInfo) {
  const inputs = moveInfo.inputs || [];
  let motion = "";
  let button = "";

  for (const rawInput of inputs) {
    if (!rawInput || rawInput === "INPUT_NONE") continue;
    if (/^INPUT_NOT_|^INPUT_DISALLOW_/.test(rawInput)) continue;

    const btnMatch = rawInput.match(/^INPUT_(?:PRESS|HOLD|RELEASE)_([PKSHDR])$/);
    if (btnMatch) {
      button = btnMatch[1];
      continue;
    }

    const motionMatch = rawInput.match(/^INPUT_(\d{2,})(?:_LONG|_FAST)?$/);
    if (motionMatch) {
      motion = motionMatch[1];
      continue;
    }

    if (/CHARGE_BACK_FORWARD/.test(rawInput) || rawInput === "INPUT_BACK_FORWARD") {
      motion = motion || "46";
      continue;
    }
    if (/CHARGE_DOWN_UP/.test(rawInput) || rawInput === "INPUT_DOWN_UP") {
      motion = motion || "28";
      continue;
    }

    if (!motion) {
      if (rawInput === "INPUT_ANY_FORWARD" || /^INPUT_6(?:_|$)/.test(rawInput)) motion = "6";
      else if (rawInput === "INPUT_ANY_BACK" || /^INPUT_4(?:_|$)/.test(rawInput)) motion = "4";
      else if (rawInput === "INPUT_ANY_DOWN" || /^INPUT_2(?:_|$)/.test(rawInput)) motion = "2";
      else if (rawInput === "INPUT_ANY_UP" || /^INPUT_8(?:_|$)/.test(rawInput)) motion = "8";
      else if (/^INPUT_([123456789])(?:_|$)/.test(rawInput)) motion = rawInput.match(/^INPUT_(\d)/)[1];
    }
  }

  if (!motion && !button) return [];

  const dir = motion || (button ? "5" : "");
  const btnNames = button === "H" ? ["H", "HS"] : button ? [button] : [""];
  const baseForms = btnNames.map((b) => `${dir}${b}`);

  const results = new Set(baseForms);
  const charState = (moveInfo.characterState || "").toUpperCase();
  const flags = moveInfo.flags || [];
  const isAir = charState === "JUMPING" || flags.includes("AIR");

  if (isAir) {
    for (const form of baseForms) results.add(`j.${form}`);
  }
  if (flags.includes("CLOSE_SLASH") && button === "S") {
    results.add("c.S");
    results.add("5S");
  }
  if (flags.includes("FAR_SLASH") && button === "S") {
    results.add("f.S");
    results.add("5S");
  }

  return Array.from(results);
}

/**
 * Parse RoundInit addMove ... endMove blocks and registerMove lines cleanly.
 */
function parseRoundInitMoves(structure) {
  const { lines, roundInitContainer } = structure;
  const moves = [];
  const registerLines = [];
  const aliasToMove = new Map();

  const scanStart = roundInitContainer ? roundInitContainer.startLine : 0;
  const scanEnd = roundInitContainer ? roundInitContainer.endLine : lines.length - 1;

  let activeMove = null;
  for (let lineNum = scanStart; lineNum <= scanEnd; lineNum++) {
    const rawLine = lines[lineNum];
    const addMatch = rawLine.match(/^\s*addMove:\s*s32'([^']*)'/);
    if (addMatch) {
      activeMove = {
        name: addMatch[1],
        startLine: lineNum,
        endLine: lineNum,
        characterState: "",
        moveType: "",
        inputs: [],
        flags: [],
        aliases: [],
        isFollowupMove: false,
        notations: []
      };
      moves.push(activeMove);
      continue;
    }

    if (activeMove) {
      if (/^\s*endMove:\s*$/.test(rawLine)) {
        activeMove.endLine = lineNum;
        activeMove.notations = deriveMoveNotations(activeMove);
        activeMove = null;
        continue;
      }

      const csMatch = rawLine.match(/^\s*characterState:\s*\(([^)]+)\)/);
      if (csMatch) activeMove.characterState = csMatch[1].trim();

      const mtMatch = rawLine.match(/^\s*moveType:\s*\(([^)]+)\)/);
      if (mtMatch) activeMove.moveType = mtMatch[1].trim();

      const inMatch = rawLine.match(/^\s*moveInput:\s*\(([^)]+)\)/);
      if (inMatch) activeMove.inputs.push(inMatch[1].trim());

      const flagMatch = rawLine.match(/^\s*addMoveFlag:\s*\(([^)]+)\)/);
      if (flagMatch) activeMove.flags.push(flagMatch[1].trim());

      const aliasMatch = rawLine.match(/^\s*moveAlias:\s*s32'([^']+)'/);
      if (aliasMatch) {
        activeMove.aliases.push(aliasMatch[1]);
        aliasToMove.set(aliasMatch[1], activeMove.name);
      }

      const followupMatch = rawLine.match(/^\s*isFollowupMove:\s*(-?\d+)/);
      if (followupMatch && Number(followupMatch[1]) === 1) {
        activeMove.isFollowupMove = true;
      }
      continue;
    }

    const regMatch = rawLine.match(/^\s*registerMove:\s*s32'([^']*)'/);
    if (regMatch) {
      registerLines.push({ name: regMatch[1], line: lineNum });
    }
  }

  for (const m of moves) {
    if (m.notations.length === 0) m.notations = deriveMoveNotations(m);
  }

  // Sort priority for shared inputs: 0 Grounded -> 1 Air -> 2 Followup
  function getPriorityBucket(move) {
    if (move.isFollowupMove) return 2;
    const isAir =
      move.characterState === "JUMPING" ||
      (move.flags && move.flags.includes("AIR"));
    return isAir ? 1 : 0;
  }

  for (const m of moves) {
    m.priorityBucket = getPriorityBucket(m);
  }

  return { moves, registerLines, aliasToMove };
}

/**
 * Determine whether a subroutine is an attack hit-data helper (e.g. KAO_SP10_NE_Atk, KAO_ULT03_DbD_ATK).
 */
function isAttackDataSubroutine(container) {
  if (!container || container.kind !== "subroutine") return false;
  if (/_atk$/i.test(container.name)) return true;
  let attackParamCount = 0;
  for (const cmd of container.commands) {
    if (
      cmd.command === "hit" ||
      cmd.command === "damage" ||
      cmd.command === "attackLevel" ||
      cmd.command === "initializeAttackCategory" ||
      cmd.command === "hitAirPushbackX" ||
      cmd.command === "groundHitEffect"
    ) {
      attackParamCount += 1;
    }
  }
  return attackParamCount >= 3 && container.commands.length <= 45;
}

/**
 * Classify a subroutine for Outline visibility in XXX.bbs or XXXEF.bbs.
 */
function classifySubroutine(container, structure, isEfFile) {
  const name = container.name;
  if (isEfFile) {
    if (/^Setup_ArcadeEvt/i.test(name)) return "excluded";
    const hasGameplayLogic = container.commands.some(
      (c) =>
        EF_COMBAT_COMMANDS.has(c.command) ||
        c.command === "modifyHP" ||
        c.command === "damagePercent"
    );
    if (hasGameplayLogic) return "important";
    return structure.localSubroutineCalls.has(name) ? "helper" : "important";
  }

  if (IMPORTANT_MAIN_CALLBACKS.has(name)) return "important";
  if (isAttackDataSubroutine(container)) return "attack_data";

  // Helper: locally called via callSubroutine* / move*Subroutine.
  if (structure.localSubroutineCalls.has(name)) return "helper";

  // Uncalled subroutines matching secondary engine hooks stay hidden.
  return "secondary_callback";
}

/**
 * Determine if an EF beginState container represents a gameplay-relevant object
 * rather than pure visual/camera/arcade boilerplate.
 */
function isGameplayRelevantEfState(container) {
  if (!container || container.kind !== "state") return false;
  if (EF_EXCLUDED_STATE_NAME.test(container.name)) return false;

  // 1. State name contains "obj" (case-insensitive)
  if (/obj/i.test(container.name)) return true;

  // 2. Contains hit / damage / combat / projectile instructions
  if (container.commands.some((c) => EF_COMBAT_COMMANDS.has(c.command))) {
    return true;
  }

  // 3. Modifies/controls non-local gameplay Mem(...) variables
  //    (Mem(ActReg*) is local/self-contained; ifOperationInObject / reads do not qualify.)
  for (const write of container.memWrites) {
    if (!/^ActReg\d+$/i.test(write.name) && write.name !== "Tmp") {
      return true;
    }
  }

  return false;
}

/**
 * Collect moves, reachable followups/_exe/_Add states, and per-move metadata for Outline + Moves Tree.
 */
function collectMoveHierarchy(structure, roundInitInfo, isEfFile) {
  if (isEfFile) {
    return {
      moveRoots: [],
      includedMoveStates: new Set(),
      followupsByRoot: new Map()
    };
  }

  const seedTargets = [];
  const seenSeed = new Set();
  const moveInfoByState = new Map();

  for (const move of roundInitInfo.moves) {
    const targets = move.aliases.length > 0 ? move.aliases : [move.name];
    for (const target of targets) {
      if (!target || NON_MOVE_PREFIXES.test(target) || target === "HomingJump") continue;
      if (!structure.stateMap.has(target)) continue;
      if (!seenSeed.has(target)) {
        seenSeed.add(target);
        seedTargets.push({ stateName: target, moveInfo: move });
      }
      if (!moveInfoByState.has(target)) moveInfoByState.set(target, move);
    }
  }

  const includedMoveStates = new Set(seenSeed);
  const followupsByRoot = new Map();
  const rootOfState = new Map();
  for (const { stateName } of seedTargets) {
    followupsByRoot.set(stateName, []);
    rootOfState.set(stateName, stateName);
  }

  // BFS outward across attack/cancel transitions
  const queue = seedTargets.map((s) => s.stateName);
  while (queue.length > 0) {
    const stateName = queue.shift();
    const stateContainer = structure.stateMap.get(stateName);
    if (!stateContainer) continue;
    const root = rootOfState.get(stateName) || stateName;

    for (const nextName of stateContainer.transitions) {
      if (!nextName || nextName === "_NEUTRAL" || NON_MOVE_PREFIXES.test(nextName)) continue;
      if (!structure.stateMap.has(nextName)) continue;
      if (!includedMoveStates.has(nextName)) {
        includedMoveStates.add(nextName);
        rootOfState.set(nextName, root);
        followupsByRoot.get(root).push(nextName);
        queue.push(nextName);
      }
    }
  }

  // Naming fallback for indirect _Add* / _exe variants whose base state is an included move
  for (const container of structure.containers) {
    if (container.kind !== "state") continue;
    if (includedMoveStates.has(container.name)) continue;
    if (NON_MOVE_PREFIXES.test(container.name)) continue;
    for (const seed of seenSeed) {
      if (
        container.name.startsWith(`${seed}_`) &&
        /_(?:Add|exe)\d*$/i.test(container.name)
      ) {
        includedMoveStates.add(container.name);
        followupsByRoot.get(seed).push(container.name);
        rootOfState.set(container.name, seed);
        break;
      }
    }
  }

  return {
    moveRoots: seedTargets,
    includedMoveStates,
    followupsByRoot,
    moveInfoByState
  };
}

/**
 * Scan Mem(...) reads and writes for unobtrusive free/used status in autocomplete.
 * - ActReg* is tracked per enclosing block/container (local to state/object).
 * - Other variables (PlayerVal*, CmnCharaReg*, ObjReg*, etc.) are tracked across the document (+ optional companion text).
 */
function scanRegisterUsage(structure, lineNum, companionStructures = []) {
  const enclosing = findEnclosingContainer(structure, lineNum);
  const localReads = new Set();
  const localWrites = new Set();

  if (enclosing) {
    for (const r of enclosing.memReads) localReads.add(r.name);
    for (const w of enclosing.memWrites) localWrites.add(w.name);
  }

  const globalReads = new Set();
  const globalWrites = new Set();
  const allStructures = [structure, ...companionStructures].filter(Boolean);

  for (const s of allStructures) {
    for (const c of s.containers) {
      for (const r of c.memReads) globalReads.add(r.name);
      for (const w of c.memWrites) globalWrites.add(w.name);
    }
  }

  return {
    getStatus(varName) {
      const isLocal = /^ActReg\d+$/i.test(varName);
      const reads = isLocal ? localReads : globalReads;
      const writes = isLocal ? localWrites : globalWrites;
      const hasR = reads.has(varName);
      const hasW = writes.has(varName);
      if (!hasR && !hasW) {
        return {
          used: false,
          scope: isLocal ? "state" : "script",
          label: isLocal ? "unused in block" : "unused"
        };
      }
      const mode = hasW && hasR ? "R/W" : hasW ? "W" : "R";
      return {
        used: true,
        scope: isLocal ? "state" : "script",
        label: isLocal ? `used (${mode} in block)` : `used (${mode})`
      };
    }
  };
}

/** Split raw comma-separated argument text into `{ text, startOffset, endOffset }` tokens. */
function splitArgumentsWithOffsets(rawLine) {
  const colonIdx = rawLine.indexOf(":");
  if (colonIdx < 0) return [];
  const argsStart = colonIdx + 1;
  const after = rawLine.slice(argsStart);
  const tokens = [];
  let cursor = 0;

  for (const part of after.split(",")) {
    const leadingWs = part.match(/^\s*/)[0].length;
    const trailingWs = part.match(/\s*$/)[0].length;
    const trimmed = part.trim();
    if (trimmed.length > 0) {
      tokens.push({
        text: trimmed,
        start: argsStart + cursor + leadingWs,
        end: argsStart + cursor + part.length - trailingWs
      });
    }
    cursor += part.length + 1;
  }
  return tokens;
}

module.exports = {
  BLOCK_PAIRS,
  BLOCK_ENDERS,
  IMPORTANT_MAIN_CALLBACKS,
  SUBROUTINE_CALL_COMMANDS,
  LABEL_COMMANDS,
  OBJECT_STATE_COMMANDS,
  STATE_TRANSITION_COMMANDS,
  ANGLE_COMMAND_PATTERNS,
  isEfFilePath,
  isCmnEfFilePath,
  getCharacterCodeFromPath,
  countBlockBalance,
  formatBbscriptIndentation,
  parseScriptStructure,
  findEnclosingContainer,
  deriveMoveNotations,
  parseRoundInitMoves,
  isAttackDataSubroutine,
  classifySubroutine,
  isGameplayRelevantEfState,
  collectMoveHierarchy,
  scanRegisterUsage,
  splitArgumentsWithOffsets
};
