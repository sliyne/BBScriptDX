const fs = require("fs");
const path = require("path");
const { parseGGSTR } = require("./parseGGSTR.js");
const { parseArcsysFull } = require("./parseArcsys.js");

const rootDir = path.join(__dirname, "..");
const ronPath = path.join(rootDir, "resources", "default.ron");
const arcsysPath = path.join(rootDir, "data", "ArcsysRonGGST.ron");
const fallbackPath = path.join(rootDir, "data", "idNameWithDescription.json");
const outDir = path.join(rootDir, "generated");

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

/** Explicit descriptions rewritten cleanly for GGST / BBScript context. */
const EXPLICIT_DESCRIPTIONS = {
  3: "Explicitly ends the current `sprite:` block (note: named `endLabel:` in BBScript). Often used before loops or label control.",
  15: "Declares a subroutine block with the specified name. Must be closed with `endSubroutine:`.",
  16: "Ends a subroutine block (opened with `beginSubroutine:`, `preSubroutineBegin:`, or `postSubroutineBegin:`).",
  17: "Executes the named subroutine declared with `beginSubroutine:`.",
  45: "Evaluates `leftOperand <operation> rightOperand` using an `(OPERATION)` operator and stores the result in `Mem(Tmp)`.",
  52: "Evaluates `leftOperand <operation> rightOperand` and stores the result in `destination` (`Mem(varName)`). Does not modify `Mem(Tmp)`.",
  53: "Copies `sourceVar` from `sourceObject` into `destVar` on `destObject`.",
  54: "Applies `operation` to `targetVariable` using `modificationAmount` and stores the result back into `targetVariable` (does not modify `Mem(Tmp)`).",
  57: "Sets the object draw/update priority value.",
  75: "Calls the named subroutine while passing up to four arguments into `Mem(FuncArg0)`–`Mem(FuncArg3)`.",
  76: "Transitions immediately to the specified state while preserving current damage/hit state.",
  77: "Declares a hook subroutine that automatically runs immediately before the named subroutine. Must be closed with `endSubroutine:`.",
  78: "Declares a hook subroutine that automatically runs immediately after the named subroutine. Must be closed with `endSubroutine:`.",
  79: "Sets a subroutine's return value (stored internally and readable by the caller via `returnValue:`/return variable).",
  106: "Sets absolute horizontal X velocity (right is positive, left is negative, ignoring facing direction).",
  112: "Sets vertical Y velocity (moves every frame; positive is upward).",
  117: "Adds a random value between `min` and `max` to horizontal X velocity (direction-relative).",
  119: "Adds a random value between `min` and `max` to absolute horizontal X velocity (ignores facing direction).",
  171: "Sets the object to a random angle.",
  206: "Resets homing jump tracking parameters.",
  212: "Clamps or limits object inertia to the specified bounds/threshold.",
  247: "Initializes a projectile/attack object for Roman Cancel shockwave behavior.",
  271: "Triggers world stop (super freeze), pausing gameplay while stopping the attacker and/or defender for the specified frame durations.",
  274: "Cancels an active world stop / super freeze.",
  309: "Reduces the tension/burst-style gauge on the specified object by the given amount.",
  342: "Adds to the per-frame multiplicative alpha speed (1000 = 1.0/frame). (Legacy typo alias for `addAlphaColorSpeed`.)",
  402: "Executes a Shenron wish effect (legacy DBFZ command).",
  403: "Hides or restores the stage background (`1` = hide, `0` = show).",
  464: "Adds a random spherical speed offset between `min` and `max`.",
  478: "Updates an attached socket position with the specified toggle and mode/parameter.",
  517: "Requests an event BGM track (alternate 32-byte string version of `eventBgmRequest:`).",
  622: "Tests voice playback using the character's mouth-sync table.",
  713: "Resets damage parameters for the current attack back to defaults.",
  740: "Sets whether enemy hit uses armor / invulnerable armor behavior.",
  741: "Sets the damage scaling rate (percentage) applied when hitting enemy armor.",
  742: "Sets attacker and defender hitstop duration when hitting enemy armor.",
  874: "Restricts wall bounce so it only triggers during downward/knockdown trajectory (`0` = normal, `1` = down only).",
  884: "Sets the ground hit effect applied when the attack lands as a counter hit.",
  896: "Sets the air hit effect applied when the attack lands as a counter hit.",
  916: "Applies freeze/ice status parameters on hit.",
  917: "Sets the duration (in frames) of the freeze status effect on hit.",
  918: "Sets the freeze/slowdown duration when the attack lands as a counter hit.",
  919: "Makes the attack cause a soft knockdown on normal hit (`1` = enable, `0` = disable).",
  920: "Makes the attack cause a soft knockdown on counter hit (`1` = enable, `0` = disable).",
  948: "Disables wall break when the attack lands as a counter hit.",
  950: "Resets accumulated wall-splat/wall-break damage.",
  952: "Resets counter-hit wall damage.",
  968: "Sets the Red Roman Cancel slowdown/window duration on normal hit.",
  969: "Sets the Red Roman Cancel slowdown/window duration on counter hit.",
  1003: "Controls whether combo scaling is ignored for pushback X (`1` = ignore, `0` = use scaling).",
  1007: "Forces combo proration/scaling values for the next hit.",
  1023: "Sets the blockstun duration in frames when the attack is guarded.",
  1045: "Spawns a damage effect on hit at the specified position anchor using the named particle/effect.",
  1046: "Spawns a guard effect on block at the specified position anchor using the named particle/effect.",
  1051: "Sets the forward direction reference used for attack hit/knockback calculation.",
  1215: "Sets horizontal backdash speed.",
  1216: "Sets initial vertical backdash speed.",
  1217: "Sets gravity during a backdash.",
  1260: "Sets the proximity threshold distance for triggering Close Slash.",
  1329: "Adds a percentage modifier to RISC gauge gain.",
  1330: "Adds an entry to the stylish/nexus combo recipe text display.",
  1372: "Stylish normal-throw toggle flag (sets an internal flag on grounded normal throws and clears it after active throw frames).",
  1407: "Registers a move name for move list / stylish / input lookup.",
  1424: "Calls the specified subroutine when the move activates without causing an action state transition.",
  1429: "(Not usable) Delegates move availability judgment to the specified subroutine (deprecated/frozen).",
  1433: "Sets hit/blockstun condition requirements for move execution.",
  1451: "Registers a Stylish special move command slot inside an `addMove:` block (paired with `cmn_Stylish_Command`).",
  1637: "Registers an action state that can cancel this move on whiff (whiff cancel option).",
  1638: "Registers an action state that this move can gatling/cancel into.",
  1648: "Sets whiff cancel timing/next-state flag.",
  1650: "Enables or disables whiff canceling from the current move (`1` = enable, `0` = disable).",
  1651: "Enables or disables gatling cancels from the current move (`1` = enable, `0` = disable).",
  1652: "Enables or disables jump canceling (`1` = enable, `0` = disable).",
  1653: "Enables or disables special move canceling (`1` = enable, `0` = disable).",
  1670: "Initializes object/character state for round entry / intro.",
  1673: "Initializes throw execution parameters.",
  1701: "Clears common action control flags.",
  1703: "Plays lip/mouth animation using a long motion string (split across eight `s32'...'` string chunks).",
  1708: "Marks the end of an intro/outro demonstration sequence.",
  1710: "Marks a win/victory action.",
  1717: "Resets eyebrow facial expression to default.",
  1718: "Resets eye facial expression to default.",
  1719: "Resets mouth facial expression to default.",
  1720: "Links bone attachment or mesh index.",
  1748: "Starts a homing jump toward the opponent using the specified arc and speed parameters.",
  1749: "Starts a homing jump toward a specified target object.",
  1750: "Resets the homing jump counter.",
  1761: "Resets easy dash input buffer.",
  1766: "Sets whether the camera tracks self (`1` = enable, `0` = disable).",
  1767: "Toggles fast camera tracking mode (`1` = enable, `0` = disable).",
  1768: "Toggles disabling upper camera ceiling clamp (`1` = ignore ceiling, `0` = normal).",
  1769: "Toggles disabling side camera wall clamp (`1` = ignore walls, `0` = normal).",
  1790: "Modifies current HP by a percentage/rate and parameter.",
  1791: "Modifies current HP by a flat value (positive heals, negative damages).",
  1792: "Modifies current HP without allowing KO (clamps at minimum 1 HP).",
  1801: "Controls whether slow-motion finish stop is ignored (`1` = ignore, `0` = normal).",
  1802: "Sets a countdown timer (in frames) that triggers `demoEnd:` once elapsed (named `pushScreenOffsetBack` in `default.ron`, opcode `DemoTimer`).",
  1825: "Outputs a debug log string and up to two numeric values.",
  1892: "Hides or controls zero-display behavior for an EX/special gauge.",
  1908: "Sets the character's maximum health value.",
  1909: "Sets the character's current HP value.",
  1917: "Sends a signal with two numeric arguments to the target object.",
  1920: "Sets horizontal position using a percentage of screen width.",
  1921: "Sets vertical position using a percentage of screen height.",
  1956: "Sets object rotation angle according to facing direction.",
  2021: "Triggers or toggles point light test behavior.",
  2030: "Checks whether the previous state name matches the specified state string and writes the result to `Mem(Tmp)`.",
  2036: "Moves the current object to the specified position point on the target object.",
  2037: "Moves from a source position point to a target object's position point.",
  2038: "Adds smooth/eased X movement (nameraka move).",
  2039: "Sets smooth/eased X movement speed/target (nameraka move).",
  2040: "Sends a named signal event with target/parameter numbers.",
  2041: "Checks whether a named signal event was received and writes the result to `Mem(Tmp)`.",
  2042: "Requests Instant Kill background music.",
  2044: "Links a character/effect Unreal pawn blueprint by name.",
  2045: "Plays a 3D skeletal animation sequence by name.",
  2046: "Sets whether the current 3D animation loops (`1` = loop, `0` = play once).",
  2047: "Advances the 3D animation step.",
  2048: "Advances the 3D animation step by the specified amount/mode.",
  2049: "Sets the current playback frame of the 3D animation.",
  2050: "Reverses mesh/model facing display.",
  2051: "Sets mesh facing direction mode.",
  2052: "Plays a camera animation asset with start/blend/speed options.",
  2053: "Sets 3D animation stepping mode.",
  2054: "Stops spawning particles on linked particle systems.",
  2055: "Controls whether the 3D character/object model is visible (`1` = show, `0` = hide).",
  2056: "Resets or configures local time tracking.",
  2057: "Begins building or selecting a named mesh-part visibility set.",
  2058: "Adds a mesh name to the active mesh set.",
  2059: "Ends the current mesh set definition block.",
  2060: "Swaps active mesh visibility to the specified mesh set.",
  2061: "Clears the active mesh set configuration.",
  2062: "Applies/saves the current mesh set name.",
  2063: "Switches to the staged mesh set.",
  2064: "Sets the default mesh visibility set by name.",
  2065: "Resets the default mesh set back to initial state.",
  2066: "Applies the changed default mesh set.",
  2067: "Switches character material preset/set by name.",
  2068: "Resets material set back to default.",
  2069: "Starts automatic lip-sync playback.",
  2070: "Starts extended lip-sync playback with custom timing/blend options.",
  2071: "Stops automatic lip-sync playback.",
  2072: "Starts automatic eye-blink animation.",
  2073: "Starts extended eye-blink animation with custom interval options.",
  2074: "Stops automatic eye-blink animation.",
  2075: "Triggers a preset camera motion by name.",
  2076: "Starts a script-driven camera motion with position, rotation, and timing parameters.",
  2077: "Triggers screen/camera shake with named curve/preset and intensity/duration options.",
  2078: "Stops any active camera shake.",
  2079: "Moves the camera relative to an object using 3D position/rotation offsets, FOV, timing, and easing curves.",
  2080: "Aims the camera from a base object/offset toward a target object/offset with distance, blend %, FOV, and easing curves.",
  2081: "Aims the camera from a world-space offset toward a target object/offset with distance, blend %, FOV, and easing curves.",
  2082: "Links the common shared pawn.",
  2083: "Transitions screen diffusion filter intensity to a target level.",
  2084: "Opens the character's mouth by the specified amount.",
  2085: "Closes the character's mouth.",
  2086: "Overrides character rim/key light direction.",
  2087: "Resets overridden character light direction to stage default.",
  2088: "Stops active `moveCamera*` camera interpolation.",
  2089: "Plays a camera animation anchored at world coordinates.",
  2090: "Requests Instant Kill background music track.",
  2091: "Sets automatic animation reset mode.",
  2092: "Applies depth darkening effect level.",
  2093: "Links the match result / victory camera.",
  2094: "Sets match result screen position/rotation offsets.",
  2095: "Starts screen fade-out over the specified duration and color/mode.",
  2096: "Starts screen fade-in over the specified duration.",
  2097: "Resets camera back to standard gameplay framing.",
  2098: "Positions object horizontally between two objects.",
  2099: "Positions object vertically between two objects.",
  2100: "Pushes a screen coordinate offset.",
  2101: "Resets pushed screen coordinate offsets.",
  2102: "Stops looping the current animation.",
  2103: "Enables a secondary match-win victory action.",
  2104: "Ends the secondary match-win victory action.",
  2105: "Sets the fade-out time at the end of a match win sequence.",
  2106: "Stops active camera animation playback.",
  2107: "Locks or unlocks camera/screen scrolling position.",
  2108: "Changes mouth expression/shape by name.",
  2109: "Requests background music change by track name.",
  2110: "Changes main stage/battle BGM by name with transition option.",
  2111: "Sets additive scene tint RGB color.",
  2112: "Sets multiplicative scene tint RGB color.",
  2113: "Sets scene directional light RGB color.",
  2114: "Sets scene ambient RGB color.",
  2115: "Transitions diffusion filter saturation level.",
  2116: "Displays haiku/cutscene text UI (legacy Xrd feature).",
  2117: "Ends haiku display.",
  2118: "Switches audio/sound mix mode by name.",
  2119: "Forces diffusion filter to a specific intensity.",
  2120: "Initializes finish/KO camera sequence.",
  2121: "Requests a named finish camera sequence.",
  2122: "Enables or disables updating the scene capture texture.",
  2123: "Resets scene tint/light color overrides to stage defaults.",
  2124: "Toggles glare post-process display.",
  2125: "Sets glare tint color and intensity.",
  2126: "Resets glare color to default.",
  2127: "Sets glare alpha intensity.",
  2128: "Interpolates glare alpha toward a target value.",
  2129: "Sets glare size/radius parameters.",
  2130: "Sets glare screen/world position.",
  2131: "Starts radial/motion blur effect with intensity, center, and timing options.",
  2132: "Ends active blur effect.",
  2133: "Sets screen contrast post-process effect parameters.",
  2134: "Updates orthographic camera blend weight.",
  2135: "Applies directional wind force to cloth/physics.",
  2136: "Applies wind force with positional offset.",
  2137: "Pauses camera updates with transition/target settings.",
  2138: "Displays a cutscene/event dialogue message for the specified event character.",
  2139: "Switches a cutscene/event character to the specified action state.",
  2140: "Signals completion of the current cutscene/event step.",
  2141: "Creates an extra cutscene/event character mesh by ID, action/animation, position, and option.",
  2142: "Plays a pre-rendered event movie file by name.",
  2143: "Fades the event screen out over the specified frame duration.",
  2144: "Fades the event screen in over the specified frame duration.",
  2145: "Displays formatted text string during a cutscene event.",
  2146: "Fills the event screen overlay with the specified RGB color.",
  2147: "Adjusts event background music volume over a transition duration.",
  2148: "Sets orthographic camera blend weight during a cutscene event.",
  2149: "Queues an event message display after a delay.",
  2150: "Triggers final monitor/UI display state at the end of an event sequence.",
  2151: "Sets a drama/cutscene material scalar parameter by index.",
  2152: "Requests a cutscene/event BGM track with transition timing.",
  2153: "Selects or targets an event character/object for subsequent event commands.",
  2154: "Waits until asynchronous event asset loading finishes.",
  2155: "Loads an event asset or sub-file by name.",
  2156: "Stops active event lip-sync playback.",
  2157: "Links a common effect pawn by name.",
  2158: "Applies a material set when playing an animation.",
  2159: "Adds or subtracts Burst gauge by the specified flat amount.",
  2160: "Triggers Johnny treasure effect (legacy Xrd command).",
  2161: "Triggers gauge break/shatter visual parameters.",
  2162: "Modifies Burst gauge scaled by modifier.",
  2163: "Sets character placement type on the match results screen.",
  2164: "Triggers Burst/Overdrive UI gauge effect.",
  2165: "Triggers Burst screen shake.",
  2166: "Stores/retrieves camera state by slot.",
  2167: "Sets screen RGB/color saturation.",
  2168: "Enables/disables automatic landing visual effect (`1` = enable, `0` = disable).",
  2169: "Enables/disables automatic transition to landing state on touching the ground.",
  2170: "Enables/disables automatic speed reset on landing.",
  2171: "Enables or disables Far Slash transition (`1` = enable, `0` = disable).",
  2172: "Enables or disables automatic facing-direction input search.",
  2173: "Marks attack end delay timing.",
  2174: "Clears accumulated movement inertia.",
  2175: "Triggers floor dust/impact effect.",
  2176: "Plays impact/crash sound effect.",
  2177: "Plays footstep/shoe SFX at the specified position.",
  2178: "Plays footstep/shoe SFX for a specific shoe material type and position.",
  2180: "Resets secondary/other movement velocity.",
  2181: "Sets duration (in frames) for which world speed changes / slowdown are ignored.",
  2182: "Sets whether world speed scaling / hitstop is ignored (`1` = ignore, `0` = normal).",
  2183: "Sets invulnerability against Aegis Field.",
  2184: "Sets strike invulnerability on/off (`1` = strike invuln, `0` = vulnerable).",
  2185: "Sets throw invulnerability on/off (`1` = throw invuln, `0` = vulnerable).",
  2186: "Grants throw invulnerability for the specified number of frames.",
  2187: "Grants strike invulnerability for the specified number of frames.",
  2188: "Forces full invulnerability flag.",
  2189: "Sets Z-line (foreground/background depth lane) level for the object.",
  2190: "Adds or subtracts Tension gauge (`10000` = 100% meter).",
  1700: "Resets hair animation slots (`0` or `1`, blended across slots when supported).",
  1784: "Estimates wall-destruction damage dealt to the target opponent without applying it yet (`Mem(IsDeadWSBEstimateDmg)` and `wallBreakDamage:` use the last estimate).",
  2191: "Sets maximum destruction/hit count (`KowareCountMax`) for breakable/multi-hit objects.",
  2211: "Sets the maximum breakable object / hit count before destruction or expiration.",
  2192: "Sets free-cancel (nandemo cancel) active window duration.",
  2197: "Remaps an animation asset name to another name.",
  2198: "Clears animation name remapping table.",
  2200: "Generates a random integer and adds/applies across ranges.",
  2201: "Generates a random directional offset/value.",
  2202: "Stores a random integer between min and max into a variable/operand.",
  2203: "Controls automatic mid-air turn toward the opponent.",
  2204: "Controls whether inertia is preserved upon landing.",
  2205: "Configures Venom Ball formation/physics parameters (legacy Xrd command).",
  2206: "Sets Venom Ball behavior flag (legacy Xrd command).",
  2207: "Sets raw velocity based on collision/point control.",
  2228: "Hides object/model visibility with option flag.",
  2229: "Multiplies horizontal velocity by a percentage every frame.",
  2230: "Multiplies vertical velocity by a percentage every frame.",
  2231: "Starts object fade-out over the specified frames.",
  2232: "Clears landing recovery stiffness frames.",
  2233: "Applies global time-slow intensity/factor.",
  2234: "Enables Roman Cancel movement.",
  2235: "Sets Roman Cancel slowdown end time.",
  2236: "Sets Roman Cancel end time triggered on attack.",
  2237: "Initializes Roman Cancel state.",
  2238: "Sets object as high-priority draw/update object.",
  2239: "Ends active time slowdown when the attack hits.",
  2240: "Sets combo/damage proration applied during slowdown.",
  2241: "Adds duration to active slowdown.",
  2242: "Disables stage wall collision for the object (`1` = ignore wall, `0` = normal).",
  2243: "Displays subtitle text with duration.",
  2244: "Hides all other objects and characters except self (`1` = hide others, `0` = normal).",
  2245: "Registers or triggers an entry/intro action.",
  2246: "Applies automatic Y speed scaling (~66%) on hit.",
  2247: "Adds tension for Millia's hair mechanic (legacy Xrd command).",
  2248: "Applies hitstop duration.",
  2249: "Controls whether self can receive counter hits.",
  2250: "Moves an object from one object's position anchor to another object's position anchor.",
  2251: "Sets suction/pull active range.",
  2252: "Applies suction/pull toward target with range/strength parameters.",
  2253: "Sets oil mark range.",
  2254: "Controls whether this object ignores `hideAllButSelf:` filtering.",
  2255: "Controls ground freeze state.",
  2256: "Ignores ground freeze movement lock.",
  2257: "Controls whether the character/object can be pulled by suction.",
  2258: "Sets vertical suction pull rate.",
  2259: "Sets ground-landing suction pull rate.",
  2260: "Sets re-float behavior flag during suction.",
  2263: "Transfers damage taken by this object/minion back to its owner player.",
  2264: "Controls blinking collision/hurtbox display in training/debug.",
  2265: "Controls collision/box display mode.",
  2266: "Specifies a subroutine or state callback executed on sprite/cell change.",
  2267: "Temporarily overrides the character's shoe material SFX type.",
  2268: "Checks stage floor material attribute at the specified position.",
  2292: "Disables spawning guard effects on block (`1` = suppress, `0` = normal).",
  2293: "Keeps upward launch air-damage action flag.",
  2294: "Adds Tension value during a move.",
  2295: "Sets hitstop frames on the object.",
  2298: "Checks directional input with extended tolerance parameters.",
  2304: "Sets translucency sort priority for the specified mesh.",
  2305: "Sets a common material scalar parameter.",
  2306: "Configures dark-area sprite masking parameters.",
  2307: "Configures wide dark-area sprite masking parameters.",
  2308: "Defines a rectangular/ranged dark-area sprite mask with bone/socket and box parameters.",
  2309: "Defines an alternate ranged dark-area sprite mask.",
  2310: "Triggers a UI message ID.",
  2311: "Sets the valid hit target filter for attacks (`target` enum).",
  2312: "Sets inertia deceleration/acceleration rate.",
  2313: "Records/sets wall contact duration.",
  2314: "Ignores time-slow effects (`1` = ignore, `0` = affected).",
  2315: "Adds frames to the current sprite/cell duration.",
  2316: "Adds frames to remaining throw invulnerability.",
  2317: "Adds frames to remaining strike invulnerability.",
  2318: "Forces camera movement even during paused/frozen states.",
  2319: "Remaps a mesh set name to another name.",
  2320: "Clears mesh set name remapping.",
  2321: "Selects sprite variation based on incoming damage type.",
  2322: "Prevents starting cancel state transition.",
  2323: "Expands horizontal screen boundary width.",
  2324: "Assigns a sprite table for a mesh set.",
  2325: "Triggers ground impact screen shake.",
  2326: "Triggers scripted ground shake event.",
  2327: "Sets fallback sprite name if expected sprite is missing.",
  2328: "Extends blockstun/hitstun pushback/reel duration (nokezori enchou).",
  2329: "Modifies Tension balance (positive bonus / negative penalty) meter.",
  2330: "Adds flat Tension without meter-gain scaling.",
  2331: "Forces ground hit to transition into air damage state.",
  2332: "Increments ribbon/cloth volatile solver count.",
  2333: "Controls turning toward opponent on Roman Cancel.",
  2334: "Calculates distance (`X`, `Y`, `XY`, etc.) between two objects' anchor points into `Mem(Tmp)`.",
  2335: "Requests special move UI banner/callout.",
  2336: "Forces Positive Bonus state.",
  2337: "Specifies damage-reaction sprite override by name.",
  2338: "Interpolates global game speed to a target rate (`inFrame`/`stayFrame`/`outFrame`) with easing curves.",
  2339: "Applies current mesh change state.",
  2341: "Triggers extended camera shake with preset name, intensity/timing, and bone/socket.",
  2342: "Resolves M.O.M. mode item levels (legacy Xrd command).",
  2343: "Applies M.O.M. mode item status effects (legacy Xrd command).",
  2344: "Hides object during cutscenes/super animations.",
  2345: "Sets subtitle vertical top alignment.",
  2346: "Adds M.O.M. medals (legacy Xrd command).",
  2347: "Applies poison damage-over-time parameters.",
  2348: "Flashes red when taking damage.",
  2349: "Flashes white when taking damage.",
  2350: "Ignores self attack collision.",
  2351: "Sets CPU float target flag.",
  2353: "Marks whether the object/character can be struck during clash/vanish rush exchange (legacy DBFZ `Naguri` system).",
  2354: "Controls attacker clash/vanish rush interrupt state (legacy DBFZ `Naguri` system).",
  2358: "Prevents corner distance from reducing Tension balance.",
  2359: "Clears or resets buffered inputs.",
  2360: "Checks if the named move exists/is registered.",
  2361: "Disables crouching.",
  2362: "Checks the current state entry name against the specified string.",
  2363: "Controls stop startup frames (legacy/special stop).",
  2364: "Controls damage stop frames.",
  2365: "Checks whether current state entry was copied from the specified state name.",
  2366: "Disables guarding/blocking.",
  2367: "Marks this spawned object as a Ghost entity (`1` = true, `0` = false; legacy DBFZ/clone flag).",
  2368: "Marks this spawned object as Servant A (`1` = true, `0` = false; legacy minion/assist entity flag).",
  2369: "Marks this spawned object as Servant B (`1` = true, `0` = false; legacy minion/assist entity flag).",
  2370: "Marks this spawned object as Servant C (`1` = true, `0` = false; legacy minion/assist entity flag).",
  2371: "Checks whether the enemy is within the specified range bounds.",
  2372: "Applies dirty/mud stain visual flag (`Yogoreru`; legacy effect command).",
  2373: "Marks sprite to advance without stopping.",
  2374: "Controls inability to guard slash/Zan attacks (`1` = unblockable/disabled, `0` = normal; legacy flag).",
  2375: "Activates reverse/back-guard protection.",
  2377: "Checks last damage action name and air stun condition.",
  2378: "Sets match result positioning offset.",
  2379: "Enables range check during clash/rush exchange (legacy DBFZ `Naguri` command).",
  2380: "Sets next hit action name.",
  2404: "Flags object for proximity slash behavior.",
  2405: "Sets hit pushback behavior for object.",
  2406: "Configures Red Roman Cancel handling for the object.",
  2407: "Sets Red Roman Cancel duration for object.",
  2408: "Configures guard effect handling for object.",
  2409: "Sets object render sort priority.",
  2410: "Resets pushback speed.",
  2411: "Applies hitstop to the object.",
  2413: "Locks/fixes Tension balance value.",
  2414: "Suppresses KO/dead voice playback.",
  2415: "Sets tutorial camera mode.",
  2416: "Prevents pushback from resetting.",
  2419: "Begins a named SFX set with numeric parameter.",
  2420: "Begins a named SFX set.",
  2421: "Ends the active SFX set.",
  2422: "Starts display fade-out with duration and option.",
  2423: "Starts display fade-in with duration.",
  2424: "Triggers Z-Reflect physical bounce visual effect (legacy DBFZ command).",
  2425: "Sets visibility flags for battle HUD elements.",
  2426: "Forces player out/tag indicator icon display.",
  2427: "Records battle statistics event by name and numeric values.",
  2435: "Ignores oil status effect.",
  2436: "Clears hitstop caused by clash (sousai).",
  2437: "Grants strike armor against Aegis Field.",
  2438: "Forces Blue Roman Cancel availability.",
  2461: "Attaches an Unreal particle effect to a bone/socket with transform options.",
  2462: "Detaches attached particles.",
  2463: "Links a bone on the self skeleton to another bone.",
  2464: "Resets self bone linking.",
  2465: "Links a Blueprint visual effect asset by name.",
  2466: "Sets Blueprint effect parameters.",
  2469: "Sets input buffer window for jump cancels.",
  2470: "Adds in-game currency reserve.",
  2471: "Marks mission/tutorial attempt as Miss.",
  2472: "Marks mission/tutorial attempt as Good/Success.",
  2478: "Requests tag member swap (3v3 mode).",
  2479: "Sets assist/skill cooldown duration in frames.",
  2480: "Forces visual particle/effect override with ID and option.",
  2481: "Forces movement particle/effect override.",
  2482: "Sets forced visual effect intensity/playback rate.",
  2483: "Requests assist attack from partner (3v3 mode).",
  2484: "Requests ultimate/super assist attack from partner (3v3 mode).",
  2485: "Initializes Ultra Instinct / dodge-vanish evasion state (legacy DBFZ `Mikiwame` command).",
  2486: "Controls transitioning directly from skill finish into a knockdown loop (`1` = enable, `0` = normal).",
  2487: "Executes body-change / character swap state (legacy DBFZ Captain Ginyu command).",
  2488: "Copies an operand/variable value from the parent object.",
  2489: "Copies an operand/variable value from the owner player.",
  2490: "Performs a linear script-driven camera move.",
  2491: "Requests assist cut-in graphic.",
  2492: "Sets visibility of player-out icon.",
  2493: "Links model from self team member.",
  2494: "Links model from enemy team member.",
  2495: "Links the Unreal pawn belonging to a team sub-member (3v3 mode).",
  2496: "Positions team sub-members for round entry / intro (3v3 mode).",
  2497: "Toggles visibility of the specified team sub-member during round entry (3v3 mode).",
  2498: "Conditional branch checking whether an operand/variable is non-zero inside another object (`OBJECT_ID`).",
  2499: "Conditional branch checking whether an operand/variable is zero/`false` inside another object (`OBJECT_ID`).",
  2500: "Conditional branch evaluating `leftOperand <operation> rightOperand` inside another object (`OBJECT_ID`).",
  2501: "Handles defeated/calm transition flag.",
  2502: "Triggers round-start background transition.",
  2511: "Starts the interactive HUD tutorial overlay.",
  2512: "Initializes character name from character ID.",
  2513: "Conditional branch checking whether the character matches the specified character ID string.",
  2514: "Initializes character voice name bank.",
  2515: "Sets voice character name from character ID.",
  2516: "Sets Overdrive camera/move offset.",
  2517: "Requests Overdrive battle live sequence.",
  2518: "Plays facial animation index.",
  2519: "Ignores `hideAllButSelf:` visibility hiding for this object.",
  2520: "Sets foreground near Z-line scale multiplier.",
  2521: "Resets Z-line near scale multiplier to default.",
  2522: "Controls whether bone transforms ignore object pause/hitstop (`1` = ignore, `0` = pause with object).",
  2523: "Offsets a named skeletal bone's position `(X, Y, Z)` over `Frames` with interpolation and delay.",
  2524: "Rotates a named skeletal bone `(X, Y, Z)` over `Frames` with interpolation and delay.",
  2525: "Controls whether Z-line scaling/offset is ignored (`1` = ignore, `0` = normal).",
  2526: "Configures slow/stepped sprite animation blending parameters.",
  2527: "Sets default slow/stepped sprite animation parameters.",
  2528: "Starts a queued `moveCamera*` camera interpolation sequence.",
  2529: "Sets the base anchor object (`CO_TYPE`) for `moveCamera*` camera positioning.",
  2530: "Sets the look-at target object (`CO_TYPE`) for `moveCamera*` camera aiming.",
  2554: "Resets `moveCamera*` tracks back to gameplay camera.",
  2559: "Scales a named skeletal bone `(X, Y, Z)` over `Frames` with interpolation and delay.",
  2560: "Enables or adjusts cinemascope black bars.",
  2561: "Enables target-tracking camera mode for `moveCamera*`.",
  2562: "Disables target-tracking camera mode for `moveCamera*`.",
  2563: "Enables target-tracking camera mode with blend duration and curve name.",
  2564: "Disables target-tracking camera mode with blend duration and curve name.",
  2565: "Stops `moveCamera*` interpolation with frame/curve options.",
  2566: "Sets target-tracking camera roll angle over in/stay/out frames with easing curves.",
  2567: "Plays a named camera animation within the `moveCamera*` system.",
  2571: "Sets screen center offset parameters.",
  2572: "Moves the camera along a named spline asset.",
  2574: "Controls camera up-vector tracking over in/stay/out frames with easing curves.",
  2575: "Applies an orthographic projection curve.",
  2576: "Sets a material parameter back to its default or specified baseline value.",
  2577: "Pauses updates for common material parameters.",
  2578: "Resets material overrides when the action state changes (`1` = reset, `0` = keep).",
  2579: "Displays or clears a HUD status icon.",
  2580: "Updates object transforms/behavior without visual mesh display.",
  2581: "Overrides socket/bone link mapping between two bones.",
  2582: "Resets overwritten bone link mapping.",
  2583: "Locks a mesh to follow a target mesh/bone.",
  2584: "Unlocks a locked mesh.",
  2585: "Attaches a pawn actor to a socket.",
  2586: "Detaches attached pawn actor from its socket.",
  2587: "Sets particle time slowdown factor.",
  2588: "Controls area color blending post-process effect.",
  2589: "Triggers a named post-process effect with weight/duration.",
  2590: "Adjusts scene light direction parameter.",
  2591: "Stops/finishes slow sprite animation blending with fallback parameters.",
  2592: "Controls blending toward camera-relative lighting direction.",
  2593: "Sets slow-motion movement rate.",
  2594: "Checks stats skill condition.",
  2595: "Sets stats tracking action name."
};

/** Technical argument names & clear per-arg documentation overrides. */
const EXPLICIT_ARG_DEFS = {
  0: {
    args: [{ label: "stateName", desc: "Action/state identifier (`s32'...'`, max 31 characters). Closed by `endState:`." }]
  },
  2: {
    args: [
      { label: "spriteName", desc: "Sprite/jon entry name (`s32'...'`, or `s32'null'` / `s32'keep'`)." },
      { label: "durationFrames", desc: "Duration to hold this sprite in frames (at 60 fps)." }
    ]
  },
  4: {
    args: [{ label: "condition", desc: "Boolean value or variable (`Val(n)` or `Mem(varName)`); executes the block when non-zero." }]
  },
  6: {
    args: [
      { label: "operation", desc: "Comparison operator (`(OPERATION)` enum such as `(OP2_Eq)`, `(OP2_Gt)`, `(OP2_Lt)`)." },
      { label: "leftOperand", desc: "Left-hand value or variable (`Val(n)` or `Mem(varName)`)." },
      { label: "rightOperand", desc: "Right-hand value or variable (`Val(n)` or `Mem(varName)`)." }
    ]
  },
  7: {
    args: [{ label: "condition", desc: "Boolean value or variable (`Val(n)` or `Mem(varName)`); executes the block when `0` (false)." }]
  },
  8: {
    args: [{ label: "characterCode", desc: "3-letter character ID to match against the opponent (e.g. `s16'SOL'`, `s16'KAO'`)." }]
  },
  13: {
    args: [
      { label: "label", desc: "Target label declared with `beginLabel:` in the same state (`s32'...'`)." },
      { label: "operation", desc: "Comparison operator (`(OPERATION)` enum)." },
      { label: "leftOperand", desc: "Left-hand value or variable (`Val(n)` or `Mem(varName)`)." },
      { label: "rightOperand", desc: "Right-hand value or variable (`Val(n)` or `Mem(varName)`)." }
    ]
  },
  15: {
    args: [{ label: "subroutineName", desc: "Subroutine identifier (`s32'...'`, max 31 characters). Closed by `endSubroutine:`." }]
  },
  17: {
    args: [{ label: "subroutineName", desc: "Name of the subroutine to invoke (`s32'...'`)." }]
  },
  27: {
    args: [{ label: "stateName", desc: "Target action state name (`s32'...'`, max 31 characters). Avoid requesting engine common actions directly." }]
  },
  28: {
    args: [{ label: "stateName", desc: "Target action state name (`s32'...'`); only transitions if not already in `stateName`." }]
  },
  29: {
    args: [
      { label: "requiredCurrentState", desc: "Required current state name (`s32'...'`) for the transition to occur." },
      { label: "nextState", desc: "Target action state name (`s32'...'`) to transition into." }
    ]
  },
  30: {
    args: [{ label: "characterCode", desc: "3-letter character ID to match against the player character (e.g. `s16'SOL'`, `s16'KAO'`)." }]
  },
  31: { labels: ["label", "operation", "leftType", "leftOperand", "rightType", "rightOperand"] },
  33: {
    labels: ["stateName", "stackSlot", "iteratorType", "iteratorVar"],
    descs: [
      "Target action state name (`s32'...'`) to search for among active objects.",
      "Numeric stack destination/slot index (`CO_STACK0`..`CO_STACK7`, or target object slot).",
      "Operand mode for `iteratorVar` (`0` = literal, `2` = variable ID).",
      "Search iterator/start index (initialized to `0`, selects the Nth matching object from the top)."
    ]
  },
  36: { labels: ["interruptType", "triggerParam"] },
  37: { labels: ["interruptType", "triggerParam"] },
  39: {
    args: [{ label: "frameIndex", desc: "Target frame count inside `ON_IDLING` (`Val(n)` or `Mem(varName)`, compared against `Mem(OnIdlingTime)`)." }]
  },
  44: { labels: ["operation", "operandType", "operand"] },
  45: {
    args: [
      { label: "operation", desc: "Arithmetic/logical/comparison operator (`(OPERATION)` enum)." },
      { label: "leftOperand", desc: "Left-hand value or variable (`Val(n)` or `Mem(varName)`)." },
      { label: "rightOperand", desc: "Right-hand value or variable (`Val(n)` or `Mem(varName)`)." }
    ]
  },
  46: {
    args: [
      { label: "destination", desc: "Target variable to overwrite (`Mem(varName)`)." },
      { label: "source", desc: "Source value or variable to copy (`Val(n)` or `Mem(varName)`)." }
    ]
  },
  50: {
    args: [
      { label: "value", desc: "Input value or variable to clamp/round (`Val(n)` or `Mem(varName)`)." },
      { label: "bounds", desc: "Rounding target/bound operand (`Val(n)` or `Mem(varName)`)." }
    ]
  },
  52: {
    args: [
      { label: "operation", desc: "Arithmetic/logical/comparison operator (`(OPERATION)` enum)." },
      { label: "leftOperand", desc: "Left-hand operand (`Val(n)` or `Mem(varName)`)." },
      { label: "rightOperand", desc: "Right-hand operand (`Val(n)` or `Mem(varName)`)." },
      { label: "destination", desc: "Destination variable (`Mem(varName)`) that receives the result without altering `Mem(Tmp)`." }
    ]
  },
  53: {
    args: [
      { label: "destObject", desc: "Destination object (`(OBJECT_ID)`) receiving the copied value." },
      { label: "destVar", desc: "Destination variable (`Mem(varName)`) on `destObject`." },
      { label: "sourceObject", desc: "Source object (`(OBJECT_ID)`) to read from." },
      { label: "sourceVar", desc: "Source variable or value (`Mem(varName)` / `Val(n)`) read from `sourceObject`." }
    ]
  },
  54: {
    args: [
      { label: "operation", desc: "Arithmetic/bitwise/logical operator (`(OPERATION)` enum) applied in-place." },
      { label: "targetVariable", desc: "Target variable (`Mem(varName)`) modified in-place with the operation result." },
      { label: "modificationAmount", desc: "Operand/amount (`Val(n)` or `Mem(varName)`) applied to `targetVariable`." }
    ]
  },
  59: { labels: ["itemKey", "destinationType", "destinationVar"] },
  60: { labels: ["fromObject", "fromPosition", "toObject", "toPosition"] },
  62: {
    args: [
      { label: "targetObject", desc: "Target object (`(OBJECT_ID)`) to sample coordinates from." },
      { label: "positionAnchor", desc: "Body/object anchor point (`(posTypeToVar1_62)` enum such as `(POS_CHEST_3D)`)." },
      { label: "xDestVar", desc: "Variable receiving the sampled X coordinate (`Mem(varName)`)." },
      { label: "yDestVar", desc: "Variable receiving the sampled Y coordinate (`Mem(varName)`)." }
    ]
  },
  75: {
    args: [
      { label: "subroutineName", desc: "Name of the subroutine to invoke (`s32'...'`)." },
      { label: "arg0", desc: "First argument (`Val(n)` or `Mem(varName)`), assigned to `Mem(FuncArg0)`." },
      { label: "arg1", desc: "Second argument (`Val(n)` or `Mem(varName)`), assigned to `Mem(FuncArg1)`." },
      { label: "arg2", desc: "Third argument (`Val(n)` or `Mem(varName)`), assigned to `Mem(FuncArg2)`." },
      { label: "arg3", desc: "Fourth argument (`Val(n)` or `Mem(varName)`), assigned to `Mem(FuncArg3)`." }
    ]
  },
  77: {
    args: [{ label: "subroutineName", desc: "Existing subroutine name (`s32'...'`) to run immediately before." }]
  },
  78: {
    args: [{ label: "subroutineName", desc: "Existing subroutine name (`s32'...'`) to run immediately after." }]
  },
  79: { labels: ["returnValueType", "returnValue"] },
  105: {
    args: [{ label: "velocityX", desc: "Horizontal X speed applied each frame (`Val(n)` or `Mem(varName)`, forward is positive)." }]
  },
  106: {
    args: [{ label: "velocityX", desc: "Absolute horizontal X speed applied each frame (`Val(n)` or `Mem(varName)`, right is positive)." }]
  },
  112: {
    args: [{ label: "velocityY", desc: "Vertical Y speed applied each frame (`Val(n)` or `Mem(varName)`, upward is positive)." }]
  },
  199: { labels: ["angleOffset", "modeFlags"] },
  201: { labels: ["speed", "angle"] },
  202: { labels: ["speed", "angle"] },
  206: { labels: ["maxCount", "resetFlag", "option"] },
  238: { labels: ["enableX", "enableY"] },
  248: { labels: ["widthType", "width"] },
  251: {
    args: [{ label: "enablePushbox", desc: "Enables (`1`) or disables (`0`) pushbox collision." }]
  },
  271: {
    labels: ["worldStopType", "exPoint", "playerStopFrames", "enemyStopFrames"],
    descs: [
      "World stop / super freeze behavior type or duration.",
      "EXPoint index / flag (unused or `ULTFLG_*`).",
      "Duration in frames the attacker remains frozen.",
      "Duration in frames the opponent remains frozen."
    ]
  },
  309: {
    args: [
      { label: "targetObject", desc: "Target object (`(OBJECT_ID)`) whose gauge is reduced." },
      { label: "reductionAmount", desc: "Amount to subtract (`Val(n)` or `Mem(varName)`)." },
      { label: "flags", desc: "Reduction mode/options (`Val(n)` or `Mem(varName)`)." }
    ]
  },
  362: { labels: ["targetColorRGB", "durationFrames"] },
  365: { labels: ["shakeStrength", "durationFrames"] },
  412: { labels: ["beginDistance", "endDistance", "durationFrames"] },
  413: { labels: ["beginRegion", "endRegion", "durationFrames"] },
  414: { labels: ["beginNearTransition", "endNearTransition", "durationFrames"] },
  415: { labels: ["beginFarTransition", "endFarTransition", "durationFrames"] },
  416: { labels: ["beginNearBlur", "endNearBlur", "durationFrames"] },
  417: { labels: ["beginFarBlur", "endFarBlur", "durationFrames"] },
  419: { labels: ["glareIdType", "glareId"] },
  420: { labels: ["glareId", "visible", "option"] },
  424: { labels: ["power", "threshold", "durationFrames"] },
  425: { labels: ["beginLuminance", "endLuminance", "durationFrames"] },
  426: { labels: ["beginThreshold", "endThreshold", "durationFrames"] },
  478: { labels: ["enabled", "updateMode"] },
  483: { labels: ["lightSlot", "objectName", "socketName"] },
  515: { labels: ["textId", "waitFrames", "charaType"] },
  516: { labels: ["textId", "waitFrames", "charaType", "argValue"] },
  517: {
    args: [{ label: "bgmName", desc: "Event BGM track asset name (`s32'...'`, up to 31 characters)." }]
  },
  601: { labels: ["voiceName", "voiceType", "randomNum", "playPercent"] },
  620: { labels: ["damageLevel", "probability255"] },
  621: { labels: ["attackLevel", "probability255"] },
  649: { labels: ["voiceName", "voiceType", "randomNum", "playPercent", "channelFlag", "optionFlag"] },
  670: { labels: ["posType", "useParticle", "useSE", "scale"] },
  679: { labels: ["volumeType", "volume"] },
  717: { labels: ["shakeType", "durationFrames", "magnitude", "offsetX", "offsetY"] },
  740: { labels: ["enabled"] },
  741: { labels: ["damageRate"] },
  742: { labels: ["attackerHitstop", "defenderHitstop"] },
  756: { labels: ["airPushbackXType", "airPushbackX"] },
  763: { labels: ["sameAttackGroup", "maxSameMoveCount"] },
  774: { labels: ["topDistance", "bottomDistance"] },
  783: { labels: ["gravity", "startFrame", "endFrame"] },
  784: { labels: ["gravity", "startFrame", "endFrame"] },
  874: { labels: ["downOnly"] },
  875: { labels: ["downOnly"] },
  912: { labels: ["attackRatePercent", "comparisonOp", "forceOverwrite"] },
  913: { labels: ["tensionRatePercent", "comparisonOp", "forceOverwrite"] },
  916: { labels: ["freezeType", "freezeFrames"] },
  918: { labels: ["frames"] },
  950: { labels: ["resetMode"] },
  952: { labels: ["resetMode"] },
  996: { labels: ["hitstopLevel", "extraFrames", "applyFlags"] },
  1000: { labels: ["damageActionCountType", "damageActionCount"] },
  1007: {
    args: [
      { label: "initialProration", desc: "Initial/forced scaling value (`Val(n)` or `Mem(varName)`)." },
      { label: "comboProration", desc: "Per-hit combo scaling override (`Val(n)` or `Mem(varName)`)." },
      { label: "minRate", desc: "Minimum scaling floor (`Val(n)` or `Mem(varName)`)." },
      { label: "flags", desc: "Scaling application flags (`Val(n)` or `Mem(varName)`)." }
    ]
  },
  1014: { labels: ["hitPositionType", "offsetX", "offsetY"] },
  1015: {
    labels: [
      "isAttackCollision",
      "offsetXType",
      "offsetX",
      "offsetYType",
      "offsetY",
      "widthType",
      "width",
      "heightType",
      "height"
    ]
  },
  1025: { labels: ["clearFlagType", "clearFlag"] },
  1069: { labels: ["addValue", "minValue", "maxValue", "flags", "targetObject", "destinationVar"] },
  1070: { labels: ["poisonParamType", "poisonParam"] },
  1198: { labels: ["explodeFlag", "delayFrames"] },
  1199: { labels: ["beamFlag", "durationFrames"] },
  1261: { labels: ["upFrames", "peakFrames", "fallFrames", "landingFrames", "option4", "option5"] },
  1283: {
    labels: ["particleName", "offsetX", "offsetY", "offsetZ", "socketName", "scaleX", "scaleY", "scaleZ"]
  },
  1284: {
    labels: ["particleName", "offsetX", "offsetY", "offsetZ", "socketName", "scaleX", "scaleY", "scaleZ"]
  },
  1289: { labels: ["fdGuardStopType", "fdGuardStopFrames"] },
  1290: { labels: ["lv1Cost", "lv2Cost", "lv3Cost", "lv4Cost", "lv5Cost", "projectileMult"] },
  1291: { labels: ["groundDrain", "airDrain"] },
  1292: { labels: ["pushbackXPercent", "pushbackYPercent", "gravityPercent"] },
  1299: { labels: ["guardBonusType", "guardBonus"] },
  1307: { labels: ["step0", "step1", "step2", "step3"] },
  1308: { labels: ["step0", "step1", "step2", "step3"] },
  1309: { labels: ["lv1Gain", "lv2Gain", "lv3Gain", "lv4Gain", "lv5Gain", "onGuardPercent"] },
  1310: { labels: ["lv1Gain", "lv2Gain", "lv3Gain", "lv4Gain", "lv5Gain"] },
  1311: { labels: ["lv1Gain", "lv2Gain", "lv3Gain", "lv4Gain", "lv5Gain"] },
  1312: { labels: ["threshold0", "threshold1", "penalty0", "penalty1"] },
  1313: { labels: ["threshold0", "threshold1", "penalty0", "penalty1"] },
  1314: {
    args: Array.from({ length: 10 }, (_, idx) => ({
      label: `tier${idx + 1}Rate`,
      desc: `Positive tension-balance calculation multiplier (%) for stage ${idx + 1}/10.`
    }))
  },
  1315: {
    args: Array.from({ length: 10 }, (_, idx) => ({
      label: `tier${idx + 1}Rate`,
      desc: `Negative-penalty calculation multiplier (%) for stage ${idx + 1}/10.`
    }))
  },
  1316: { labels: ["nearDistance", "farDistance"] },
  1317: { labels: ["nearRate", "midRate", "farRate"] },
  1318: { labels: ["nearRate", "midRate", "farRate"] },
  1319: { labels: ["step0", "step1", "step2", "step3"] },
  1320: { labels: ["triggerThreshold", "penaltyAmount"] },
  1321: { labels: ["bonusThreshold", "bonusDuration"] },
  1322: { labels: ["warningTime", "penaltyDuration", "decayRate", "flags"] },
  1323: { labels: ["lv1Guard", "lv2Guard", "lv3Guard", "lv4Guard", "lv5Guard"] },
  1327: { labels: ["tagName", "extJonType", "behavior", "offsetX", "offsetY", "width", "height"] },
  1329: {
    args: [
      { label: "ratePercent", desc: "RISC gain modifier percentage (`100` = 100%)." },
      { label: "flags", desc: "Additional modifier flags (`0` by default)." }
    ]
  },
  1330: {
    args: [{ label: "recipeText", desc: "Combo recipe display label (`s32'...'`, up to 31 characters)." }]
  },
  1353: {
    args: [
      { label: "enableTag", desc: "Enable member tag switch (`0` = disable, `1` = enable)." },
      { label: "enableAssist", desc: "Enable assist call (`0` = disable, `1` = enable)." }
    ]
  },
  1372: {
    args: [{ label: "enabled", desc: "Boolean toggle (`0` = off, `1` = on)." }]
  },
  1423: { labels: ["groupPriority", "subPriority"] },
  1443: {
    args: [{ label: "distance", desc: "Distance threshold from opponent (compared with `Mem(EnemyDistanceX)`)." }]
  },
  1449: { labels: ["minY", "maxY"] },
  1451: {
    args: [
      {
        label: "commandSlot",
        desc: "Stylish directional input slot (`1` = 5SP/Neutral, `2` = 6SP/Forward, `3` = 4SP/Back, `4` = 2SP/Down)."
      },
      {
        label: "variantIndex",
        desc: "Variation index within that directional slot (`1` = primary, `2` = alternate)."
      }
    ]
  },
  1508: { labels: ["recipeStopType", "timeoutFrames"] },
  1509: { labels: ["inputMask", "holdFrames"] },
  1511: { labels: ["recipeWaitType", "maxWaitFrames"] },
  1515: { labels: ["recipeFinishType", "recipeStopType", "timeoutFrames"] },
  1693: { labels: ["pausedType", "paused"] },
  1695: { labels: ["spriteName", "blendRateType", "blendRate"] },
  1696: { labels: ["faceIndex", "blendFrame", "blendInterval", "blendAcc"] },
  1698: { labels: ["hairIndex", "blendFrame", "blendInterval", "blendAcc", "option"] },
  1699: { labels: ["hairAnimIndex", "blendFrame", "blendInterval", "blendAcc", "option"] },
  1703: {
    args: Array.from({ length: 8 }, (_, idx) => ({
      label: `motionPart${idx}`,
      desc: `32-byte chunk ${idx + 1}/8 of the 256-byte mouth motion string (\`s32'...'\`).`
    }))
  },
  1711: {
    args: [
      { label: "characterPrefix", desc: "Character/voice table identifier string (`s32'...'`)." },
      ...Array.from({ length: 4 }, (_, idx) => ({
        label: `tablePart${idx}`,
        desc: `32-byte chunk ${idx + 1}/4 of the mouth table path (\`s32'...'\`).`
      }))
    ]
  },
  1714: { labels: ["faceIndex", "blendFrame", "blendInterval", "blendAcc"] },
  1715: { labels: ["faceIndex", "blendFrame", "blendInterval", "blendAcc"] },
  1716: { labels: ["faceIndex", "blendFrame", "blendInterval", "blendAcc"] },
  1728: {
    labels: [
      "slotIndexType",
      "slotIndex",
      "targetValType",
      "targetVal",
      "blendFrameType",
      "blendFrame",
      "blendIntervalType",
      "blendInterval",
      "blendAccType",
      "blendAcc"
    ]
  },
  1729: {
    labels: [
      "scaleType",
      "scale",
      "frameType",
      "frame",
      "intervalType",
      "interval",
      "accType",
      "acc"
    ]
  },
  1771: {
    args: [
      { label: "enabled", desc: "Enable Instant Kill camera behavior (`0` = off, `1` = on)." },
      { label: "mode", desc: "Additional Instant Kill camera mode flag (`0` by default)." }
    ]
  },
  1784: {
    args: [
      { label: "targetObject", desc: "Target opponent object (`CO_TYPE` index) taking the estimated wall-break damage." },
      { label: "damage", desc: "Estimated base wall-break damage (`Val`/variable ID or numeric mode+value)." },
      { label: "minimumDamagePercent", desc: "Minimum guaranteed damage percentage (`0` = no floor, `100` = full base damage)." }
    ]
  },
  1788: { labels: ["healAmountType", "healAmount"] },
  1824: { labels: ["landingFrames", "onlyIfGreater"] },
  1825: { labels: ["logMessage", "param1Type", "param1Value"] },
  1887: { labels: ["exGaugeId", "gaugeValue"] },
  1888: { labels: ["exGaugeId", "maxValue"] },
  1889: { labels: ["exGaugeId", "segmentCount"] },
  1890: { labels: ["exGaugeId", "maxColorRGB"] },
  1894: { labels: ["exGaugeId", "iconId"] },
  1895: { labels: ["exGaugeId", "colorRGB"] },
  1916: { labels: ["enabledType", "enabled"] },
  1917: { labels: ["targetObject", "signalId", "signalParam"] },
  1918: {
    labels: ["funcName", "privArg0Type", "privArg0", "privArg1Type", "privArg1", "privArg2Type", "privArg2", "privArg3Type", "privArg3"]
  },
  1968: { labels: ["bitGroup", "bitMask", "enabled"] },
  2070: { labels: ["lipSlot", "speed", "blendFrames", "option"] },
  2073: { labels: ["blinkInterval", "closeFrames", "option"] },
  2076: {
    labels: [
      "posX",
      "posY",
      "posZ",
      "targetX",
      "targetY",
      "targetZ",
      "roll",
      "inFrames",
      "stayFrames",
      "outFrames",
      "relativeFlag"
    ]
  },
  2077: { labels: ["shakeCurveName", "durationFrames", "amplitude", "frequency", "decay"] },
  2089: { labels: ["animeName", "posX", "posY", "posZ", "blendFrames", "playRate"] },
  2094: { labels: ["posX", "posY", "posZ", "rotPitch", "rotYaw", "rotRoll"] },
  2100: { labels: ["offsetX", "offsetY", "offsetZ", "durationFrames"] },
  2131: { labels: ["intensity", "centerX", "centerY", "radius", "inFrames", "stayFrames", "outFrames", "mode"] },
  2133: { labels: ["contrast", "saturation", "brightness", "durationFrames"] },
  2146: { labels: ["red", "green", "blue"] },
  2151: { labels: ["paramIndex", "value", "durationFrames"] },
  2205: {
    args: Array.from({ length: 5 }, (_, idx) => ({
      label: `ballParam${idx}`,
      desc: `Legacy Venom Ball configuration parameter ${idx + 1}.`
    }))
  },
  2245: { labels: ["stateName", "subName", "priority"] },
  2252: { labels: ["rangeX", "rangeY", "pullStrength"] },
  2305: { labels: ["paramSlot", "value", "durationFrames"] },
  2308: {
    labels: [
      "meshName",
      "boneName",
      "presetName",
      "offsetX",
      "offsetY",
      "offsetZ",
      "halfWidth",
      "halfHeight",
      "halfDepth",
      "falloff",
      "darkness",
      "flags"
    ]
  },
  2309: {
    labels: [
      "meshName",
      "boneName",
      "presetName",
      "offsetX",
      "offsetY",
      "offsetZ",
      "halfWidth",
      "halfHeight",
      "halfDepth",
      "falloff",
      "darkness",
      "flags"
    ]
  },
  2328: {
    args: [
      { label: "stunType", desc: "Hitstun/blockstun extension target mode (`0` = Val, `2` = Mem)." },
      { label: "stunValue", desc: "Target/option value for stun extension." },
      { label: "extraFrames", desc: "Additional stun frames to apply." }
    ]
  },
  2341: { labels: ["shakeCurveName", "durationFrames", "amplitude", "frequency", "decay", "boneName"] },
  2461: { labels: ["slotIndex", "particleName", "socketName", "offsetX", "offsetY", "offsetZ"] },
  2478: { labels: ["memberSlot", "tagType", "flags"] },
  2490: {
    labels: [
      "posX",
      "posY",
      "posZ",
      "targetX",
      "targetY",
      "targetZ",
      "roll",
      "inFrames",
      "stayFrames",
      "outFrames",
      "relativeFlag"
    ]
  },
  2498: { labels: ["targetObject", "condition"] },
  2499: { labels: ["targetObject", "condition"] },
  2500: { labels: ["operation", "targetObject", "leftOperand", "rightOperand"] },
  2523: { labels: ["boneName", "x", "y", "z", "frames", "interval", "interp", "delay"] },
  2524: { labels: ["boneName", "pitch", "yaw", "roll", "frames", "interval", "interp", "delay"] },
  2559: { labels: ["boneName", "scaleX", "scaleY", "scaleZ", "frames", "interval", "interp", "delay"] }
};

function cleanArcDesc(raw) {
  if (!raw || typeof raw !== "string") return "";
  return raw
    .replace(/\r\n/g, "\n")
    .replace(/([A-Za-z0-9_])\?([A-Za-z0-9_])/g, "$1-$2")
    .trim();
}

/**
 * Translate ArcSys C-SDK syntax, variable names, command names, and function terminology
 * inside descriptions into GGST BBScript conventions (`cmd: args`, `Mem(...)`, `s32'...'`, subroutine).
 */
function translateDescToBbscript(desc, ctx) {
  if (!desc) return "";
  const { arcToGgst, varNames } = ctx;

  // Preserve manual BBScript-authored overrides without mangling custom examples
  let out = desc;

  // Format a single C-style argument token into BBScript syntax based on target arg type
  const formatCallArg = (rawArg, targetArg, cmdName) => {
    const t = rawArg.trim();
    if (!t) return t;
    if (/^true$/i.test(t)) return "1";
    if (/^false$/i.test(t)) return "0";

    // VAR_Foo -> Mem(Foo)
    const varMatch = t.match(/^VAR_([A-Za-z0-9_]+)$/);
    if (varMatch) {
      const vn = varMatch[1] === "Temp" ? "Tmp" : varMatch[1];
      return `Mem(${vn})`;
    }

    // "string" -> s16'string' or s32'string'
    const strMatch = t.match(/^"(.*)"$/);
    if (strMatch) {
      const prefix = S16_COMMANDS.has(cmdName) ? "s16" : "s32";
      return `${prefix}'${strMatch[1]}'`;
    }

    if (targetArg?.type === "Enum" && /^[A-Za-z_][A-Za-z0-9_]*$/.test(t)) {
      return `(${t})`;
    }
    if (targetArg?.type === "AccessedValue" && /^-?\d+$/.test(t)) {
      return `Val(${t})`;
    }

    return t;
  };

  // Replace C-style function calls (allowing nested dB(...) calls): ArcCmd( a, b ); -> `bbsCmd: arg1, arg2`
  out = out.replace(
    /\b([A-Za-z_][A-Za-z0-9_]*)\s*\(((?:[^()\n]|dB\([^()\n]*\))*)\)\s*;?/g,
    (full, fnName, inner) => {
      // Leave non-command mathematical/macro expressions like dB(0) untouched
      if (/^dB$/i.test(fnName)) return full;

      const mapped = arcToGgst[fnName] || arcToGgst[fnName + "e"] || (fnName === "PrivateBankSEPitch" ? arcToGgst["PrivateBankSfxPitch"] : null);
      const cmdName = mapped ? mapped.name : null;
      if (!cmdName) {
        if (/^OnActionBegin$/i.test(fnName) && !inner.trim()) {
          return "a new action state starting (`OnActionBegin`)";
        }
        if (/^HairBlend$/i.test(fnName) && !inner.trim()) {
          return "`hair:` blending";
        }
        return full;
      }

      const trimmedInner = inner.trim();
      if (!trimmedInner) {
        return `\`${cmdName}:\``;
      }

      const rawArgs = trimmedInner.split(",").map((s) => s.trim());
      const gArgs = mapped.args || [];

      // Handle SetSpeedX/Op2/AddPosX where COperand -> (mode, val) vs AccessedValue
      const formattedArgs = [];
      let gi = 0;
      for (const ra of rawArgs) {
        if (
          gArgs.length === 2 &&
          rawArgs.length === 1 &&
          gArgs[0].type === "Number" &&
          gArgs[1].type === "Number" &&
          !/^VAR_/.test(ra)
        ) {
          formattedArgs.push("0", ra);
          gi = 2;
          break;
        }
        const tArg = gArgs[gi] || null;
        if (tArg?.type === "AccessedValue" && /^Mem\(/.test(formatCallArg(ra, tArg, cmdName))) {
          formattedArgs.push(formatCallArg(ra, tArg, cmdName));
        } else {
          formattedArgs.push(formatCallArg(ra, tArg, cmdName));
        }
        gi++;
      }

      return `\`${cmdName}: ${formattedArgs.join(", ")}\``;
    }
  );

  // Replace standalone VAR_<Name> references outside Mem(...)
  out = out.replace(/\bVAR_([A-Za-z0-9_]+)\b/g, (_, rawVar) => {
    const canonical = rawVar === "Temp" ? "Tmp" : rawVar;
    if (canonical === "FuncReturn") return "the subroutine return value";
    if (varNames.has(canonical)) return `\`Mem(${canonical})\``;
    return `\`Mem(${canonical})\``;
  });

  // Replace standalone ArcSys instruction names (only when different from BBScript name)
  const sortedArcKeys = Object.keys(arcToGgst).sort((a, b) => b.length - a.length);
  for (const arcName of sortedArcKeys) {
    const ggstName = arcToGgst[arcName].name;
    if (!ggstName || arcName.length < 4 || arcName.toLowerCase() === ggstName.toLowerCase()) continue;
    // Skip uppercase-like single ambiguous common words if any, check exact identifier boundary not inside backticks
    const re = new RegExp(`(?<!\`)(?<!')(?<!\\w)\\b${arcName}\\b(?!:)`, "g");
    out = out.replace(re, `\`${ggstName}:\``);
  }
  // Specific ArcSys typos & engine hook names
  out = out.replace(/\bResetOverwriteLinkBon\b/g, "`resetOverwriteLinkBone:`");
  out = out.replace(/\bON_IDLING\b/g, "`upon: (ON_IDLING)` / `ON_IDLING`");
  out = out.replace(/\bON_INITIALIZE\b/g, "`upon: (IMMEDIATE)` (`ON_INITIALIZE`)");
  out = out.replace(/\bTRUE\b/g, "`1`").replace(/\bFALSE\b/g, "`0`");
  out = out.replace(/\bmode should be enclosed in ""\b/gi, "mode should use `s32'...'` string syntax");
  out = out.replace(/\benclosed in ""\b/gi, "written with `s32'...'` / `s16'...'` syntax");
  out = out.replace(/\bRefer to OP1_Type for operators\./g, "Refer to `(OPERATION)` enum values (`OP2_*` / `OP1_*`).");
  out = out.replace(/\belm0 and elm1\b/g, "`leftOperand` and `rightOperand`");
  out = out.replace(/\belm2\b/g, "`destination`");
  out = out.replace(/\belm0\b/g, "`operand`");
  out = out.replace(/\beml0\b/g, "`destinationVar`");
  out = out.replace(/\bopd0[-~]opd3\b/g, "`arg0`–`arg3`");

  // Clean C++ line-comment style in inline examples
  out = out.replace(/``+/g, "`");

  // Clean subroutine vs function wording (avoid touching "Smart function" -> "Smart voice behavior" etc.)
  out = out.replace(/\bSmart function\b/g, "Smart voice logic");
  out = out.replace(/\bseals this function\b/gi, "disables this behavior");
  out = out.replace(/\bFunction to overwrite\b/g, "Overrides");
  out = out.replace(/\bCalling this function\b/gi, "Calling this command");
  out = out.replace(/\bin this function\b/gi, "inside this callback");
  out = out.replace(/\bfunction declared above\b/gi, "subroutine declared with `beginSubroutine:`");
  out = out.replace(/\bthe function\b/gi, "the subroutine");
  out = out.replace(/\ba function\b/gi, "a subroutine");
  out = out.replace(/\bwithin a subroutine\b|\bwithin the subroutine\b/gi, (m) => m);

  return out;
}

function splitWords(name) {
  return String(name || "")
    .replace(/_/g, " ")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .trim();
}

function toCamel(str) {
  const parts = String(str || "")
    .replace(/[^a-zA-Z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "";
  return parts
    .map((p, idx) =>
      idx === 0 ? p.charAt(0).toLowerCase() + p.slice(1) : p.charAt(0).toUpperCase() + p.slice(1)
    )
    .join("");
}

/** Synthesize a clear BBScript-idiomatic description when ArcSys/fallback lack one. */
function synthesizeInstructionDesc(id, instr, arcsysEntry) {
  if (EXPLICIT_DESCRIPTIONS[id]) return EXPLICIT_DESCRIPTIONS[id];

  const name = instr.name;
  const lower = name.toLowerCase();

  if (/^(?:counterHit|counterhit|counter)/i.test(name)) {
    const stem = name.replace(/^(?:counterHit|counterhit|counter)/i, "");
    const base = stem.charAt(0).toLowerCase() + stem.slice(1);
    return `Sets the ${splitWords(base).toLowerCase()} applied when the attack lands as a counter hit.`;
  }

  if (/^reset[A-Z]/.test(name)) {
    const stem = name.slice(5);
    return `Resets ${splitWords(stem).toLowerCase()} back to its default value.`;
  }

  if (/^enable[A-Z]/.test(name)) {
    const feat = splitWords(name.slice(6)).toLowerCase();
    return `Enables or disables ${feat} (\`1\` = enable, \`0\` = disable).`;
  }
  if (/^disable[A-Z]/.test(name)) {
    const feat = splitWords(name.slice(7)).toLowerCase();
    return `Disables or allows ${feat} (\`1\` = disable, \`0\` = normal).`;
  }
  if (/^ignore[A-Z]/.test(name)) {
    const feat = splitWords(name.slice(6)).toLowerCase();
    return `Controls whether ${feat} is ignored (\`1\` = ignore, \`0\` = normal).`;
  }

  // Case-insensitive axis / physics / scale / color family matching
  const axisReplacements = [
    [/PositionY/i, "vertical Y position"],
    [/VelocityXRaw/i, "absolute horizontal X velocity (ignores facing direction)"],
    [/VelocityY/i, "vertical Y velocity"],
    [/PositionX/i, "horizontal X position"],
    [/Acceleration/i, "acceleration"],
    [/Gravity/i, "gravity (vertical downward acceleration)"],
    [/Inertia/i, "momentum/inertia"],
    [/ObjectWidthScaleSpeed/i, "horizontal X scale speed"],
    [/ObjectWidth/i, "horizontal X width scale (`1000` = 1.0x)"],
    [/ObjectHeightScaleSpeed/i, "vertical Y scale speed"],
    [/ObjectHeight/i, "vertical Y height scale (`1000` = 1.0x)"],
    [/ObjectDepthScaleSpeed/i, "depth Z scale speed"],
    [/ObjectSizeScaleSpeed/i, "uniform XYZ scale speed"],
    [/DepthSpeed/i, "depth Z movement speed"],
    [/DepthAcceleration/i, "depth Z acceleration"],
    [/Depth/i, "depth Z coordinate"],
    [/AngleSpeed/i, "angular rotation speed (millidegrees/frame)"],
    [/Angle/i, "rotation angle (degrees * 1000)"],
    [/AlphaColorSpeed/i, "multiplicative alpha speed"],
    [/AlphaColor/i, "multiplicative alpha tint (`1000` = 1.0)"],
    [/RedColorSpeed/i, "multiplicative red tint speed"],
    [/RedColor/i, "multiplicative red tint (`1000` = 1.0)"],
    [/GreenColorSpeed/i, "multiplicative green tint speed"],
    [/GreenColor/i, "multiplicative green tint (`1000` = 1.0)"],
    [/BlueColorSpeed/i, "multiplicative blue tint speed"],
    [/BlueColor/i, "multiplicative blue tint (`1000` = 1.0)"],
    [/LightAlphaSpeed/i, "additive alpha intensity speed"],
    [/LightAlpha/i, "additive alpha intensity (`1000` = 1.0)"],
    [/LightRedColorSpeed/i, "additive red color speed"],
    [/LightRedColor/i, "additive red color (`1000` = 1.0)"],
    [/LightGreenColorSpeed/i, "additive green color speed"],
    [/LightGreenColor/i, "additive green color (`1000` = 1.0)"],
    [/LightBlueColorSpeed/i, "additive blue color speed"],
    [/LightBlueColor/i, "additive blue color (`1000` = 1.0)"]
  ];

  for (const [pattern, labelText] of axisReplacements) {
    if (!pattern.test(name)) continue;
    if (/^set[A-Z]/.test(name) || /^physics[XY]Impulse/i.test(name)) {
      return `Sets the object's ${labelText}.`;
    }
    if (/^add[A-Z]/.test(name)) {
      return `Adds to the object's ${labelText}.`;
    }
    if (/^push[A-Z]/.test(name)) {
      return `Saves the object's current ${labelText} onto a temporary slot for later restoration.`;
    }
    if (/^pop[A-Z]/.test(name)) {
      return `Restores the object's previously saved ${labelText}.`;
    }
    if (/Percent\d*$/i.test(name)) {
      return `Multiplies the object's ${labelText} by a percentage (\`100\` = 100%, \`50\` = halves).`;
    }
    if (/^randomAdd/i.test(name)) {
      return `Adds a random value between \`min\` and \`max\` to the object's ${labelText}.`;
    }
  }

  if (lower === "settransformcenterx") return "Sets the transform/rotation pivot X offset.";
  if (lower === "settransformcentery") return "Sets the transform/rotation pivot Y offset.";

  if (/^destroyOn[A-Z]/.test(name)) {
    const cond = splitWords(name.slice(9)).toLowerCase();
    return `Sets whether this object automatically destroys itself on ${cond} (\`1\` = destroy, \`0\` = keep).`;
  }
  if (/^destroy[A-Z]/.test(name)) {
    const what = splitWords(name.slice(7)).toLowerCase();
    return `Configures object destruction (${what}).`;
  }
  if (/^requestDestroy/i.test(name)) {
    return "Requests destruction of the specified target object.";
  }
  if (/^initializeDestroy/i.test(name)) {
    return "Resets automatic object destruction conditions to defaults.";
  }

  if (/^createArg[A-Z]/.test(name)) {
    const prop = splitWords(name.slice(9)).toLowerCase();
    return `Configures the ${prop} option passed to the next spawned object or particle.`;
  }
  if (/^sendValuesToObject/i.test(name)) {
    return "Pre-populates initial values passed to the next created object.";
  }

  if (/^resetEasyInput[A-Z]+$/i.test(name)) {
    const btn = name.replace(/^resetEasyInput/i, "");
    return `Resets the easy-input buffer for the ${btn} button.`;
  }

  if (/^moveCamera[A-Z]/.test(name)) {
    const track = splitWords(name.slice(10));
    if (/Pos|Rot|FOV|Distance|Percent|Rate|TrackUp/i.test(track)) {
      return `Animates camera ${track.toLowerCase()} over In/Stay/Out frames using the specified easing curves.`;
    }
    return `Configures ${track.toLowerCase()} for the \`moveCamera*\` camera track system.`;
  }

  if (/^scaleForLink/i.test(name)) {
    const axis = name.replace(/^scaleForLink/i, "") || "uniform";
    return `Controls whether parent-link scale is inherited (${axis}).`;
  }

  if (/^exPointF/i.test(name)) {
    return `Modifies or resets EX-point floating/attachment offset (${splitWords(name.slice(8)).toLowerCase()}).`;
  }

  if (/^missionSeal[A-Z]/.test(name)) {
    const what = splitWords(name.slice(11)).toLowerCase();
    return `Locks/seals ${what} input in mission or tutorial mode.`;
  }
  if (/^mission[A-Z]/.test(name)) {
    const what = splitWords(name.slice(7)).toLowerCase();
    return `Mission / combo-trial mode instruction: ${what}.`;
  }

  if (/^dramatic[A-Z]/.test(name)) {
    const what = splitWords(name.slice(8)).toLowerCase();
    return `Dramatic finish / cutscene helper (legacy DBFZ/script command): ${what}.`;
  }
  if (lower === "dispdramaticfinish") {
    return "Displays Dramatic Finish UI/overlay (legacy DBFZ/script command).";
  }

  if (/^to3[A-Z]/.test(name)) {
    const what = splitWords(name.slice(3)).toLowerCase();
    return `3v3 / team-of-3 mode helper: ${what}.`;
  }

  if (/^initializeFor/i.test(name)) {
    const what = splitWords(name.slice(13)).toLowerCase();
    return `Initializes character/object state for ${what}.`;
  }

  if (/^Unknown(\d+)$/.test(name)) {
    return `Undocumented BBScript instruction (opcode ${id}).`;
  }

  if (arcsysEntry && arcsysEntry.name) {
    return `Performs ${splitWords(arcsysEntry.name).toLowerCase()}.`;
  }
  return `Performs ${splitWords(name).toLowerCase()}.`;
}

/** Extract per-argument explanations written inside Arcsys multiline desc strings. */
function extractInlineArgDocs(desc, candidateNames) {
  const byName = new Map();
  if (!desc) return byName;

  const lines = desc.split("\n");
  const lowerLookup = new Map();
  for (const n of candidateNames) {
    if (n) lowerLookup.set(n.toLowerCase(), n);
  }

  let currentKey = null;
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      currentKey = null;
      continue;
    }

    const colonMatch = line.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*:\s*(.+)$/);
    if (colonMatch) {
      const key = colonMatch[1].toLowerCase();
      if (lowerLookup.has(key) || /^[a-z][A-Za-z0-9_]+$/.test(colonMatch[1])) {
        currentKey = key;
        byName.set(key, (byName.get(key) ? byName.get(key) + " " : "") + colonMatch[2].trim());
        continue;
      }
    }

    const tabMatch =
      line.match(/^([A-Za-z_][A-Za-z0-9_]*)\s{2,}(.+)$/) ||
      line.match(/^([A-Za-z_][A-Za-z0-9_]*)\t+(.+)$/);
    if (tabMatch) {
      const key = tabMatch[1].toLowerCase();
      if (lowerLookup.has(key) || /^[a-z][A-Za-z0-9_]+$/.test(tabMatch[1])) {
        currentKey = key;
        byName.set(key, tabMatch[2].trim());
        continue;
      }
    }

    const leadMatch = line.match(/^([A-Za-z_][A-Za-z0-9_]*)\s+(.+)$/);
    if (leadMatch && lowerLookup.has(leadMatch[1].toLowerCase())) {
      const key = leadMatch[1].toLowerCase();
      currentKey = key;
      byName.set(key, leadMatch[2].trim());
      continue;
    }

    if (currentKey && /^[-*•]/.test(line)) {
      byName.set(currentKey, byName.get(currentKey) + " " + line);
    }
  }

  return byName;
}

/** Infer a technical, specific parameter label from command name, arg type, and enum/role. */
function inferArgLabel(instrName, argIdx, semanticSlotCount, gArg, arcArg, inlineDocKeys, isCOperandBase = false) {
  const rawName = arcArg && typeof arcArg.Name === "string" ? arcArg.Name.trim() : "";
  const isGeneric = !rawName || /^(arg\d*|val\d*|elm\d*|param\d*)$/i.test(rawName);

  if (!isGeneric) {
    // Normalize weird uppercase single "Name" -> semantic string name
    if (rawName === "Name" && /state/i.test(instrName)) return "stateName";
    if (rawName === "Name") return "name";
    return rawName;
  }

  if (inlineDocKeys.length === semanticSlotCount && inlineDocKeys[argIdx]) {
    return inlineDocKeys[argIdx];
  }

  const lowerCmd = instrName.toLowerCase();

  if (gArg.type === "Enum" && gArg.enumName) {
    if (gArg.enumName === "OBJECT_ID") return semanticSlotCount > 1 && argIdx > 0 ? `targetObject${argIdx}` : "targetObject";
    if (gArg.enumName === "OPERATION") return "operation";
    if (gArg.enumName === "posTypeToVar1_62") return "positionAnchor";
    if (gArg.enumName === "UPON") return "interruptCondition";
    if (gArg.enumName === "activeState") return "activeState";
    return toCamel(gArg.enumName.replace(/\d+_\d+$/, "")) || "enumValue";
  }

  if (arcArg?.Type === "Enum" && arcArg.EnumName) {
    if (arcArg.EnumName === "CO_TYPE") return "targetObject";
    if (arcArg.EnumName === "POS_TYPE") return "positionAnchor";
    if (arcArg.EnumName === "OP2_Type" || arcArg.EnumName === "OP1_Type") return "operation";
    return toCamel(arcArg.EnumName.replace(/^E(?=[A-Z])/, "")) || "mode";
  }

  if (arcArg?.Type === "BOOL" || /^enable[A-Z]|^disable[A-Z]|^ignore[A-Z]|^destroyOn[A-Z]/i.test(instrName)) {
    if (/^disable/i.test(instrName)) return "disabled";
    if (/^ignore/i.test(instrName)) return "ignored";
    return "enabled";
  }

  if (gArg.type === "String") {
    if (/state|move|gatling|whiff|alias/i.test(lowerCmd)) return "stateName";
    if (/subroutine|func/i.test(lowerCmd)) return "subroutineName";
    if (/label/i.test(lowerCmd)) return "label";
    if (/voice/i.test(lowerCmd)) return "voiceName";
    if (/sfx|sound/i.test(lowerCmd)) return "sfxName";
    if (/bgm/i.test(lowerCmd)) return "bgmName";
    if (/sprite|cell/i.test(lowerCmd)) return "spriteName";
    if (/anim/i.test(lowerCmd)) return "animName";
    if (/mesh/i.test(lowerCmd)) return "meshName";
    if (/bone/i.test(lowerCmd)) return "boneName";
    if (/socket/i.test(lowerCmd)) return "socketName";
    if (/material/i.test(lowerCmd)) return "materialName";
    if (/message|text|recipe|jimaku|log/i.test(lowerCmd)) return "text";
    if (/chara/i.test(lowerCmd)) return "characterCode";
    return "identifier";
  }

  if (/random/i.test(lowerCmd) && semanticSlotCount === 2) {
    return argIdx === 0 ? "min" : "max";
  }

  // Single-argument (or COperand base) specific semantic names
  if (semanticSlotCount === 1 || isCOperandBase) {
    if (/^(if|ifnot)$/i.test(lowerCmd)) return "condition";
    if (/onframe/i.test(lowerCmd)) return "frameIndex";
    if (/player.*alive/i.test(lowerCmd)) return "memberSlotIndex";
    if (/glare/i.test(lowerCmd) && /remove/i.test(lowerCmd)) return "glareId";
    if (/glare/i.test(lowerCmd)) return "isAdditive";
    if (/volume/i.test(lowerCmd)) return "volumePercent";
    if (/pitch/i.test(lowerCmd)) return "pitchPercent";
    if (/voicechannel/i.test(lowerCmd)) return "channelIndex";
    if (/palette/i.test(lowerCmd)) return "paletteIndex";
    if (/attackObjectMax/i.test(lowerCmd)) return "maxObjects";
    if (/^setColor$/i.test(lowerCmd)) return "rgbaColor";
    if (/resetCharacterColor/i.test(lowerCmd)) return "restoreMode";
    if (/soundCenter/i.test(lowerCmd)) return "panCenter";
    if (/blowoff/i.test(lowerCmd)) return "knockbackForce";
    if (/durability/i.test(lowerCmd)) return "clashDurability";
    if (/throwRange/i.test(lowerCmd)) return "grabRange";
    if (/guardCrush/i.test(lowerCmd)) return "guardCrushAmount";
    if (/proration/i.test(lowerCmd)) return "prorationPercent";
    if (/stunValue/i.test(lowerCmd)) return "stunAmount";
    if (/stunResistance/i.test(lowerCmd)) return "stunLimit";
    if (/attackLevelForGuard|superArmorAttackLevel/i.test(lowerCmd)) return "attackLevel";
    if (/risc/i.test(lowerCmd)) return "riscAmount";
    if (/additionalHitCount/i.test(lowerCmd)) return "extraHits";
    if (/guts/i.test(lowerCmd)) return "gutsRating";
    if (/weight/i.test(lowerCmd)) return "weightClass";
    if (/frcWindow/i.test(lowerCmd)) return "windowFrames";
    if (/range/i.test(lowerCmd)) return "rangeDistance";
    if (/width/i.test(lowerCmd)) return "width";
    if (/speed|friction/i.test(lowerCmd)) return "speed";
    if (/distance/i.test(lowerCmd)) return "distance";
    if (/count/i.test(lowerCmd)) return "count";
    if (/rate|percent/i.test(lowerCmd)) return "percent";
    if (/speed|velocity/i.test(lowerCmd) && /x/i.test(lowerCmd)) return "velocityX";
    if (/speed|velocity/i.test(lowerCmd) && /y/i.test(lowerCmd)) return "velocityY";
    if (/speed|velocity/i.test(lowerCmd) && /z|depth/i.test(lowerCmd)) return "velocityZ";
    if (/pushbackx/i.test(lowerCmd)) return "pushbackX";
    if (/pushbacky/i.test(lowerCmd)) return "pushbackY";
    if (/pushback/i.test(lowerCmd)) return "pushback";
    if (/bounce.*velocityx/i.test(lowerCmd)) return "bounceVelocityX";
    if (/bounce.*velocityy/i.test(lowerCmd)) return "bounceVelocityY";
    if (/bounce.*count/i.test(lowerCmd)) return "maxBounces";
    if (/rollcount|rolllimit/i.test(lowerCmd)) return "rollLimit";
    if (/commonactionmark/i.test(lowerCmd)) return "actionMarkFlags";
    if (/zval|zpos|zoffset/i.test(lowerCmd)) return "zOffset";
    if (/transformcenterx/i.test(lowerCmd)) return "pivotOffsetX";
    if (/transformcentery/i.test(lowerCmd)) return "pivotOffsetY";
    if (/preguardrange/i.test(lowerCmd)) return "rangeDistance";
    if (/anglespeed/i.test(lowerCmd)) return "angleSpeed";
    if (/angle/i.test(lowerCmd)) return "angle";
    if (/percent|rate/i.test(lowerCmd)) return "percent";
    if (/damage/i.test(lowerCmd)) return "damage";
    if (/scale|size|width|height/i.test(lowerCmd)) return "scaleFactor";
    if (/hitstop|blockstun|hitstun|untech|duration|time|frames|frozen|stoptime/i.test(lowerCmd)) return "durationFrames";
    if (/alpha/i.test(lowerCmd)) return lowerCmd.includes("speed") ? "alphaSpeed" : "alpha";
    if (/red/i.test(lowerCmd)) return lowerCmd.includes("speed") ? "redSpeed" : "red";
    if (/green/i.test(lowerCmd)) return lowerCmd.includes("speed") ? "greenSpeed" : "green";
    if (/blue/i.test(lowerCmd)) return lowerCmd.includes("speed") ? "blueSpeed" : "blue";
    if (/acceleration/i.test(lowerCmd)) return "acceleration";
    if (/gravity/i.test(lowerCmd)) return "gravity";
    if (/inertia/i.test(lowerCmd)) return "inertia";
    if (/posx|positionx/i.test(lowerCmd)) return "posX";
    if (/posy|positiony/i.test(lowerCmd)) return "posY";
    if (/posz|depth/i.test(lowerCmd)) return "posZ";
    if (/tension/i.test(lowerCmd)) return "tensionDelta";
    if (/burst/i.test(lowerCmd)) return "burstDelta";
    if (/hp|health/i.test(lowerCmd)) return "hpAmount";
    if (/priority/i.test(lowerCmd)) return "priority";
    if (/afterimage/i.test(lowerCmd)) return "afterImageMode";
    if (/distortion/i.test(lowerCmd)) return "distortionLevel";
    if (/motionblur/i.test(lowerCmd)) return "blurAmount";
    if (/defence/i.test(lowerCmd)) return "defenseDelta";
    if (/koware|numberofhits/i.test(lowerCmd)) return "maxHitCount";
    if (/dmgactcount|scalecount/i.test(lowerCmd)) return "actionCount";
    if (/guardstop/i.test(lowerCmd)) return "guardStopFrames";
    if (/cpuguardlevel/i.test(lowerCmd)) return "guardLevelBonus";
  }

  if (gArg.type === "AccessedValue") return semanticSlotCount > 1 ? `operand${argIdx}` : "operand";
  return semanticSlotCount > 1 ? `param${argIdx}` : "value";
}

function alignArguments(instrName, gArgs, arcsysEntry, ggstrEnums, arcEnums, fullDesc, transCtx) {
  if (!Array.isArray(gArgs) || gArgs.length === 0) return [];

  const explicitDef = EXPLICIT_ARG_DEFS[arcsysEntry?._id] || null;
  if (explicitDef?.args && explicitDef.args.length === gArgs.length) {
    return gArgs.map((g, idx) => ({
      ...g,
      label: explicitDef.args[idx].label,
      desc: explicitDef.args[idx].desc
    }));
  }

  const aArgs = arcsysEntry?.arguments || [];
  let alignedArc = [];
  let semanticSlotCount = gArgs.length;

  if (aArgs.length === gArgs.length) {
    alignedArc = aArgs.map((aa, idx) => ({ arc: aa, cOperandRole: null, semanticIdx: idx }));
    semanticSlotCount = aArgs.length;
  } else if (aArgs.length > 0) {
    const expandedCount = aArgs.reduce((acc, aa) => acc + (aa.Type === "COperand" ? 2 : 1), 0);
    if (expandedCount === gArgs.length) {
      semanticSlotCount = aArgs.length;
      aArgs.forEach((aa, semIdx) => {
        if (aa.Type === "COperand") {
          alignedArc.push({ arc: aa, cOperandRole: "mode", semanticIdx: semIdx });
          alignedArc.push({ arc: aa, cOperandRole: "value", semanticIdx: semIdx });
        } else {
          alignedArc.push({ arc: aa, cOperandRole: null, semanticIdx: semIdx });
        }
      });
    }
  }

  if (alignedArc.length !== gArgs.length) {
    alignedArc = gArgs.map((_, idx) => ({ arc: aArgs[idx] || null, cOperandRole: null, semanticIdx: idx }));
  }

  const candidateNames = alignedArc.map((x) => x.arc?.Name).filter(Boolean);
  const inlineDocMap = extractInlineArgDocs(arcsysEntry?.desc || "", candidateNames);
  const inlineKeys = [...inlineDocMap.keys()];

  const usedLabels = new Map();
  return gArgs.map((g, idx) => {
    const pair = alignedArc[idx] || { arc: null, cOperandRole: null, semanticIdx: idx };
    const aa = pair.arc;

    let label = "";
    if (explicitDef?.labels && explicitDef.labels[idx]) {
      label = explicitDef.labels[idx];
    } else if (pair.cOperandRole === "mode") {
      const base = inferArgLabel(instrName, pair.semanticIdx, semanticSlotCount, g, aa, inlineKeys, true);
      label = `${base}Type`;
    } else if (pair.cOperandRole === "value") {
      label = inferArgLabel(instrName, pair.semanticIdx, semanticSlotCount, g, aa, inlineKeys, true);
    } else {
      label = inferArgLabel(instrName, idx, semanticSlotCount, g, aa, inlineKeys, false);
    }

    if (usedLabels.has(label)) {
      const n = usedLabels.get(label) + 1;
      usedLabels.set(label, n);
      label = `${label}${n}`;
    } else {
      usedLabels.set(label, 1);
    }

    const parts = [];
    if (explicitDef?.descs && explicitDef.descs[idx]) {
      parts.push(explicitDef.descs[idx]);
    } else if (pair.cOperandRole === "mode") {
      const base = label.replace(/Type$/, "");
      parts.push(`Operand mode for \`${base}\` (\`0\` = literal integer value, \`2\` = variable ID).`);
    } else if (pair.cOperandRole === "value") {
      const inline = aa?.Name ? inlineDocMap.get(aa.Name.toLowerCase()) : "";
      if (inline) parts.push(translateDescToBbscript(inline, transCtx));
      parts.push(`Literal integer value (when mode is \`0\`) or variable ID (when mode is \`2\`).`);
    } else {
      const arcLookupKey = (aa?.Name || label).toLowerCase();
      const inline = inlineDocMap.get(arcLookupKey) || inlineDocMap.get(label.toLowerCase());
      if (inline) parts.push(translateDescToBbscript(inline, transCtx));
    }

    if (g.type === "String") {
      const sType = S16_COMMANDS.has(instrName) ? "s16" : "s32";
      if (parts.length === 0) {
        if (/state/i.test(label)) parts.push("Target action/object state name.");
        else if (/subroutine|func/i.test(label)) parts.push("Target subroutine name.");
        else if (/label/i.test(label)) parts.push("Label identifier.");
        else if (/curve|interp/i.test(label)) parts.push("Interpolation curve asset/preset name (or empty string `s32''` for linear).");
        else if (/bone/i.test(label)) parts.push("Skeletal bone name.");
        else parts.push("String parameter.");
      }
      parts.push(`Syntax: \`${sType}'...'\` (max ${sType === "s16" ? 15 : 31} chars).`);
    } else if (g.type === "AccessedValue") {
      if (parts.length === 0) parts.push(`Value or variable for \`${label}\`.`);
      parts.push("Syntax: `Val(number)` or `Mem(varName)`.");
    } else if (g.type === "Enum") {
      const vals = ggstrEnums[g.enumName] || [];
      if (parts.length === 0) parts.push(`Enum constant of type \`${g.enumName}\`.`);
      if (vals.length > 0) {
        const preview = vals.slice(0, 12).map((v) => `\`(${v})\``).join(", ");
        const suffix = vals.length > 12 ? `, ... (+${vals.length - 12} more)` : "";
        parts.push(`Values: ${preview}${suffix}.`);
      }
    } else if (g.type === "Number" && !pair.cOperandRole) {
      if (aa?.Type === "BOOL" || /^(enabled|disabled|ignored)$/i.test(label)) {
        if (parts.length === 0) parts.push(`Boolean toggle for ${splitWords(instrName).toLowerCase()}.`);
        parts.push("Values: `0` = false/off, `1` = true/on.");
      } else if (aa?.Type === "Enum" && aa.EnumName && arcEnums[aa.EnumName]) {
        const enumMap = arcEnums[aa.EnumName];
        const entries = Object.entries(enumMap)
          .slice(0, 10)
          .map(([k, v]) => `\`${k}\`=${v}`)
          .join(", ");
        const extra = Object.keys(enumMap).length > 10 ? ", ..." : "";
        if (parts.length === 0) parts.push(`Numeric \`${aa.EnumName}\` value.`);
        parts.push(`Enum \`${aa.EnumName}\`: ${entries}${extra}.`);
      } else if (/inframe|stayframe|outframe|delay|frames/i.test(label)) {
        if (parts.length === 0) parts.push("Duration or delay in frames (60 fps).");
      } else if (/angle|pitch|yaw|roll|rot/i.test(label)) {
        if (parts.length === 0 && /enter in degrees/i.test(fullDesc || "")) {
          parts.push("Angle in degrees (`90` = straight up).");
        } else if (parts.length === 0 && !/moveCamera|cameraMotion/i.test(instrName)) {
          parts.push("Angle in millidegrees (`degrees * 1000`, e.g. `45000` = 45°).");
        } else if (parts.length === 0) {
          parts.push(`Rotation component \`${label}\`.`);
        }
      } else if (/scale|alpha|red|green|blue/i.test(label) && parts.length === 0) {
        parts.push("Fixed-point value (`1000` = 1.0x / 100%).");
      } else if (/percent|rate/i.test(label) && parts.length === 0) {
        parts.push("Percentage value (`100` = 100%).");
      } else if (parts.length === 0) {
        parts.push(`Integer value for \`${label}\`.`);
      }
    }

    return {
      type: g.type,
      ...(g.enumName ? { enumName: g.enumName } : {}),
      label,
      desc: parts.join(" ")
    };
  });
}

function buildAllDocs() {
  const { instructions: ggstrInstr, variables, enums } = parseGGSTR(ronPath);
  const { instructions: arcsysInstr, enums: arcEnums } = parseArcsysFull(arcsysPath);
  const fallback = JSON.parse(fs.readFileSync(fallbackPath, "utf8"));

  const arcToGgst = {};
  for (const idStr of Object.keys(ggstrInstr)) {
    const arc = arcsysInstr[idStr];
    if (arc && arc.name && !arcToGgst[arc.name]) {
      arcToGgst[arc.name] = { name: ggstrInstr[idStr].name, args: ggstrInstr[idStr].args };
    }
  }
  const transCtx = {
    arcToGgst,
    varNames: new Set(Object.keys(variables))
  };

  const enriched = {};
  const idToName = {};
  const varIDToName = {};
  const argNamesByCommand = {};

  for (const idStr of Object.keys(ggstrInstr)) {
    const id = Number(idStr);
    const instr = ggstrInstr[id];
    const arc = arcsysInstr[id] ? { ...arcsysInstr[id], _id: id } : { _id: id, arguments: [] };
    const fb = fallback[idStr];

    let desc = "";
    if (EXPLICIT_DESCRIPTIONS[id]) {
      desc = EXPLICIT_DESCRIPTIONS[id];
    } else {
      const arcDesc = cleanArcDesc(arc.desc);
      if (arcDesc) {
        desc = translateDescToBbscript(arcDesc, transCtx);
      } else if (fb && fb.desc && !/DESCRIPTION MISSING/i.test(fb.desc)) {
        desc = translateDescToBbscript(cleanArcDesc(fb.desc), transCtx);
      } else {
        desc = synthesizeInstructionDesc(id, instr, arc);
      }
    }

    const args = alignArguments(instr.name, instr.args, arc, enums, arcEnums, desc, transCtx);

    enriched[idStr] = {
      name: instr.name,
      args,
      desc
    };
    idToName[idStr] = instr.name;
    argNamesByCommand[instr.name] = args.map((a) => a.label);
  }

  for (const varName of Object.keys(variables)) {
    varIDToName[String(variables[varName].id)] = varName;
  }

  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, "instructions.json"), JSON.stringify(enriched, null, 2));
  fs.writeFileSync(path.join(outDir, "instructionArgNames.json"), JSON.stringify(argNamesByCommand, null, 2));
  fs.writeFileSync(path.join(outDir, "variables.json"), JSON.stringify(variables, null, 2));
  fs.writeFileSync(path.join(outDir, "idToName.json"), JSON.stringify(idToName, null, 2));
  fs.writeFileSync(path.join(outDir, "varIDToName.json"), JSON.stringify(varIDToName, null, 2));
  fs.writeFileSync(path.join(outDir, "enums.json"), JSON.stringify(enums, null, 2));

  console.log(`Enriched ${Object.keys(enriched).length} instructions and ${Object.keys(argNamesByCommand).length} command signatures.`);
}

buildAllDocs();
