const SIZE = MythosMap.SIZE;
const BENCH_SIZE = 6;

let localTeams = null;
let localAI = false;
let localAITeam = null;
let aiTimer = null;
let hasStartedMatch = false;
let aiMemory = newAIMemory();
let matchResult = null;
let resultQueued = false;
const BIOME_TYPES = ["Woodlands", "Desert", "Mountain", "Glacial", "Darklands"];
const LAND_PREFIXES = ["Ash", "Briar", "Dusk", "Elder", "Frost", "Glimmer", "Hollow", "Iron", "Mist", "Moon", "Raven", "Shadow", "Silver", "Storm", "Thorn", "Wilder"];
const LAND_SUFFIXES = ["bloom", "crest", "fall", "fen", "forge", "glen", "haven", "heart", "marsh", "mere", "reach", "ridge", "root", "spire", "vale", "watch"];
const LAND_TYPES = ["Expanse", "Frontier", "Highlands", "Hollows", "Marches", "Reaches", "Wilds", "Vale"];
const LAND_PREFIXES_V2 = [...LAND_PREFIXES,
  "Amber", "Ancient", "Azure", "Black", "Bramble", "Bright", "Cinder", "Cloud",
  "Dawn", "Deep", "Dragon", "Dream", "Dread", "Ember", "Ever", "Fable",
  "Fern", "Fire", "Flint", "Gloom", "Gold", "Granite", "Green", "Grim",
  "Hazel", "Hearth", "Ice", "Ivory", "Jade", "Light", "Moss", "Night",
  "Oak", "Pale", "Rune", "Scarlet", "Snow", "Star", "Stone", "Sun",
  "Swift", "Twilight", "Umber", "Verdant", "Whisper", "Wild", "Winter", "Wyrm",
];
const LAND_SUFFIXES_V2 = [...LAND_SUFFIXES,
  "bark", "bay", "beck", "bough", "brook", "burn", "cairn", "chasm",
  "claw", "coast", "crown", "dale", "dawn", "deep", "dell", "drift",
  "dusk", "edge", "field", "flame", "gate", "grove", "guard", "hearth",
  "hill", "isle", "keep", "lake", "land", "light", "moor", "peak",
  "rest", "rift", "run", "scar", "shade", "shore", "song", "spring",
  "stand", "step", "stone", "stream", "thorn", "tide", "water", "wood",
];
const LAND_TYPES_V2 = [...LAND_TYPES,
  "Barrens", "Basin", "Bluffs", "Coast", "Crags", "Depths", "Dominion", "Fells",
  "Foothills", "Forest", "Glades", "Grove", "Isles", "Kingdom", "Lands", "Moor",
  "Peaks", "Plains", "Plateau", "Realm", "Ruins", "Shores", "Steppes", "Tundra",
];
const MAP_SEED_PATTERN = MythosMap.SEED_PATTERN;
const SAVED_MAPS_KEY = "mythos.savedMaps.v1";

for (const type of ["contextmenu", "dragstart"]) {
  document.addEventListener(type, (event) => {
    if (event.target instanceof HTMLImageElement) event.preventDefault();
  });
}

const state = {
  board: [],
  map: null,
  positions: null,
  units: [],
  currentPlayer: 1,
  selectedId: null,
  inspectedId: null,
  pendingAttackUnitId: null,
  deployedUnitId: null,
  reachable: new Map(),
  round: 1,
  gameOver: false,
  lastMove: null,
  moveCount: 0,
  objectives: [],
  mana: [0, 0],
};
let squadPreviewId = null;

const elements = {
  board: document.querySelector("#board"),
  roster: document.querySelector("#roster"),
  battleBench: document.querySelector("#battle-bench"),
  legendCard: document.querySelector("#legend-card"),
  legendStats: document.querySelector("#legend-stats"),
  selectionState: document.querySelector("#selection-state"),
  promptText: document.querySelector("#prompt-text"),
  cancel: document.querySelector("#cancel-selection"),
  finishTurn: document.querySelector("#finish-turn"),
  round: document.querySelector("#round-number"),
  log: document.querySelector("#field-log"),
  toast: document.querySelector("#toast"),
  squadPanel: document.querySelector("#squad-panel"),
  openSquad: document.querySelector("#open-squad"),
  hudLabel: document.querySelector("#hud-label"),
  hudUnit: document.querySelector("#hud-unit"),
  squadPlayer: document.querySelector("#squad-player"),
  duelRecap: document.querySelector("#duel-recap"),
  biomeBackdrops: document.querySelectorAll(".biome-backdrop"),
  inspector: document.querySelector("#unit-inspector"),
  inspectorCard: document.querySelector("#inspector-card"),
  inspectorTeam: document.querySelector("#inspector-team"),
  inspectorMove: document.querySelector("#inspector-move"),
  inspectorHp: document.querySelector("#inspector-hp"),
  inspectorDefense: document.querySelector("#inspector-defense"),
  inspectorFaces: document.querySelector("#inspector-faces"),
  inspectorAbilities: document.querySelector("#inspector-abilities"),
  moveInspected: document.querySelector("#move-inspected"),
  squadPreview: document.querySelector("#squad-preview"),
  squadPreviewCard: document.querySelector("#squad-preview-card"),
  squadPreviewLocation: document.querySelector("#squad-preview-location"),
  squadPreviewHp: document.querySelector("#squad-preview-hp"),
  squadPreviewHealthBar: document.querySelector("#squad-preview-health-bar"),
  squadPreviewMove: document.querySelector("#squad-preview-move"),
  squadPreviewDefense: document.querySelector("#squad-preview-defense"),
  squadPreviewDice: document.querySelector("#squad-preview-dice"),
  squadPreviewAbilities: document.querySelector("#squad-preview-abilities"),
  squadPreviewAction: document.querySelector("#squad-preview-action"),
  squadPreviewMessage: document.querySelector("#squad-preview-message"),
  mapName: document.querySelector("#page-title"),
  mapSeed: document.querySelector("#map-seed"),
  seedLabel: document.querySelector("#seed-label"),
  savedMaps: document.querySelector("#saved-maps"),
  combatOverlay: document.querySelector("#combat-overlay"),
  attackChoice: document.querySelector("#attack-choice"),
};

const commanderShowcase = CommanderShowcase.create(MythosData.catalog, {
  container: document.querySelector("#commander-showcase"),
  image: document.querySelector("#featured-mythos-image"),
  name: document.querySelector("#featured-mythos-name"),
  view: document.querySelector("#featured-view"),
  paintBiome: (mythos) => MythosData.paintBiome(document.querySelector("#commander-showcase"), mythos),
});
function syncMenuArt() {
  document.querySelectorAll(".menu-art").forEach((image, index) => {
    const mythos = MythosData.catalog[index % MythosData.catalog.length];
    image.hidden = !mythos;
    if (mythos) image.src = mythos.image;
    else image.removeAttribute("src");
  });
}
syncMenuArt();
commanderShowcase.next();
document.querySelector("#featured-previous").addEventListener("click", () => commanderShowcase.step(-1));
document.querySelector("#featured-next").addEventListener("click", () => commanderShowcase.step(1));
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const commanderBackdrop = CommanderBackdrop.create(document.querySelectorAll(".commander-scene"), MythosBackgrounds, {
  isMotionReduced: () => reducedMotion.matches,
});
if (document.body.classList.contains("commander-theme")) commanderBackdrop.start();

function showGameView() {
  hasStartedMatch = true;
  document.querySelector("#main-menu").hidden = true;
  document.querySelector("#game-view").hidden = false;
  commanderBackdrop.stop();
  document.querySelector("#resume-match").hidden = false;
  document.querySelector("#match-lobby").hidden = !window.onlineSession?.inRoom;
  showQueuedMatchResult();
}

function showMainMenu() {
  if (document.querySelector("#main-menu").hidden) {
    commanderShowcase.next();
    if (document.body.classList.contains("commander-theme")) commanderBackdrop.start();
  }
  if (elements.squadPanel.open) elements.squadPanel.close();
  if (document.querySelector("#win-conditions-panel").open) document.querySelector("#win-conditions-panel").close();
  if (elements.attackChoice.open) elements.attackChoice.close();
  if (document.querySelector("#victory-panel").open) document.querySelector("#victory-panel").close();
  cancelCombatOverlay();
  document.querySelector("#game-view").hidden = true;
  document.querySelector("#main-menu").hidden = false;
}

document.querySelector("#back-to-menu").addEventListener("click", () => {
  showMainMenu();
  document.querySelector("#resume-match").focus();
});
document.querySelector("#resume-match").addEventListener("click", showGameView);
document.querySelector("#match-lobby").addEventListener("click", () => document.querySelector("#open-lobby").click());
document.querySelector("#open-guide").addEventListener("click", () => document.querySelector("#guide-panel").showModal());
document.querySelector("#close-guide").addEventListener("click", () => document.querySelector("#guide-panel").close());

function keyFor(x, y) {
  return `${x},${y}`;
}

function hexNeighbors(x, y) {
  const diagonalOffset = y % 2 === 0 ? -1 : 1;
  return [[-1, 0], [1, 0], [0, -1], [diagonalOffset, -1], [0, 1], [diagonalOffset, 1]]
    .map(([dx, dy]) => ({ x: x + dx, y: y + dy }))
    .filter((neighbor) => neighbor.x >= 0 && neighbor.y >= 0 && neighbor.x < SIZE && neighbor.y < SIZE);
}

function generateMap(seed) {
  const isExpanded = seed.startsWith("v");
  let randomState = Number.parseInt(isExpanded ? seed.slice(3) : seed, 16) >>> 0;
  function random() {
    randomState = (randomState + 0x6d2b79f5) >>> 0;
    let value = randomState;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  }
  function pick(items) {
    return items[Math.floor(random() * items.length)];
  }

  const name = `${pick(isExpanded ? LAND_PREFIXES_V2 : LAND_PREFIXES)}${pick(isExpanded ? LAND_SUFFIXES_V2 : LAND_SUFFIXES)} ${pick(isExpanded ? LAND_TYPES_V2 : LAND_TYPES)}`;
  const biomes = Array.from({ length: SIZE }, () => Array(SIZE).fill(null));
  const available = Array.from({ length: SIZE * SIZE }, (_, index) => ({ x: index % SIZE, y: Math.floor(index / SIZE) }))
    .filter((spot) => !(seed.startsWith("v3-") || seed.startsWith("v4-") || seed.startsWith("v5-") || seed.startsWith("v6-")) || MythosMap.isPlayable(seed, spot.x, spot.y));
  for (const biome of BIOME_TYPES) {
    const index = Math.floor(random() * available.length);
    const [spot] = available.splice(index, 1);
    biomes[spot.y][spot.x] = biome;
  }

  while (available.length) {
    const frontier = available.filter((spot) => hexNeighbors(spot.x, spot.y).some((neighbor) => biomes[neighbor.y][neighbor.x]));
    const spot = pick(frontier);
    const neighbors = hexNeighbors(spot.x, spot.y).map((neighbor) => biomes[neighbor.y][neighbor.x]).filter(Boolean);
    biomes[spot.y][spot.x] = random() < 0.85 ? pick(neighbors) : pick(BIOME_TYPES);
    available.splice(available.indexOf(spot), 1);
  }

  return { seed, name, biomes };
}

function randomMapSeed() {
  return `v6-${Math.floor(Math.random() * 4294967296).toString(16).padStart(8, "0")}`;
}

function savedMapSeeds() {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVED_MAPS_KEY) || "[]");
    return Array.isArray(saved) ? [...new Set(saved.filter((seed) => typeof seed === "string" && MAP_SEED_PATTERN.test(seed)))] : [];
  } catch {
    return [];
  }
}

function renderSavedMaps(selectedSeed = "") {
  const saved = savedMapSeeds();
  elements.savedMaps.replaceChildren(new Option("Saved maps", ""));
  for (const seed of saved) {
    elements.savedMaps.add(new Option(`${generateMap(seed).name} · ${seed}`, seed));
  }
  elements.savedMaps.value = saved.includes(selectedSeed) ? selectedSeed : "";
}

function startMap(seed) {
  clearTimeout(aiTimer);
  aiMemory = newAIMemory();
  state.map = generateMap(seed);
  state.positions = MythosMap.positions(seed);
  const caption = document.querySelector(".board-caption");
  const playerOneOnLeft = state.positions.goals[2].x < SIZE / 2;
  caption.firstElementChild.textContent = playerOneOnLeft ? "PLAYER ONE" : "PLAYER TWO";
  caption.lastElementChild.textContent = playerOneOnLeft ? "PLAYER TWO" : "PLAYER ONE";
  elements.mapName.textContent = state.map.name;
  elements.mapSeed.value = seed;
  elements.seedLabel.textContent = seed;
  document.title = "Mythos Realms, the monster summoning conquest strategy game.";
  const url = new URL(location.href);
  url.searchParams.set("map", seed);
  try {
    history.replaceState(null, "", url);
  } catch {}
  renderSavedMaps(seed);
  setupGame();
}

function makeBoard() {
  return Array.from({ length: SIZE }, () => Array(SIZE).fill(null));
}

function createUnits() {
  if (localTeams) return localTeams.flatMap((team, player) => team.map((member, index) => MythosData.makeUnit(member, player + 1, index)));
  const mythosRoster = [...MythosData.catalog];
  const playerOne = localAI && localAITeam ? localAITeam.map((member, index) => MythosData.makeUnit(member, 1, index)) : null;

  for (let index = mythosRoster.length - 1; index > 0; index -= 1) {
    const randomIndex = Math.floor(Math.random() * (index + 1));
    [mythosRoster[index], mythosRoster[randomIndex]] = [mythosRoster[randomIndex], mythosRoster[index]];
  }

  const units = [1, 2].flatMap((player) =>
    mythosRoster.slice((player - 1) * BENCH_SIZE, player * BENCH_SIZE).map((mythos, index) => MythosData.makeBaseUnit(mythos, player, index))
  );
  return playerOne ? [...playerOne, ...units.filter((unit) => unit.player === 2)] : units;
}

function isSpawnTile(x, y, player) {
  return state.positions.spawns[player].some((spot) => spot.x === x && spot.y === y);
}

function isGoalTile(x, y, player) {
  const goal = state.positions.goals[player];
  return goal.x === x && goal.y === y;
}

function getOccupant(x, y) {
  if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) return null;
  const unitId = state.board[y][x];
  return unitId ? state.units.find((unit) => unit.id === unitId) ?? null : null;
}

function getSelected() {
  return state.selectedId ? state.units.find((unit) => unit.id === state.selectedId) ?? null : null;
}

function getInspected() {
  return state.inspectedId ? state.units.find((unit) => unit.id === state.inspectedId) ?? null : null;
}

function setupGame() {
  matchResult = null;
  resultQueued = false;
  document.querySelector("#view-match-result").hidden = true;
  if (document.querySelector("#victory-panel").open) document.querySelector("#victory-panel").close();
  if (elements.squadPanel.open) elements.squadPanel.close();
  if (document.querySelector("#win-conditions-panel").open) document.querySelector("#win-conditions-panel").close();
  if (elements.attackChoice.open) elements.attackChoice.close();
  cancelCombatOverlay();
  state.board = makeBoard();
  state.units = createUnits();
  state.currentPlayer = 1;
  state.selectedId = null;
  state.inspectedId = null;
  state.pendingAttackUnitId = null;
  state.deployedUnitId = null;
  state.reachable = new Map();
  state.round = 1;
  state.moveCount = 0;
  state.gameOver = false;
  state.lastMove = null;
  state.objectives = MythosObjectives.createObjectives(state.positions);
  state.mana = MythosObjectives.startMana();
  MythosObjectives.startTurn(state, 1);

  elements.log.replaceChildren();
  elements.round.textContent = "01";
  elements.promptText.textContent = "Select one of your units from the bench or board.";
  elements.cancel.hidden = true;
  elements.selectionState.textContent = "NO SELECTION";
  clearDuelDisplay();
  addLog("The field is set. Player One opens the match.");
  render();
  updateTurnStatus();
}

function collectReachable(unit) {
  const reachable = new Map();

  if (!unit.location) {
    for (const spot of MythosObjectives.deploySpots(state, unit.player)) {
      reachable.set(keyFor(spot.x, spot.y), { x: spot.x, y: spot.y, occupant: null });
    }
    return reachable;
  }

  const queue = [{ x: unit.x, y: unit.y, steps: 0 }];
  const visited = new Set([keyFor(unit.x, unit.y)]);

  while (queue.length) {
    const current = queue.shift();
    for (const neighbor of hexNeighbors(current.x, current.y)) {
      const nx = neighbor.x;
      const ny = neighbor.y;
      const nextKey = keyFor(nx, ny);
      const nextSteps = current.steps + 1;

      if (!MythosMap.isPlayable(state.map.seed, nx, ny)) continue;
      if (visited.has(nextKey)) continue;
      if (nextSteps > unit.move) continue;

      const occupant = getOccupant(nx, ny);
      if (occupant && occupant.player === unit.player) continue;

      visited.add(nextKey);
      reachable.set(nextKey, { x: nx, y: ny, occupant, approach: occupant ? { x: current.x, y: current.y } : null });

      if (!occupant) {
        queue.push({ x: nx, y: ny, steps: nextSteps });
      }
    }
  }

  if (unit.dice.includes("ranged")) {
    for (const opponent of state.units) {
      if (!opponent.alive || !opponent.location || opponent.player === unit.player || MythosCombat.hexDistance(unit, opponent) !== 2) continue;
      const key = keyFor(opponent.x, opponent.y);
      const target = reachable.get(key);
      reachable.set(key, { x: opponent.x, y: opponent.y, occupant: opponent, approach: target?.approach ?? null, ranged: true });
    }
  }

  return reachable;
}

function collectAttackTargets(unit) {
  const targets = new Map();
  if (!unit.dice.some((die) => ["melee", "ranged", "magic"].includes(die))) return targets;
  for (const opponent of state.units) {
    if (!opponent.alive || !opponent.location || opponent.player === unit.player) continue;
    const distance = MythosCombat.hexDistance(unit, opponent);
    if (distance === 1 || (distance === 2 && unit.dice.includes("ranged"))) {
      targets.set(keyFor(opponent.x, opponent.y), { x: opponent.x, y: opponent.y, occupant: opponent, approach: distance === 1 ? { x: unit.x, y: unit.y } : null, ranged: distance === 2 });
    }
  }
  for (const objective of MythosObjectives.attackableObjectives(state, unit)) {
    targets.set(keyFor(objective.x, objective.y), { x: objective.x, y: objective.y, occupant: null, objective: true, approach: null, ranged: MythosCombat.hexDistance(unit, objective) === 2 });
  }
  return targets;
}

function isOwnAttackPhase() {
  return Boolean(state.pendingAttackUnitId && (!window.onlineSession?.inRoom || window.onlineSession.player === state.currentPlayer));
}

function isDeploymentChoice() {
  return isOwnAttackPhase() && state.pendingAttackUnitId === state.deployedUnitId;
}

function canSelectTurnUnit(unit) {
  return !isOwnAttackPhase() || unit.id === state.pendingAttackUnitId
    || Boolean(isDeploymentChoice() && unit.player === state.currentPlayer && unit.location);
}

function otherUnitCanAct(unit) {
  return state.units.some((other) =>
    other.id !== unit.id && other.player === unit.player && other.alive && other.location && collectReachable(other).size);
}

function attackPrompt() {
  if (!isDeploymentChoice()) return "Choose a highlighted opponent to attack, or end your turn.";
  const deployed = state.units.find((unit) => unit.id === state.deployedUnitId);
  if (!deployed || !collectAttackTargets(deployed).size) return "Select another Mythos on the field to move or attack, or end your turn.";
  return otherUnitCanAct(deployed)
    ? "Attack with the deployed Mythos, select another on the field to move, or end your turn."
    : "Attack with the deployed Mythos, or end your turn.";
}

function inspectUnit(unit) {
  if (!unit || !unit.alive || state.gameOver) return;
  if (!canSelectTurnUnit(unit)) {
    showToast("Attack with the moved Mythos or end your turn.");
    return;
  }
  state.inspectedId = unit.id;
  const attackOnly = isOwnAttackPhase() && unit.id === state.pendingAttackUnitId;
  state.selectedId = attackOnly ? unit.id : null;
  state.reachable = attackOnly ? collectAttackTargets(unit) : new Map();
  elements.promptText.textContent = attackOnly ? attackPrompt() : unit.player === state.currentPlayer
    ? `${unit.name} is ready.`
    : `${unit.name} belongs to Player ${unit.player}.`;
  elements.cancel.hidden = true;
  elements.selectionState.textContent = `PLAYER ${unit.player}`;
  render();
  renderLegend(unit);
  if (!elements.squadPanel.open) focusInspector();
}

function focusInspector() {
  const control = elements.moveInspected.hidden || elements.moveInspected.disabled ? document.querySelector("#close-inspector") : elements.moveInspected;
  control.focus({ preventScroll: true });
  if (window.matchMedia("(max-width: 700px)").matches) elements.inspector.scrollIntoView({ block: "nearest" });
}

// Clicking one of your own units on your turn selects it straight away, so Move or Deploy needs no extra click.
function chooseUnit(unit) {
  const ownTurn = unit?.alive && !state.gameOver && !aiTurnActive() && unit.player === state.currentPlayer
    && (!window.onlineSession?.inRoom || window.onlineSession.canControl(unit.player));
  if (ownTurn && canSelectTurnUnit(unit)) selectUnit(unit);
  else inspectUnit(unit);
}

function selectUnit(unit) {
  if (!unit || !unit.alive || state.gameOver) return;
  if (aiTurnActive()) return;
  if (window.onlineSession?.inRoom && !window.onlineSession.canControl(unit.player)) {
    showToast("Wait for your turn.");
    return;
  }
  if (unit.player !== state.currentPlayer) {
    showToast("It is not that side's turn.");
    return;
  }
  if (!canSelectTurnUnit(unit)) {
    showToast("Attack with the moved Mythos or end your turn.");
    return;
  }

  state.selectedId = unit.id;
  state.inspectedId = unit.id;
  const attackOnly = isOwnAttackPhase() && unit.id === state.pendingAttackUnitId;
  state.reachable = attackOnly ? collectAttackTargets(unit) : collectReachable(unit);
  elements.promptText.textContent = attackOnly ? attackPrompt() : unit.location
    ? `${unit.name} can move to a connected space or strike a rival.`
    : `${unit.name} is in the bench. Choose a highlighted open deployment objective.`;
  elements.cancel.hidden = isOwnAttackPhase();
  elements.selectionState.textContent = `PLAYER ${unit.player}`;
  render();
  renderLegend(unit);
  elements.board.querySelector(".cell.is-move, .cell.is-duel")?.focus({ preventScroll: true });
}

function render() {
  MythosObjectives.updateControl(state);
  renderBoard();
  renderRoster();
  updateTurnStatus();
  const selected = getSelected();
  const inspected = getInspected();
  const canFinishTurn = isOwnAttackPhase() && (!window.onlineSession?.inRoom || window.onlineSession.canControl(state.currentPlayer));
  elements.finishTurn.hidden = !canFinishTurn;
  const selectedBiome = inspected?.location ? state.map.biomes[inspected.y][inspected.x] : null;
  elements.biomeBackdrops.forEach((backdrop) => backdrop.classList.toggle("is-visible", backdrop.dataset.biome === selectedBiome));
  elements.inspector.hidden = !inspected;
  if (inspected) {
    MythosCard.renderUnit(elements.inspectorCard, inspected);
    elements.inspectorTeam.textContent = `PLAYER ${inspected.player} · ${inspected.location ? selectedBiome : "BENCH"}`;
    elements.inspectorHp.textContent = `${inspected.health}/${inspected.maxHealth}`;
    elements.inspector.style.setProperty("--health", `${healthPercent(inspected)}%`);
    elements.inspectorMove.textContent = inspected.move;
    elements.inspectorDefense.textContent = inspected.defenseDice;
    renderAttackDice(elements.inspectorFaces, inspected.dice);
    renderAbilities(elements.inspectorAbilities, inspected.abilities);
    elements.moveInspected.hidden = Boolean(selected) || inspected.player !== state.currentPlayer || state.gameOver || Boolean(window.onlineSession?.inRoom && !window.onlineSession.canControl(inspected.player));
    elements.moveInspected.disabled = Boolean(selected);
    elements.moveInspected.textContent = selected ? "Selected" : inspected.location ? "Move" : "Deploy";
  } else {
    MythosCard.clear(elements.inspectorCard);
    elements.inspectorCard.replaceChildren();
    elements.legendCard.innerHTML = '<div class="empty-portrait" aria-hidden="true">✳</div><div class="legend-info"><p class="legend-name">No unit selected</p></div>';
    elements.legendStats.hidden = true;
    document.querySelector(".mini-die")?.remove();
  }
  elements.hudLabel.textContent = state.gameOver ? "MATCH ENDED" : `PLAYER ${inspected?.player ?? state.currentPlayer}`;
  elements.hudUnit.textContent = inspected ? inspected.name : state.gameOver ? "Battle complete" : "Choose a Mythos";
  elements.squadPlayer.textContent = `PLAYER ${state.currentPlayer}`;
}

function healthPercent(unit) {
  return Math.max(0, Math.min(100, unit.health / unit.maxHealth * 100));
}

function renderAttackDice(container, dice) {
  container.replaceChildren(...dice.map((die) => {
    const chip = document.createElement("span");
    chip.className = `inspector-die die-${die}`;
    chip.textContent = die[0].toUpperCase() + die.slice(1);
    return chip;
  }));
}

function renderAbilities(container, abilities = []) {
  if (!abilities.length) {
    container.textContent = "No abilities available";
    return;
  }
  container.replaceChildren(...abilities.map((ability) => {
    const name = document.createElement("span");
    name.textContent = ability.name;
    return name;
  }));
}

function canUseSquadUnit(unit) {
  return unit.alive && !state.gameOver && !aiTurnActive()
    && (!window.onlineSession?.inRoom || window.onlineSession.canControl(unit.player))
    && canSelectTurnUnit(unit);
}

function renderSquadPreview(unit) {
  elements.squadPreview.hidden = !unit;
  if (!unit) {
    MythosCard.clear(elements.squadPreviewCard);
    elements.squadPreviewCard.replaceChildren();
    return;
  }
  squadPreviewId = unit.id;
  MythosCard.renderUnit(elements.squadPreviewCard, unit);
  elements.squadPreviewLocation.textContent = !unit.alive ? "DEFEATED" : unit.location ? "ON THE FIELD" : "IN YOUR SQUAD";
  elements.squadPreviewHp.textContent = `${unit.health} / ${unit.maxHealth}`;
  elements.squadPreviewHealthBar.style.width = `${healthPercent(unit)}%`;
  elements.squadPreviewMove.textContent = unit.move;
  elements.squadPreviewDefense.textContent = unit.defenseDice;
  renderAttackDice(elements.squadPreviewDice, unit.dice);
  renderAbilities(elements.squadPreviewAbilities, unit.abilities);
  elements.squadPreviewAction.disabled = !canUseSquadUnit(unit);
  elements.squadPreviewAction.textContent = isOwnAttackPhase() && unit.id === state.pendingAttackUnitId ? "View attack targets" : unit.location ? "Move Mythos" : "Deploy Mythos";
  elements.squadPreviewMessage.textContent = !unit.alive ? "This Mythos has been defeated." : state.gameOver ? "The match has ended." : !canUseSquadUnit(unit) ? "This Mythos cannot act right now." : "Select this Mythos to return to the battlefield.";
}

function renderBoard() {
  const fragment = document.createDocumentFragment();
  const selected = getInspected();

  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      if (!MythosMap.isPlayable(state.map.seed, x, y)) continue;
      const key = keyFor(x, y);
      const cell = document.createElement("button");
      const occupant = getOccupant(x, y);
      const target = state.reachable.get(key);
      const isSelected = selected && selected.x === x && selected.y === y;
      const lastMove = state.lastMove && state.lastMove.x === x && state.lastMove.y === y;

      cell.type = "button";
      cell.className = "cell";
      cell.dataset.x = x;
      cell.dataset.y = y;
      cell.style.left = `${(x + (y % 2) * 0.5 - 0.5) / SIZE * 100}%`;
      cell.style.top = `${y * 0.75 / 5.5 * 100}%`;
      cell.style.setProperty("--terrain", `url("${artUrl("board", `${state.map.biomes[y][x]}.png`)}")`);
      cell.setAttribute("role", "gridcell");
      const tileType = isSpawnTile(x, y, 1) || isSpawnTile(x, y, 2) ? ", spawn" : isGoalTile(x, y, 1) || isGoalTile(x, y, 2) ? ", goal" : "";
      cell.setAttribute("aria-label", `${state.map.biomes[y][x]} hex ${x + 1}, ${y + 1}${tileType}${occupant ? `, ${occupant.name}, Player ${occupant.player}, HP ${occupant.health} of ${occupant.maxHealth}` : ""}`);

      if (isSpawnTile(x, y, 1) || isSpawnTile(x, y, 2)) cell.classList.add("is-spawn");
      if (isSpawnTile(x, y, 1)) cell.classList.add("is-spawn-one");
      if (isSpawnTile(x, y, 2)) cell.classList.add("is-spawn-two");
      if (isGoalTile(x, y, 1) || isGoalTile(x, y, 2)) cell.classList.add("is-goal");
      if (target) cell.classList.add(target.occupant || target.objective ? "is-duel" : "is-move");
      if (isSelected) cell.classList.add("is-selected");
      if (lastMove) cell.classList.add("is-last-move");

      const objective = MythosObjectives.objectiveAt(state, x, y);
      if (objective) {
        cell.classList.add("is-objective", `owner-${objective.owner}`);
        if (!objective.home) {
          const one = MythosObjectives.points(state, objective, 1);
          const two = MythosObjectives.points(state, objective, 2);
          cell.setAttribute("aria-label", `${cell.getAttribute("aria-label")}, objective ${objective.owner ? `controlled by Player ${objective.owner}` : "uncontrolled"}, points ${one} to ${two}`);
          const score = document.createElement("span");
          score.className = "obj-score";
          score.setAttribute("aria-hidden", "true");
          score.textContent = `${one}·${two}`;
          cell.append(score);
        }
      }

      if (cell.classList.contains("is-spawn") || cell.classList.contains("is-goal") || objective) {
        const marker = document.createElement("span");
        marker.className = "hex-marker";
        marker.setAttribute("aria-hidden", "true");
        marker.textContent = cell.classList.contains("is-goal") ? "★" : !cell.classList.contains("is-spawn") ? "◆" : cell.classList.contains("is-spawn-one") ? "I" : "II";
        cell.append(marker);
      }

      if (occupant) {
        const piece = document.createElement("span");
        piece.className = `piece ${occupant.player === 2 ? "player-two" : ""} ${state.inspectedId === occupant.id ? "is-active" : ""}`;
        MythosData.paintBiome(piece, occupant);
        const image = document.createElement("img");
        image.src = occupant.image;
        image.alt = "";
        image.style.setProperty("--bob-duration", `${occupant.bobDuration}s`);
        image.style.setProperty("--bob-delay", `${occupant.bobDelay}s`);
        piece.append(image);
        const health = document.createElement("span");
        health.className = "piece-hp";
        health.textContent = occupant.health;
        piece.append(health);
        cell.append(piece);
      }

      cell.disabled = state.gameOver;
      cell.addEventListener("click", () => onCellClick(x, y));
      fragment.append(cell);
    }
  }

  elements.board.replaceChildren(fragment);
}

function renderRoster() {
  const fragment = document.createDocumentFragment();
  const bench = document.createDocumentFragment();
  const units = state.units.filter((unit) => unit.player === state.currentPlayer);
  const commander = document.body.classList.contains("commander-theme");
  const preview = units.find((unit) => unit.id === squadPreviewId)
    || units.find((unit) => unit.id === state.inspectedId)
    || units.find((unit) => unit.alive) || units[0];
  if (commander) renderSquadPreview(preview);

  for (const unit of units) {
    const button = document.createElement("button");
    const unavailable = !unit.alive || state.gameOver || !canSelectTurnUnit(unit);
    button.type = "button";
    button.className = `roster-item ${(commander ? preview?.id : state.inspectedId) === unit.id ? "is-active" : ""} ${unit.alive ? "" : "is-defeated"}`;
    MythosData.paintBiome(button, unit);
    button.disabled = !commander && unavailable;
    if (commander) button.setAttribute("aria-pressed", String(preview?.id === unit.id));
    button.innerHTML = `
      <span class="roster-sigil ${unit.player === 2 ? "player-two" : ""}"><img src="${unit.image}" alt=""></span>
      <span class="roster-copy">
        <strong>${unit.name}</strong>
        <small>${unit.alive ? (unit.location ? "On board" : "In bench") : "Defeated"} · HP ${unit.health}/${unit.maxHealth} · Move ${unit.move}</small>
        <span class="roster-health commander-only" aria-hidden="true"><span></span></span>
      </span>
      <span class="roster-move">${unit.location ? "LIVE" : "READY"}</span>
    `;
    button.querySelector(".roster-health > span").style.width = `${healthPercent(unit)}%`;
    button.addEventListener("click", () => {
      if (document.body.classList.contains("commander-theme")) {
        elements.roster.querySelectorAll(".roster-item").forEach((item) => {
          const active = item === button;
          item.classList.toggle("is-active", active);
          item.setAttribute("aria-pressed", String(active));
        });
        renderSquadPreview(unit);
        if (window.matchMedia("(max-width: 700px)").matches) elements.squadPreview.scrollIntoView({ block: "nearest" });
        return;
      }
      chooseUnit(unit);
      elements.squadPanel.close();
      if (!getSelected()) focusInspector();
    });
    fragment.append(button);

    const benchButton = document.createElement("button");
    benchButton.type = "button";
    benchButton.className = `bench-unit ${state.inspectedId === unit.id ? "is-active" : ""} ${unit.alive ? "" : "is-defeated"}`;
    MythosData.paintBiome(benchButton, unit);
    benchButton.disabled = unavailable;
    benchButton.setAttribute("aria-label", `${unit.name}, ${unit.alive ? (unit.location ? "on board" : "in bench") : "defeated"}, HP ${unit.health} of ${unit.maxHealth}`);
    const image = document.createElement("img");
    image.src = unit.image;
    image.alt = "";
    const portrait = document.createElement("span");
    portrait.className = "mythos-portrait";
    portrait.append(image);
    const name = document.createElement("strong");
    name.textContent = unit.name;
    const position = document.createElement("span");
    position.textContent = unit.alive ? (unit.location ? "ON FIELD" : "READY") : "DEFEATED";
    const health = document.createElement("span");
    health.className = "bench-health commander-only";
    health.textContent = `HP ${unit.health}/${unit.maxHealth}`;
    benchButton.style.setProperty("--health", `${healthPercent(unit)}%`);
    benchButton.append(portrait, name, position, health);
    benchButton.addEventListener("click", () => chooseUnit(unit));
    bench.append(benchButton);
  }

  elements.roster.replaceChildren(fragment);
  elements.battleBench.replaceChildren(bench);
}

function renderLegend(unit) {
  document.querySelector(".mini-die")?.remove();
  const portraitClass = unit.player === 2 ? "legend-portrait player-two" : "legend-portrait";
  elements.legendCard.innerHTML = `<div class="${portraitClass}"><img src="${unit.image}" alt=""></div><div class="legend-info"><p class="legend-name">${unit.name}</p><p class="legend-description">${unit.location ? "On board" : "In bench"}</p></div>`;
  MythosData.paintBiome(elements.legendCard.querySelector(".legend-portrait"), unit);
  elements.legendStats.hidden = false;
  elements.legendStats.innerHTML = `<span class="stat">HP <b>${unit.health}/${unit.maxHealth}</b></span><span class="stat">MOVE <b>${unit.move}</b></span><span class="stat">ATK <b>${unit.dice.length}</b></span><span class="stat">DEF <b>${unit.defenseDice}</b></span><span class="stat">TEAM <b>${unit.player === 1 ? "I" : "II"}</b></span>`;

  const dice = unit.dice.map((type) => `<span class="mini-face" title="${type}">${dieLabel(type)}</span>`).join("");
  elements.legendStats.insertAdjacentHTML("afterend", `<div class="mini-die" aria-label="${unit.name}'s dice">${dice}</div>`);
}

function dieLabel(type) {
  return { melee: "MEL", ranged: "RNG", magic: "MAG", defense: "DEF", block: "BLK", half: "½", "1": "1", "2": "2", miss: "×" }[type];
}

let pendingAttack = null;
function attackTarget(unit, target, attackMode) {
  if (target.objective) {
    if (window.onlineSession?.inRoom) window.onlineSession.performAction(unit.id, target.x, target.y);
    else resolveObjectiveAttack(unit, target);
    return;
  }
  if (window.onlineSession?.inRoom) {
    window.onlineSession.performAction(unit.id, target.x, target.y, attackMode);
  } else {
    resolveDuel(unit, target.occupant, attackMode === "ranged" ? { x: unit.x, y: unit.y } : target.approach, attackMode === "ranged" ? MythosCombat.hexDistance(unit, target.occupant) : 1);
  }
}

function chooseAttack(attackMode) {
  const choice = pendingAttack;
  pendingAttack = null;
  elements.attackChoice.close();
  if (choice && getSelected()?.id === choice.unit.id) attackTarget(choice.unit, choice.target, attackMode);
}

document.querySelector("#attack-ranged").addEventListener("click", () => chooseAttack("ranged"));
document.querySelector("#attack-approach").addEventListener("click", () => chooseAttack("approach"));
document.querySelector("#cancel-attack").addEventListener("click", () => elements.attackChoice.close());
elements.attackChoice.addEventListener("close", () => { pendingAttack = null; });

function onCellClick(x, y) {
  if (state.gameOver) return;
  if (aiTurnActive()) {
    showToast("The AI is taking its turn.");
    return;
  }

  const key = keyFor(x, y);
  const occupant = getOccupant(x, y);
  const selected = getSelected();
  const target = state.reachable.get(key);

  if (!selected) {
    if (occupant) {
      chooseUnit(occupant);
      return;
    }
    showToast("Select one of your units first.");
    return;
  }

  if (target) {
    if (target.objective) {
      attackTarget(selected, target, "ranged");
      return;
    }
    if (target.occupant && target.occupant.player !== selected.player) {
      if (target.ranged && target.approach) {
        pendingAttack = { unit: selected, target };
        elements.attackChoice.showModal();
      } else {
        attackTarget(selected, target, target.ranged ? "ranged" : "approach");
      }
      return;
    }

    if (window.onlineSession?.inRoom) {
      window.onlineSession.performAction(selected.id, x, y);
      return;
    }

    if (!selected.location && MythosObjectives.canDeployAt(state, selected.player, x, y)) {
      deployUnit(selected, x, y);
      return;
    }

    if (selected.location) {
      moveUnit(selected, x, y);
      return;
    }
  }

  if (isOwnAttackPhase()) {
    if (occupant && canSelectTurnUnit(occupant)) chooseUnit(occupant);
    else showToast("Choose a highlighted opponent or end your turn.");
    return;
  }
  if (occupant) {
    chooseUnit(occupant);
    return;
  }

  state.selectedId = null;
  state.inspectedId = null;
  state.reachable = new Map();
  elements.promptText.textContent = "That tile is not legal for this unit. Pick a highlighted space.";
  elements.cancel.hidden = true;
  elements.selectionState.textContent = "NO SELECTION";
  render();
}

function deployUnit(unit, x, y) {
  if (state.deployedUnitId) return;
  if (getOccupant(x, y)) return;
  if (!MythosObjectives.canDeployAt(state, unit.player, x, y)) return;

  state.board[y][x] = unit.id;
  unit.x = x;
  unit.y = y;
  unit.location = keyFor(x, y);
  unit.alive = true;
  state.deployedUnitId = unit.id;
  state.lastMove = { x, y };
  addLog(`${unit.name} deploys onto the field.`);
  finishMovement(unit);
}

function moveUnit(unit, x, y) {
  if (!unit.location || unit.id === state.deployedUnitId) return;

  state.board[unit.y][unit.x] = null;
  unit.x = x;
  unit.y = y;
  unit.location = keyFor(x, y);
  state.board[y][x] = unit.id;
  state.lastMove = { x, y };
  addLog(`${unit.name} moves across the field.`);

  finishMovement(unit);
}

function finishMovement(unit) {
  if (isGoalTile(unit.x, unit.y, unit.player)) {
    finishGame(unit.player, `${unit.name} reaches the opposing goal.`);
    return;
  }

  const targets = collectAttackTargets(unit);
  const otherCanAct = state.deployedUnitId === unit.id && otherUnitCanAct(unit);
  if (targets.size || otherCanAct) {
    state.pendingAttackUnitId = unit.id;
    state.selectedId = unit.id;
    state.inspectedId = unit.id;
    state.reachable = targets;
    elements.promptText.textContent = attackPrompt();
    elements.cancel.hidden = true;
    elements.selectionState.textContent = `PLAYER ${unit.player}`;
    render();
    renderLegend(unit);
    elements.board.querySelector(".cell.is-duel")?.focus({ preventScroll: true });
    return;
  }
  endTurn();
}

function resolveObjectiveAttack(unit, target) {
  const objective = MythosObjectives.objectiveAt(state, target.x, target.y);
  const result = MythosObjectives.attack(state, MythosCombat, unit, objective);
  const outcome = result.hit ? `${unit.name} damages an objective and gains a permanent point there.` : `${unit.name} fails to damage the objective.`;
  const duel = MythosObjectives.duelResult(unit, objective, result, outcome);
  setDuelDisplay(duel);
  showCombatOverlay(duel);
  addLog(outcome);
  endTurn();
}

function resolveDuel(attacker, defender, approach, range = 1) {
  state.board[attacker.y][attacker.x] = null;
  attacker.x = approach.x;
  attacker.y = approach.y;
  attacker.location = keyFor(approach.x, approach.y);
  state.board[approach.y][approach.x] = attacker.id;
  state.lastMove = { x: approach.x, y: approach.y };

  const defenderPosition = { x: defender.x, y: defender.y };
  const defenderHealthBefore = defender.health;
  const combat = MythosCombat.resolve(attacker, defender, range);
  const damage = MythosCombat.applyDamage(attacker, defender, combat);
  for (const defeated of [attacker, defender]) {
    if (defeated.health > 0) continue;
    state.board[defeated.y][defeated.x] = null;
    defeated.alive = false;
    defeated.x = null;
    defeated.y = null;
    defeated.location = null;
  }
  const duel = { attackerPosition: { x: approach.x, y: approach.y }, defenderPosition, defenderHealthBefore, attackerRolls: combat.attacker, defenderRolls: combat.defender, damageToAttacker: combat.damageToAttacker, damageToDefender: combat.damageToDefender, attackerHealth: attacker.health, attackerMaxHealth: attacker.maxHealth, defenderHealth: defender.health, defenderMaxHealth: defender.maxHealth, range, attackerName: attacker.name, defenderName: defender.name, attackerPlayer: attacker.player, defenderPlayer: defender.player, attackerImage: attacker.image, defenderImage: defender.image, outcome: damage.outcome };
  setDuelDisplay(duel);
  showCombatOverlay(duel);
  addLog(damage.outcome);

  if (attacker.alive && isGoalTile(attacker.x, attacker.y, attacker.player)) {
    finishGame(attacker.player, `${attacker.name} reaches the opposing goal after a duel.`);
    return;
  }
  const remaining = [1, 2].filter((side) => state.units.some((unit) => unit.player === side && unit.alive));
  if (remaining.length < 2) {
    finishGame(remaining[0] ?? null, remaining.length ? "The final rival is defeated." : "Both sides are defeated. The match is a draw.");
    return;
  }

  endTurn();
}

function endTurn() {
  state.moveCount += 1;
  if (state.currentPlayer === 2) state.round += 1;
  state.currentPlayer = state.currentPlayer === 1 ? 2 : 1;
  const winner = MythosObjectives.startTurn(state, state.currentPlayer);
  const gained = MythosObjectives.manaGain(state, state.currentPlayer);
  if (gained) addLog(`Player ${state.currentPlayer} gains ${gained} mana.`);
  if (winner) {
    finishGame(winner, `They reached ${MythosObjectives.WIN_MANA} mana.`);
    return;
  }
  state.selectedId = null;
  state.inspectedId = null;
  state.pendingAttackUnitId = null;
  state.deployedUnitId = null;
  state.reachable = new Map();
  elements.round.textContent = String(state.round).padStart(2, "0");
  elements.promptText.textContent = `Player ${state.currentPlayer}, choose a unit from the bench or a highlighted tile.`;
  elements.cancel.hidden = true;
  elements.selectionState.textContent = "NO SELECTION";
  render();
  scheduleAI();
}

// Each match the AI favors defending, rushing the goal, or controlling mana.
function newAIMemory() {
  const styles = ["defensive", "aggressive", "mana"];
  return { front: null, stalled: 0, style: styles[Math.floor(Math.random() * styles.length)] };
}

// Positive tilt means slow and bulky (defender); negative means fast and hard-hitting (attacker).
function aiTilt(unit) {
  return (unit.health * 2 + unit.defenseDice) - (unit.move * 2 + unit.dice.length);
}

function aiPickBench(bench, preferDefender) {
  return bench.reduce((best, unit) => ((preferDefender ? aiTilt(unit) > aiTilt(best) : aiTilt(unit) < aiTilt(best)) ? unit : best));
}

function aiTurnActive() {
  return localAI && !window.onlineSession?.inRoom && state.currentPlayer === 2 && !state.gameOver;
}

function scheduleAI() {
  clearTimeout(aiTimer);
  if (!aiTurnActive() || elements.combatOverlay.open || combatMapTimer) return;
  aiTimer = setTimeout(takeAITurn, 900);
}

function aiAttackScore(unit, target) {
  if (target.objective) return MythosObjectives.objectiveAt(state, target.x, target.y).owner === 2 ? -50 : 5;
  return (target.occupant.health <= 1 ? 100 : 0) - target.occupant.health * 10 + unit.health;
}

function bestAITarget(unit, targets) {
  return MythosAI.bestTarget(state, unit, targets, aiMemory);
}

function aiStrike(unit, target) {
  if (target.objective) {
    resolveObjectiveAttack(unit, target);
    return;
  }
  const ranged = target.ranged && MythosAI.attackRange(state, unit, target) === 2;
  resolveDuel(unit, target.occupant, ranged ? { x: unit.x, y: unit.y } : target.approach, ranged ? MythosCombat.hexDistance(unit, target.occupant) : 1);
}

// Reinforce when Player 1 stalls for 3 turns, retreats, or threatens the AI's base.
function aiShouldReinforce() {
  const base = state.positions.goals[1];
  const rivals = state.units.filter((unit) => unit.player === 1 && unit.alive && unit.location);
  const front = rivals.length ? Math.min(...rivals.map((unit) => MythosCombat.hexDistance(unit, base))) : Infinity;
  const previous = aiMemory.front;
  aiMemory.front = front;
  const retreating = previous !== null && front > previous;
  aiMemory.stalled = previous !== null && front >= previous ? aiMemory.stalled + 1 : 0;
  const threatened = rivals.some((unit) => MythosCombat.hexDistance(unit, base) <= unit.move + 1);
  if (retreating || threatened || aiMemory.stalled >= 3) {
    aiMemory.stalled = 0;
    return true;
  }
  return false;
}

function aiPickSpawn(spawns) {
  const rivals = state.units.filter((unit) => unit.player === 1 && unit.alive && unit.location);
  const score = (spot) => rivals.length ? Math.min(...rivals.map((unit) => MythosCombat.hexDistance(unit, spot))) : 0;
  return spawns.reduce((best, spot) => (score(spot) < score(best) ? spot : best));
}

function aiDeploy(unit, spawns) {
  const spawn = aiPickSpawn(spawns);
  deployUnit(unit, spawn.x, spawn.y);
  if (aiTurnActive() && state.pendingAttackUnitId) scheduleAI();
}

function aiStrategicAction(action) {
  if (action.type === "move") moveUnit(action.unit, action.x, action.y);
  else if (action.type === "deploy") deployUnit(action.unit, action.x, action.y);
  else aiStrike(action.unit, action.target);
  if (aiTurnActive() && state.pendingAttackUnitId) scheduleAI();
}

function takeAITurn() {
  if (!aiTurnActive()) return;
  const mine = state.units.filter((unit) => unit.player === 2 && unit.alive);
  const inPlay = mine.filter((unit) => unit.location && unit.id !== state.deployedUnitId);
  const goal = state.positions.goals[2];

  // Finish a pending attack after moving.
  if (state.pendingAttackUnitId) {
    const unit = state.units.find((item) => item.id === state.pendingAttackUnitId);
    const target = unit && bestAITarget(unit, collectAttackTargets(unit));
    if (target) {
      aiStrike(unit, target);
      return;
    }
    if (!isDeploymentChoice()) {
      endTurn();
      return;
    }
  }

  // Taking the opponent's goal wins outright, so it beats everything else.
  const finisher = inPlay.find((unit) => {
    const option = collectReachable(unit).get(keyFor(goal.x, goal.y));
    return option && !option.occupant;
  });
  if (finisher) {
    moveUnit(finisher, goal.x, goal.y);
    return;
  }

  const bench = state.deployedUnitId ? [] : mine.filter((unit) => !unit.location);
  const openSpawns = bench.length ? MythosObjectives.deploySpots(state, 2) : [];
  const home = state.positions.goals[1];
  const rushers = state.units.filter((unit) => unit.player === 1 && unit.alive && unit.location && MythosCombat.hexDistance(unit, home) <= unit.move + 2);
  const blocker = inPlay.find((unit) => unit.x === home.x && unit.y === home.y);
  const defensive = aiMemory.style === "defensive";
  const defenders = inPlay.filter((unit) => aiTilt(unit) > 0);
  const wantBase = !blocker && (rushers.length > 0 || defensive || defenders.length > 0);
  const immediateGoalThreat = !blocker && rushers.some((unit) => MythosCombat.hexDistance(unit, home) <= unit.move);

  if (immediateGoalThreat) {
    const holder = [...inPlay].filter((unit) => {
      const option = collectReachable(unit).get(keyFor(home.x, home.y));
      return option && !option.occupant;
    }).sort((first, second) => aiTilt(second) - aiTilt(first))[0];
    if (holder) {
      aiStrategicAction({ type: "move", unit: holder, x: home.x, y: home.y });
      return;
    }
    const attack = MythosAI.bestHomeAttack(state, inPlay, blocker, collectReachable, collectAttackTargets, true);
    if (attack) {
      aiStrategicAction(attack);
      return;
    }
    const deployment = MythosAI.bestHomeDeployment(state, bench, openSpawns);
    if (deployment) {
      aiStrategicAction(deployment);
      return;
    }
  }

  const centerAction = MythosAI.centerAction(state, aiMemory, inPlay, bench, openSpawns, blocker, collectReachable, collectAttackTargets);
  if (centerAction) {
    aiStrategicAction(centerAction);
    return;
  }

  // Put a Mythos on the home base so it can't be taken; bulky ones are preferred.
  if (wantBase) {
    const holders = (rushers.length || defensive ? inPlay : defenders)
      .filter((unit) => {
        const option = collectReachable(unit).get(keyFor(home.x, home.y));
        return option && !option.occupant;
      })
      .sort((first, second) => aiTilt(second) - aiTilt(first));
    if (holders.length) {
      moveUnit(holders[0], home.x, home.y);
      if (aiTurnActive() && state.pendingAttackUnitId) scheduleAI();
      return;
    }
    if (rushers.length && openSpawns.length) {
      aiDeploy(aiPickBench(bench, true), openSpawns);
      return;
    }
  }

  const homeAttack = MythosAI.bestHomeAttack(state, inPlay, blocker, collectReachable, collectAttackTargets);
  if (homeAttack) {
    aiStrategicAction(homeAttack);
    return;
  }

  // Once the base is held, bring out more Mythos to go on the offensive.
  const baseSet = blocker && inPlay.length === 1;
  const reinforce = bench.length && (!inPlay.length || baseSet || aiShouldReinforce());
  if (reinforce && openSpawns.length) {
    aiDeploy(aiPickBench(bench, defensive && !blocker), openSpawns);
    return;
  }
  // Both spawns are filled: clear one so a reinforcement can deploy next turn.
  const clearing = reinforce && inPlay.length ? inPlay.filter((unit) => isSpawnTile(unit.x, unit.y, 2)) : [];

  // The base blocker holds its tile while threatened or when built for defense, but still strikes from it.
  const holding = blocker && (rushers.length || ((defensive || aiTilt(blocker) > 0) && inPlay.length > 1)) ? blocker : null;
  if (holding) {
    const target = bestAITarget(holding, collectAttackTargets(holding));
    if (target) {
      aiStrike(holding, target);
      return;
    }
  }
  const movers = inPlay.filter((unit) => unit !== holding);
  if (!movers.length) {
    endTurn();
    return;
  }

  let winning = null;
  let attack = null;
  let blockDeploy = null;
  let advance = null;
  for (const unit of movers) {
    const reachable = collectReachable(unit);
    for (const option of reachable.values()) {
      if (option.occupant) {
        const picked = bestAITarget(unit, new Map([[0, option]]));
        if (picked && (!attack || aiAttackScore(unit, picked) > aiAttackScore(attack.unit, attack.target))) attack = { unit, target: picked };
        continue;
      }
      if (option.x === goal.x && option.y === goal.y) winning = { unit, option };
      if (clearing.length && !clearing.includes(unit)) continue;
      if (isSpawnTile(option.x, option.y, 1)) blockDeploy ??= { unit, option };
      const destination = wantBase && aiTilt(unit) > 0 ? home : goal;
      const wanted = state.objectives.some((objective) => objective.owner !== 2 && MythosCombat.hexDistance(option, objective) <= 1);
      const distance = MythosCombat.hexDistance(option, destination) - (wanted ? 3 : 0);
      if (!advance || distance < advance.distance) advance = { unit, option, distance };
    }
  }

  if (winning) moveUnit(winning.unit, winning.option.x, winning.option.y);
  else if (attack) aiStrike(attack.unit, attack.target);
  else if (blockDeploy && state.units.some((unit) => unit.player === 1 && unit.alive && !unit.location)) moveUnit(blockDeploy.unit, blockDeploy.option.x, blockDeploy.option.y);
  else if (advance) moveUnit(advance.unit, advance.option.x, advance.option.y);
  else endTurn();
  if (aiTurnActive() && state.pendingAttackUnitId) scheduleAI();
}

function finishGame(player, message) {
  state.gameOver = true;
  state.selectedId = null;
  state.inspectedId = null;
  state.pendingAttackUnitId = null;
  state.reachable = new Map();
  elements.promptText.textContent = player ? `Player ${player} wins. ${message}` : message;
  elements.cancel.hidden = true;
  elements.selectionState.textContent = "GAME OVER";
  addLog(player ? `Player ${player} wins the crossing.` : message);
  render();
  showToast(player ? `Player ${player} wins the crossing.` : message);
  queueMatchResult(player, message);
}

function queueMatchResult(winner, reason) {
  const viewer = window.onlineSession?.inRoom ? window.onlineSession.player : localAI ? 1 : null;
  const name = winner ? document.querySelector(`#player-${winner === 1 ? "one" : "two"}-name`).textContent.trim() : "";
  matchResult = {
    winner,
    title: !winner ? "DRAW" : viewer && viewer !== winner ? "DEFEAT" : "VICTORY",
    winnerName: winner === 2 && localAI && !window.onlineSession?.inRoom ? "THE AI" : name || `PLAYER ${winner}`,
    reason,
    team: state.units.filter((unit) => !winner || unit.player === winner).map((unit) => ({ name: unit.name, image: unit.image, player: unit.player })),
  };
  document.querySelector("#view-match-result").hidden = false;
  resultQueued = true;
  showQueuedMatchResult();
}

function showMatchResult() {
  if (!matchResult || document.querySelector("#game-view").hidden || elements.combatOverlay.open || combatMapTimer || combatQueue.length) return;
  const panel = document.querySelector("#victory-panel");
  panel.dataset.result = matchResult.title.toLowerCase();
  document.querySelector("#victory-title").textContent = matchResult.title;
  document.querySelector("#victory-kicker").textContent = matchResult.winner ? "THE BATTLE IS COMPLETE" : "AN EVENLY FOUGHT BATTLE";
  document.querySelector("#victory-winner").textContent = matchResult.winner ? `${matchResult.winnerName} WINS` : "NEITHER SIDE CLAIMED VICTORY";
  document.querySelector("#victory-reason").textContent = matchResult.reason;
  const teams = [1, 2].map((player) => matchResult.team.filter((unit) => unit.player === player));
  document.querySelector("#victory-team").textContent = matchResult.winner
    ? matchResult.team.map((unit) => unit.name).join("  ·  ")
    : teams.map((team, index) => `PLAYER ${index + 1}: ${team.map((unit) => unit.name).join(" · ")}`).join("  |  ");
  const lineup = document.querySelector("#victory-lineup");
  lineup.classList.toggle("is-draw", !matchResult.winner);
  const portraitFor = (unit) => {
    const portrait = document.createElement("img");
    portrait.src = unit.image;
    portrait.alt = "";
    return portrait;
  };
  if (matchResult.winner) {
    lineup.replaceChildren(...matchResult.team.map(portraitFor));
  } else {
    const squads = teams.map((team, index) => {
      const squad = document.createElement("div");
      squad.className = `draw-squad draw-squad-${index + 1}`;
      squad.append(...team.map(portraitFor));
      return squad;
    });
    const versus = document.createElement("span");
    versus.className = "draw-versus";
    versus.textContent = "VS";
    lineup.replaceChildren(squads[0], versus, squads[1]);
  }
  resultQueued = false;
  if (!panel.open) panel.showModal();
}

function showQueuedMatchResult() {
  if (resultQueued) showMatchResult();
}

document.querySelector("#view-match-result").addEventListener("click", showMatchResult);
document.querySelector("#victory-continue").addEventListener("click", () => document.querySelector("#victory-panel").close());
document.querySelector("#victory-menu").addEventListener("click", showMainMenu);

function updateTurnStatus() {
  const one = document.querySelector("#player-one-chip");
  const two = document.querySelector("#player-two-chip");
  one.classList.toggle("is-current", state.currentPlayer === 1 && !state.gameOver);
  two.classList.toggle("is-current", state.currentPlayer === 2 && !state.gameOver);
  for (const [player, id] of [[1, "#player-one-status"], [2, "#player-two-status"]]) {
    const meter = document.querySelector(`#player-${player === 1 ? "one" : "two"}-mana`);
    meter.replaceChildren(Object.assign(document.createElement("b"), { textContent: state.mana[player - 1] }), Object.assign(document.createElement("i"), { textContent: `/ ${MythosObjectives.WIN_MANA} MANA` }));
    meter.style.setProperty("--mana", `${Math.min(100, state.mana[player - 1] / MythosObjectives.WIN_MANA * 100)}%`);
    let status = state.gameOver ? "Match ended" : state.currentPlayer === player ? "Your turn" : "Waiting";
    if (window.onlineSession?.inRoom && !state.gameOver) {
      status = window.onlineSession.reconnecting ? "Reconnecting" : !window.onlineSession.playing ? "In lobby" : !window.onlineSession.connected.every(Boolean) ? "Paused" : state.currentPlayer !== player ? "Waiting" : player === window.onlineSession.player ? "Your turn" : "Their turn";
    }
    document.querySelector(id).textContent = status;
  }
}

function clearDuelDisplay() {
  document.querySelector("#attacker-die").textContent = "·";
  document.querySelector("#defender-die").textContent = "·";
  document.querySelector("#attacker-label").textContent = "—";
  document.querySelector("#defender-label").textContent = "—";
  document.querySelector("#duel-result").textContent = "Attack a rival to see your last duel.";
  elements.duelRecap.hidden = true;
}

function setDuelDisplay(duel) {
  const outcome = CombatPresentation.describe(duel, CombatPresentation.plan(duel).outcome);
  document.querySelector("#attacker-die").textContent = duel.damageToDefender;
  document.querySelector("#defender-die").textContent = duel.damageToAttacker;
  document.querySelector("#attacker-label").textContent = duel.attackerName;
  document.querySelector("#defender-label").textContent = duel.defenderName;
  document.querySelector("#duel-result").textContent = outcome;
  elements.duelRecap.hidden = false;
  elements.duelRecap.textContent = outcome;
}

let combatTimers = [];
let combatAnimations = [];
let combatMapTimer = null;
let activeCombat = null;
let ignoredCombatCloses = 0;
const combatQueue = [];

function combatDelay(callback, delay) {
  combatTimers.push(setTimeout(callback, delay));
}

function clearCombatTimers() {
  combatTimers.forEach(clearTimeout);
  combatTimers = [];
  combatAnimations.forEach((animation) => animation.cancel());
  combatAnimations = [];
}

function closeCombatOverlay() {
  clearCombatTimers();
  if (elements.combatOverlay.open) elements.combatOverlay.close();
}

function cancelCombatOverlay() {
  clearTimeout(combatMapTimer);
  combatMapTimer = null;
  combatQueue.length = 0;
  activeCombat = null;
  if (elements.combatOverlay.open) ignoredCombatCloses += 1;
  closeCombatOverlay();
}

function positionCombatOverlay() {
  if (!elements.combatOverlay.open) return;
  const board = document.querySelector(".board-frame").getBoundingClientRect();
  const width = Math.min(board.width, window.innerWidth - 16);
  elements.combatOverlay.style.width = `${width}px`;
  const contentHeight = elements.combatOverlay.querySelector(".combat-content").scrollHeight + 28;
  const height = Math.min(Math.max(board.height, contentHeight, 320), window.innerHeight - 16);
  elements.combatOverlay.style.height = `${height}px`;
  elements.combatOverlay.style.left = `${Math.max(8, Math.min(board.left, window.innerWidth - width - 8))}px`;
  elements.combatOverlay.style.top = `${Math.max(8, Math.min(board.top, window.innerHeight - height - 8))}px`;
}

function showCombatOverlay(duel) {
  if (document.querySelector("#game-view").hidden) {
    showToast(CombatPresentation.describe(duel, CombatPresentation.plan(duel).outcome));
    return;
  }
  if (activeCombat || combatMapTimer) {
    combatQueue.push(duel);
    return;
  }
  activeCombat = duel;
  const plan = CombatPresentation.plan(duel);
  const biome = state.map.biomes[duel.attackerPosition.y][duel.attackerPosition.x];
  elements.combatOverlay.style.backgroundImage = `url("${artUrl("backgrounds", `${biome}.png`)}")`;
  const attacker = { player: duel.attackerPlayer, name: duel.attackerName, image: duel.attackerImage, role: "Attack", rolls: duel.attackerRolls, health: duel.attackerHealth, maxHealth: duel.attackerMaxHealth };
  const defender = { player: duel.defenderPlayer, name: duel.defenderName, image: duel.defenderImage, role: "Defense", rolls: duel.defenderRolls, health: duel.defenderHealthBefore ?? duel.defenderHealth, maxHealth: duel.defenderMaxHealth, objective: duel.objective };
  for (const contender of [attacker, defender]) {
    const side = contender.player === 1 ? "one" : "two";
    const portrait = document.querySelector(`#combat-${side}-portrait`);
    portrait.className = "combat-portrait";
    portrait.querySelector(".combat-impact").textContent = "";
    document.querySelector(`#combat-${side}-label`).textContent = contender.objective ? "OBJECTIVE" : `PLAYER ${contender.player === 1 ? "ONE" : "TWO"}`;
    document.querySelector(`#combat-${side}-name`).textContent = contender.name;
    const image = document.querySelector(`#combat-${side}-image`);
    image.hidden = Boolean(contender.objective);
    if (contender.image) image.src = contender.image;
    else image.removeAttribute("src");
    portrait.querySelector(".combat-objective").hidden = !contender.objective;
    document.querySelector(`#combat-${side}-hp`).textContent = contender.objective ? "CENTER OBJECTIVE" : `HP ${contender.health}/${contender.maxHealth}`;
    const dice = document.querySelector(`#combat-${side}-dice`);
    dice.replaceChildren();
    const label = document.createElement("span");
    label.className = "combat-roll-label";
    label.textContent = `${contender.role} dice`;
    dice.append(label);
    for (const roll of contender.rolls) {
      const die = document.createElement("span");
      die.className = `combat-die die-${roll.type} is-roll ${roll.canceled ? "is-canceled" : ""}`;
      die.textContent = `${dieLabel(roll.type)} ${dieLabel(roll.face)}`;
      die.title = `${roll.type}: ${roll.face}${roll.canceled ? ` (${roll.reason === "range" ? "out of range" : roll.reason === "miss" ? "miss" : `canceled by ${roll.reason}`})` : roll.reason ? ` (${roll.reason})` : ""}`;
      die.setAttribute("aria-label", die.title);
      dice.append(die);
    }
  }
  document.querySelector("#combat-result").textContent = "The dice are in motion...";
  const layer = document.querySelector("#combat-motion-layer");
  layer.replaceChildren();
  if (!elements.combatOverlay.open) elements.combatOverlay.showModal();
  positionCombatOverlay();
  const defenderSide = defender.player === 1 ? "one" : "two";
  const target = document.querySelector(`#combat-${defenderSide}-portrait`);
  const finish = () => {
    target.classList.add(`outcome-${plan.outcome}`);
    target.querySelector(".combat-impact").textContent = {
      hit: `-${duel.damageToDefender}`, defeated: `-${duel.damageToDefender} DEFEATED`,
      blocked: "BLOCKED", miss: "MISS", range: "OUT OF RANGE", "no-damage": "NO DAMAGE",
    }[plan.outcome];
    if (!duel.objective) document.querySelector(`#combat-${defenderSide}-hp`).textContent = `HP ${duel.defenderHealth}/${duel.defenderMaxHealth}`;
    document.querySelector("#combat-result").textContent = CombatPresentation.describe(duel, plan.outcome);
    positionCombatOverlay();
    combatDelay(closeCombatOverlay, reducedMotion.matches ? 1400 : 2100);
  };
  if (reducedMotion.matches) {
    finish();
    return;
  }
  const attackerSide = attacker.player === 1 ? "one" : "two";
  const bounds = layer.getBoundingClientRect();
  const center = (element) => {
    const rect = element.getBoundingClientRect();
    return { x: rect.left + rect.width / 2 - bounds.left, y: rect.top + rect.height / 2 - bounds.top };
  };
  const attackerPortrait = document.querySelector(`#combat-${attackerSide}-portrait`);
  const start = center(attackerPortrait);
  const end = center(target);
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const animateDie = (text, type, origin, destination, delay, duration, extraClass = "") => {
    const die = document.createElement("span");
    die.className = `combat-projectile projectile-${type} ${extraClass}`;
    die.textContent = text;
    die.style.left = `${origin.x}px`;
    die.style.top = `${origin.y}px`;
    layer.append(die);
    combatAnimations.push(die.animate([
      { transform: "translate(-50%, -50%) scale(.6)", opacity: 0 },
      { transform: "translate(-50%, -50%) scale(1)", opacity: 1, offset: .15 },
      { transform: `translate(calc(-50% + ${destination.x - origin.x}px), calc(-50% + ${destination.y - origin.y}px)) scale(.8)`, opacity: 0 },
    ], { duration, delay, fill: "both", easing: "ease-in-out" }));
  };
  let time = 250;
  let unusedBlocksShown = false;
  for (const wave of plan.waves) {
    if (wave.type === "magic") {
      const gather = { x: start.x + dx * .2, y: start.y + dy * .2 };
      const attackDice = document.querySelectorAll(`#combat-${attackerSide}-dice .combat-die`);
      wave.dice.forEach(({ roll, index }, waveIndex) => {
        const origin = center(attackDice[index]);
        animateDie(`MAG ${dieLabel(roll.face)}`, "magic", origin, gather, time + waveIndex * 180, 450);
      });
      const launch = time + 650 + (wave.dice.length - 1) * 180;
      const hits = wave.dice.filter(({ kind }) => kind === "hit");
      const misses = wave.dice.filter(({ kind }) => kind === "miss");
      const allMissed = misses.length === wave.dice.length;
      const fraction = allMissed ? 1.25 : hits.length ? 1 : .45;
      const destination = { x: start.x + dx * fraction, y: start.y + dy * fraction + (allMissed ? -60 : 0) };
      const orb = document.createElement("span");
      orb.className = `combat-projectile projectile-magic magic-orb${allMissed ? " magic-miss" : ""}`;
      orb.textContent = `MAG ×${wave.dice.length}`;
      orb.style.left = `${gather.x}px`;
      orb.style.top = `${gather.y}px`;
      layer.append(orb);
      const buildup = launch - time;
      const duration = buildup + 750;
      const frames = [
        { transform: "translate(-50%, -50%) scale(.12)", opacity: 0, offset: 0 },
        { transform: "translate(-50%, -50%) scale(.2)", opacity: .7, offset: 180 / duration },
      ];
      wave.dice.forEach((_, index) => {
        frames.push({
          transform: `translate(-50%, -50%) scale(${.3 + .7 * (index + 1) / wave.dice.length})`,
          opacity: 1,
          offset: (450 + index * 180) / duration,
        });
      });
      frames.push(
        { transform: "translate(-50%, -50%) scale(1)", opacity: 1, offset: buildup / duration },
        { transform: `translate(calc(-50% + ${destination.x - gather.x}px), calc(-50% + ${destination.y - gather.y}px)) scale(.8)`, opacity: 0, offset: 1 },
      );
      combatAnimations.push(orb.animate(frames, { duration, delay: time, fill: "both", easing: "linear" }));
      if (hits.length && misses.length) {
        combatDelay(() => { orb.textContent = `MAG ×${hits.length}`; }, launch);
        misses.forEach((_, index) => {
          const missDestination = { x: start.x + dx * 1.25, y: end.y + (index % 2 ? -50 : 50) };
          animateDie("MAG MISS", "magic", gather, missDestination, launch + index * 60, 750, "magic-miss");
        });
      }
      if (hits.length && plan.unusedBlocks.length) {
        const intercept = { x: start.x + dx * .7, y: start.y + dy * .7 };
        plan.unusedBlocks.forEach((_, index) => {
          animateDie("BLOCK", "defense", end, intercept, launch, 450);
          animateDie("BLOCK", "defense", intercept, { x: end.x, y: end.y + (index % 2 ? -55 : 55) }, launch + 450, 350, "defense-scattered");
        });
        unusedBlocksShown = true;
      }
      time = launch + 850 + Math.max(0, misses.length - 1) * 60;
      continue;
    }
    if (wave.type === "melee" && wave.dice.some(({ kind }) => kind !== "range")) {
      const onlyMisses = wave.dice.every(({ kind }) => kind === "miss");
      const lungeDuration = 750 + (wave.dice.length - 1) * 140;
      combatAnimations.push(attackerPortrait.animate([
        { transform: "translate(0, 0)" },
        { transform: `translate(${dx * .42}px, ${dy * .42 + (onlyMisses ? -25 : 0)}px)`, offset: .4 },
        { transform: `translate(${dx * .42}px, ${dy * .42 + (onlyMisses ? -25 : 0)}px)`, offset: .65 },
        { transform: "translate(0, 0)" },
      ], { duration: lungeDuration, delay: time, fill: "both", easing: "ease-in-out" }));
    }
    wave.dice.forEach(({ roll, kind }, index) => {
      const delay = time + index * 140;
      const fraction = kind === "block" ? .62 : kind === "miss" ? 1.25 : kind === "range" ? .45 : 1;
      const destination = { x: start.x + dx * fraction, y: start.y + dy * fraction + (kind === "miss" ? (index % 2 ? -35 : 35) : 0) };
      animateDie(`${dieLabel(roll.type)} ${dieLabel(roll.face)}`, roll.type, start, destination, delay, 650);
      if (kind === "block") animateDie("BLOCK", "defense", end, destination, delay + 90, 560);
    });
    time += 800 + (wave.dice.length - 1) * 140;
  }
  if (!unusedBlocksShown) {
    plan.unusedBlocks.forEach((_, index) => {
      animateDie("BLOCK", "defense", end, { x: end.x, y: end.y - 35 }, 250 + index * 190, 650);
    });
    time = Math.max(time, 900 + Math.max(0, plan.unusedBlocks.length - 1) * 190);
  }
  combatDelay(finish, time + 100);
}

document.querySelector("#close-combat").addEventListener("click", closeCombatOverlay);
elements.combatOverlay.addEventListener("close", () => {
  clearCombatTimers();
  if (ignoredCombatCloses) {
    ignoredCombatCloses -= 1;
    return;
  }
  const duel = activeCombat;
  activeCombat = null;
  if (!duel) return;
  const plan = CombatPresentation.plan(duel);
  const position = duel.defenderPosition;
  const cell = position && elements.board.querySelector(`.cell[data-x="${position.x}"][data-y="${position.y}"]`);
  if (cell) {
    cell.classList.add("combat-map-outcome", `outcome-${plan.outcome}`);
    if (plan.outcome === "defeated" && duel.defenderImage) {
      const ghost = document.createElement("img");
      ghost.className = "combat-map-defeated";
      ghost.src = duel.defenderImage;
      ghost.alt = "";
      cell.append(ghost);
    }
    const popup = document.createElement("span");
    popup.className = "combat-map-popup";
    popup.textContent = plan.outcome === "hit" || plan.outcome === "defeated" ? `-${duel.damageToDefender}` : plan.outcome === "blocked" ? "BLOCKED" : plan.outcome === "range" ? "OUT OF RANGE" : plan.outcome === "no-damage" ? "NO DAMAGE" : "MISS";
    cell.append(popup);
  }
  showToast(CombatPresentation.describe(duel, plan.outcome));
  combatMapTimer = setTimeout(() => {
    combatMapTimer = null;
    if (cell) cell.classList.remove("combat-map-outcome", `outcome-${plan.outcome}`);
    cell?.querySelector(".combat-map-popup")?.remove();
    cell?.querySelector(".combat-map-defeated")?.remove();
    if (combatQueue.length) showCombatOverlay(combatQueue.shift());
    else {
      showQueuedMatchResult();
      scheduleAI();
    }
  }, reducedMotion.matches ? 400 : 1500);
});
window.addEventListener("resize", positionCombatOverlay);

function addLog(message) {
  const item = document.createElement("li");
  const time = document.createElement("time");
  time.textContent = String(elements.log.children.length + 1).padStart(2, "0");
  item.append(time, document.createTextNode(message));
  elements.log.prepend(item);
  while (elements.log.children.length > 6) elements.log.lastElementChild.remove();
}

let toastTimer;
function showToast(message) {
  elements.toast.textContent = message;
  elements.toast.classList.add("is-visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => elements.toast.classList.remove("is-visible"), 1800);
}

function clearInspection() {
  if (isOwnAttackPhase()) {
    state.inspectedId = null;
    render();
    return;
  }
  state.selectedId = null;
  state.inspectedId = null;
  state.reachable = new Map();
  elements.promptText.textContent = "Select one of your units from the bench or board.";
  elements.cancel.hidden = true;
  elements.selectionState.textContent = "NO SELECTION";
  render();
}

elements.cancel.addEventListener("click", clearInspection);
elements.finishTurn.addEventListener("click", () => {
  if (!isOwnAttackPhase() || aiTurnActive()) return;
  if (window.onlineSession?.inRoom) window.onlineSession.finishTurn(state.pendingAttackUnitId);
  else endTurn();
});
document.querySelector("#close-inspector").addEventListener("click", clearInspection);
elements.moveInspected.addEventListener("click", () => selectUnit(getInspected()));

function readyLocalTeams() {
  if (localAI && localAITeam) {
    const team = window.onlineSession.getTeam(1);
    if (!team) {
      showToast("Build and save a complete six-Mythos team for Player 1 first.");
      return false;
    }
    localAITeam = team;
  }
  if (!localTeams) return true;
  const teams = [window.onlineSession.getTeam(1), window.onlineSession.getTeam(2)];
  if (teams.some((team) => !team)) {
    showToast("Build and save a complete six-Mythos team for both players first.");
    return false;
  }
  localTeams = teams;
  return true;
}

document.querySelector("#new-game").addEventListener("click", () => {
  if (window.onlineSession?.inRoom) return showToast("Leave the room to start a new local game.");
  if (!readyLocalTeams()) return;
  startMap(randomMapSeed());
});
document.querySelector("#map-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const seed = elements.mapSeed.value.trim().toLowerCase();
  if (!MAP_SEED_PATTERN.test(seed)) {
    showToast("Enter a map seed like v6-1234abcd, v5-1234abcd, v4-1234abcd, v3-1234abcd, v2-1234abcd, or 1234abcd.");
    return;
  }
  if (window.onlineSession?.inRoom) return showToast("Leave the room to load another map.");
  if (!readyLocalTeams()) return;
  startMap(seed);
  event.currentTarget.closest("details").open = false;
});
document.querySelector("#save-map").addEventListener("click", () => {
  try {
    localStorage.setItem(SAVED_MAPS_KEY, JSON.stringify([...new Set([...savedMapSeeds(), state.map.seed])]));
    renderSavedMaps(state.map.seed);
    showToast(`${state.map.name} saved.`);
  } catch {
    showToast("Could not save this map in your browser.");
  }
});
elements.savedMaps.addEventListener("change", () => {
  if (elements.savedMaps.value) elements.mapSeed.value = elements.savedMaps.value;
});
document.querySelector("#delete-map").addEventListener("click", () => {
  const seed = elements.savedMaps.value;
  if (!seed) return;
  try {
    localStorage.setItem(SAVED_MAPS_KEY, JSON.stringify(savedMapSeeds().filter((saved) => saved !== seed)));
    renderSavedMaps();
    showToast("Saved map removed.");
  } catch {
    showToast("Could not remove this saved map.");
  }
});
function openSquad() {
  if (document.body.classList.contains("commander-theme")) {
    const inspected = getInspected();
    squadPreviewId = inspected?.player === state.currentPlayer ? inspected.id : null;
    renderRoster();
  }
  elements.squadPanel.showModal();
}
elements.openSquad.addEventListener("click", openSquad);
document.querySelector("#open-squad-top").addEventListener("click", openSquad);
document.querySelector("#open-win-conditions").addEventListener("click", () => document.querySelector("#win-conditions-panel").showModal());
document.querySelector("#close-win-conditions").addEventListener("click", () => document.querySelector("#win-conditions-panel").close());
document.querySelector("#win-conditions-panel").addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    event.preventDefault();
    event.currentTarget.close();
  }
});
elements.squadPreviewAction.addEventListener("click", () => {
  const unit = state.units.find((item) => item.id === squadPreviewId && item.player === state.currentPlayer);
  if (!unit || !canUseSquadUnit(unit)) {
    showToast("This Mythos cannot act right now.");
    return;
  }
  elements.squadPanel.close();
  chooseUnit(unit);
  if (!getSelected()) focusInspector();
});
document.querySelector("#close-squad").addEventListener("click", () => elements.squadPanel.close());
elements.squadPanel.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    event.preventDefault();
    elements.squadPanel.close();
  }
});
const urlSeed = new URLSearchParams(location.search).get("map")?.toLowerCase();
startMap(urlSeed && MAP_SEED_PATTERN.test(urlSeed) ? urlSeed : randomMapSeed());

// Pull the latest stats from the Google Sheet; a match already in progress keeps the stats it started with.
async function refreshMythosData(maxAge = 0) {
  const updated = await MythosData.refresh({ maxAge });
  document.querySelector("#roster-status").textContent = MythosData.source === "unavailable"
    ? "The Mythos roster is unavailable. Connect to the sheet to play."
    : !MythosData.catalog.length
      ? "No live Mythos are available in the last loaded roster."
      : MythosData.lastError || MythosData.source === "cache"
        ? "Using the last loaded Mythos roster; the sheet is unavailable."
        : "";
  return updated;
}
MythosData.onUpdate(() => {
  MythosData.repaintBiomes();
  syncMenuArt();
  commanderShowcase.sync();
  if (!hasStartedMatch && !window.onlineSession?.inRoom) startMap(state.map.seed);
});
refreshMythosData();
setInterval(() => refreshMythosData(30000), 60000);

window.__debugBoard = () => {
  console.table(Array.from({ length: SIZE }, (_, y) =>
    Object.fromEntries(Array.from({ length: SIZE }, (_, x) => [String(x), state.board[y][x] ?? "-"]))
  ));
};
