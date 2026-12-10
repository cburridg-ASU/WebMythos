const SIZE = 7;
const BENCH_SIZE = 6;

const MYTHOS_NAMES = [
  "Dum Roc", "Hyemire", "Tatsu", "Stagger", "Leawi", "Workabee", "Hivory", "Crystoderm", "Guish", "Golouper",
  "Runactanid", "Bullush", "Gnatini", "Willowidow", "Shroomling", "Shroom Brute", "Sherm", "Devouworm", "Barbearian", "Treecoy",
  "Grimic", "Orcaboom", "Primed Orcaboom", "Rotten Dullberry", "Vermis The Foul", "Dusk Howl", "Foliodile", "Ramberg", "Styx", "Potatoad",
  "Tomatoad", "Suraxu", "Armordillo", "Rodenizen", "Boanoko", "Percula", "Geckodon", "Shiverine", "Ogrinn", "Enlightened Ogrinn",
  "Pawnguin", "Queenguin", "Emporice", "Turborus", "Iglortoise", "Stratoise", "Topaz", "Day Boris", "Night Boris", "Spine",
  "Denferno", "Membrain", "Mastermind", "Polyp", "Static Imp", "Necross", "Scourgeon", "Eggling", "Theagle", "Flariot",
  "Iceopod", "Snolipoli", "Layer 118", "Gillblin", "Commander Shork", "Fluffle", "Nix", "Belloom", "Belloss", "Bellorum",
  "Fiasco", "Yaga", "Clawoseum", "Slab", "King Krill", "Porque", "Tormand", "Acolite", "Pyrage", "Wizzap",
  "Shamud", "Chillock", "Icicle Imp", "Frenzied Icicle Imp", "Saber Stegosaur", "Baroosa", "Glastreorb", "Sirius", "Mantark", "Roachen",
  "Grimbly", "Pharoar", "Skoul", "Graviter", "Shimmering Welp", "Dragoon Magi", "Elcian", "Bwobble", "Loch", "Hydrake",
  "Raptear", "Warrex", "Kash", "Glizzard", "Greyvern", "Daxagon", "Akontista", "Uriah", "Limbo", "Tsunamitan",
  "Eclipsitan", "Oakitan", "Territan", "Frostitan", "Magmitan", "Oblivitan",
];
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
const MAP_SEED_PATTERN = /^(?:v2-)?[0-9a-f]{8}$/;
const SAVED_MAPS_KEY = "mythos.savedMaps.v1";

const SPAWN_POSITIONS = {
  1: [{ x: 0, y: 1 }, { x: 0, y: 5 }],
  2: [{ x: SIZE - 1, y: 1 }, { x: SIZE - 1, y: 5 }],
};

const GOAL_POSITIONS = {
  1: { x: SIZE - 1, y: Math.floor(SIZE / 2) },
  2: { x: 0, y: Math.floor(SIZE / 2) },
};

const state = {
  board: [],
  map: null,
  units: [],
  currentPlayer: 1,
  selectedId: null,
  inspectedId: null,
  reachable: new Map(),
  round: 1,
  gameOver: false,
  lastMove: null,
  moveCount: 0,
};

const elements = {
  board: document.querySelector("#board"),
  roster: document.querySelector("#roster"),
  legendCard: document.querySelector("#legend-card"),
  legendStats: document.querySelector("#legend-stats"),
  selectionState: document.querySelector("#selection-state"),
  promptText: document.querySelector("#prompt-text"),
  cancel: document.querySelector("#cancel-selection"),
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
  inspectorImage: document.querySelector("#inspector-image"),
  inspectorTeam: document.querySelector("#inspector-team"),
  inspectorName: document.querySelector("#inspector-name"),
  inspectorMove: document.querySelector("#inspector-move"),
  inspectorFaces: document.querySelector("#inspector-faces"),
  moveInspected: document.querySelector("#move-inspected"),
  mapName: document.querySelector("#page-title"),
  mapSeed: document.querySelector("#map-seed"),
  seedLabel: document.querySelector("#seed-label"),
  savedMaps: document.querySelector("#saved-maps"),
  combatOverlay: document.querySelector("#combat-overlay"),
};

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
  const isExpanded = seed.startsWith("v2-");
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
  const available = Array.from({ length: SIZE * SIZE }, (_, index) => ({ x: index % SIZE, y: Math.floor(index / SIZE) }));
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
  return `v2-${Math.floor(Math.random() * 4294967296).toString(16).padStart(8, "0")}`;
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
  state.map = generateMap(seed);
  elements.mapName.textContent = state.map.name;
  elements.mapSeed.value = seed;
  elements.seedLabel.textContent = seed;
  document.title = `Mythos | ${state.map.name}`;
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
  const mythosRoster = MYTHOS_NAMES.map((name, index) => ({
    name,
    image: artUrl("monsters", `${index + 1}${name}_Idle.png`),
  }));

  for (let index = mythosRoster.length - 1; index > 0; index -= 1) {
    const randomIndex = Math.floor(Math.random() * (index + 1));
    [mythosRoster[index], mythosRoster[randomIndex]] = [mythosRoster[randomIndex], mythosRoster[index]];
  }

  return [1, 2].flatMap((player) =>
    mythosRoster.slice((player - 1) * BENCH_SIZE, player * BENCH_SIZE).map((mythos, index) => ({
      ...mythos,
      player,
      id: `mythos-${player}-${index}`,
      move: 2 + Math.floor(Math.random() * 2),
      faces: [0, ...Array.from({ length: 5 }, () => 1 + Math.floor(Math.random() * 6))],
      bobDuration: 2.4 + Math.random() * 2,
      bobDelay: -Math.random() * 4,
      alive: true,
      x: null,
      y: null,
      location: null,
    }))
  );
}

function isSpawnTile(x, y, player) {
  return SPAWN_POSITIONS[player].some((spot) => spot.x === x && spot.y === y);
}

function isGoalTile(x, y, player) {
  const goal = GOAL_POSITIONS[player];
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
  if (elements.squadPanel.open) elements.squadPanel.close();
  closeCombatOverlay();
  state.board = makeBoard();
  state.units = createUnits();
  state.currentPlayer = 1;
  state.selectedId = null;
  state.inspectedId = null;
  state.reachable = new Map();
  state.round = 1;
  state.moveCount = 0;
  state.gameOver = false;
  state.lastMove = null;

  elements.log.replaceChildren();
  elements.round.textContent = "01";
  elements.promptText.textContent = "Select one of your units from the bench or board.";
  elements.cancel.hidden = true;
  elements.selectionState.textContent = "NO SELECTION";
  setDuelDisplay("·", "·", "—", "—", "A duel appears here when units meet.");
  addLog("The field is set. Player One opens the match.");
  render();
  updateTurnStatus();
}

function collectReachable(unit) {
  const reachable = new Map();

  if (!unit.location) {
    for (const spawn of SPAWN_POSITIONS[unit.player]) {
      if (!getOccupant(spawn.x, spawn.y)) {
        reachable.set(keyFor(spawn.x, spawn.y), { x: spawn.x, y: spawn.y, occupant: null });
      }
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

      if (nx < 0 || ny < 0 || nx >= SIZE || ny >= SIZE) continue;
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

  return reachable;
}

function inspectUnit(unit) {
  if (!unit || !unit.alive || state.gameOver) return;
  state.inspectedId = unit.id;
  state.selectedId = null;
  state.reachable = new Map();
  elements.promptText.textContent = unit.player === state.currentPlayer
    ? `${unit.name} is ready.`
    : `${unit.name} belongs to Player ${unit.player}.`;
  elements.cancel.hidden = true;
  elements.selectionState.textContent = `PLAYER ${unit.player}`;
  render();
  renderLegend(unit);
  if (!elements.squadPanel.open) focusInspector();
}

function focusInspector() {
  const control = elements.moveInspected.hidden ? document.querySelector("#close-inspector") : elements.moveInspected;
  control.focus({ preventScroll: true });
}

function selectUnit(unit) {
  if (!unit || !unit.alive || state.gameOver) return;
  if (window.onlineSession?.inRoom && !window.onlineSession.canControl(unit.player)) {
    showToast("Wait for your turn.");
    return;
  }
  if (unit.player !== state.currentPlayer) {
    showToast("It is not that side's turn.");
    return;
  }

  state.selectedId = unit.id;
  state.inspectedId = unit.id;
  state.reachable = collectReachable(unit);
  elements.promptText.textContent = unit.location
    ? `${unit.name} can move to a connected space or strike a rival.`
    : `${unit.name} is in the bench. Choose an open spawn tile for your side.`;
  elements.cancel.hidden = false;
  elements.selectionState.textContent = `PLAYER ${unit.player}`;
  render();
  renderLegend(unit);
  elements.board.querySelector(".cell.is-move, .cell.is-duel")?.focus({ preventScroll: true });
}

function render() {
  renderBoard();
  renderRoster();
  updateTurnStatus();
  const selected = getSelected();
  const inspected = getInspected();
  const selectedBiome = inspected?.location ? state.map.biomes[inspected.y][inspected.x] : null;
  elements.biomeBackdrops.forEach((backdrop) => backdrop.classList.toggle("is-visible", backdrop.dataset.biome === selectedBiome));
  elements.inspector.hidden = !inspected;
  if (inspected) {
    elements.inspectorImage.src = inspected.image;
    elements.inspectorTeam.textContent = `PLAYER ${inspected.player} · ${inspected.location ? selectedBiome : "BENCH"}`;
    elements.inspectorName.textContent = inspected.name;
    elements.inspectorMove.textContent = `MOVE ${inspected.move}`;
    elements.inspectorFaces.textContent = `DIE ${inspected.faces.map((face) => face === 0 ? "×" : face).join("  ")}`;
    elements.moveInspected.hidden = inspected.player !== state.currentPlayer || state.gameOver || Boolean(window.onlineSession?.inRoom && !window.onlineSession.canControl(inspected.player));
    elements.moveInspected.disabled = Boolean(selected);
    elements.moveInspected.textContent = selected ? "Selected" : inspected.location ? "Move" : "Deploy";
  } else {
    elements.legendCard.innerHTML = '<div class="empty-portrait" aria-hidden="true">✳</div><div class="legend-info"><p class="legend-name">No unit selected</p></div>';
    elements.legendStats.hidden = true;
    document.querySelector(".mini-die")?.remove();
  }
  elements.hudLabel.textContent = state.gameOver ? "MATCH ENDED" : `PLAYER ${inspected?.player ?? state.currentPlayer}`;
  elements.hudUnit.textContent = inspected ? inspected.name : state.gameOver ? "Battle complete" : "Choose a Mythos";
  elements.squadPlayer.textContent = `PLAYER ${state.currentPlayer}`;
}

function renderBoard() {
  const fragment = document.createDocumentFragment();
  const selected = getInspected();

  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      const key = keyFor(x, y);
      const cell = document.createElement("button");
      const occupant = getOccupant(x, y);
      const target = state.reachable.get(key);
      const isSelected = selected && selected.x === x && selected.y === y;
      const lastMove = state.lastMove && state.lastMove.x === x && state.lastMove.y === y;

      cell.type = "button";
      cell.className = "cell";
      cell.style.left = `${(x + (y % 2) * 0.5) / 7.5 * 100}%`;
      cell.style.top = `${y * 0.75 / 5.5 * 100}%`;
      cell.style.setProperty("--terrain", `url("${artUrl("board", `${state.map.biomes[y][x]}.png`)}")`);
      cell.setAttribute("role", "gridcell");
      const tileType = isSpawnTile(x, y, 1) || isSpawnTile(x, y, 2) ? ", spawn" : isGoalTile(x, y, 1) || isGoalTile(x, y, 2) ? ", goal" : "";
      cell.setAttribute("aria-label", `${state.map.biomes[y][x]} hex ${x + 1}, ${y + 1}${tileType}${occupant ? `, ${occupant.name}, Player ${occupant.player}` : ""}`);

      if (isSpawnTile(x, y, 1) || isSpawnTile(x, y, 2)) cell.classList.add("is-spawn");
      if (isSpawnTile(x, y, 1)) cell.classList.add("is-spawn-one");
      if (isSpawnTile(x, y, 2)) cell.classList.add("is-spawn-two");
      if (isGoalTile(x, y, 1) || isGoalTile(x, y, 2)) cell.classList.add("is-goal");
      if (target) cell.classList.add(target.occupant ? "is-duel" : "is-move");
      if (isSelected) cell.classList.add("is-selected");
      if (lastMove) cell.classList.add("is-last-move");

      if (cell.classList.contains("is-spawn") || cell.classList.contains("is-goal")) {
        const marker = document.createElement("span");
        marker.className = "hex-marker";
        marker.setAttribute("aria-hidden", "true");
        marker.textContent = cell.classList.contains("is-goal") ? "★" : x === 0 ? "I" : "II";
        cell.append(marker);
      }

      if (occupant) {
        const piece = document.createElement("span");
        piece.className = `piece ${occupant.player === 2 ? "player-two" : ""} ${state.inspectedId === occupant.id ? "is-active" : ""}`;
        const image = document.createElement("img");
        image.src = occupant.image;
        image.alt = "";
        image.style.setProperty("--bob-duration", `${occupant.bobDuration}s`);
        image.style.setProperty("--bob-delay", `${occupant.bobDelay}s`);
        piece.append(image);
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
  const units = state.units.filter((unit) => unit.player === state.currentPlayer);

  for (const unit of units) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `roster-item ${state.inspectedId === unit.id ? "is-active" : ""} ${unit.alive ? "" : "is-defeated"}`;
    button.disabled = !unit.alive || state.gameOver;
    button.innerHTML = `
      <span class="roster-sigil ${unit.player === 2 ? "player-two" : ""}"><img src="${unit.image}" alt=""></span>
      <span class="roster-copy">
        <strong>${unit.name}</strong>
        <small>${unit.alive ? (unit.location ? "On board" : "In bench") : "Defeated"} · Move ${unit.move}</small>
      </span>
      <span class="roster-move">${unit.location ? "LIVE" : "READY"}</span>
    `;
    button.addEventListener("click", () => {
      inspectUnit(unit);
      elements.squadPanel.close();
      focusInspector();
    });
    fragment.append(button);
  }

  elements.roster.replaceChildren(fragment);
}

function renderLegend(unit) {
  document.querySelector(".mini-die")?.remove();
  const portraitClass = unit.player === 2 ? "legend-portrait player-two" : "legend-portrait";
  elements.legendCard.innerHTML = `<div class="${portraitClass}"><img src="${unit.image}" alt=""></div><div class="legend-info"><p class="legend-name">${unit.name}</p><p class="legend-description">${unit.location ? "On board" : "In bench"}</p></div>`;
  elements.legendStats.hidden = false;
  elements.legendStats.innerHTML = `<span class="stat">MOVE <b>${unit.move}</b></span><span class="stat">DIE <b>D6</b></span><span class="stat">TEAM <b>${unit.player === 1 ? "I" : "II"}</b></span>`;

  const faces = unit.faces.map((value) => `<span class="mini-face ${value === 0 ? "is-miss" : ""}">${value === 0 ? "×" : value}</span>`).join("");
  elements.legendStats.insertAdjacentHTML("afterend", `<div class="mini-die" aria-label="${unit.name}'s die faces">${faces}</div>`);
}

function onCellClick(x, y) {
  if (state.gameOver) return;

  const key = keyFor(x, y);
  const occupant = getOccupant(x, y);
  const selected = getSelected();
  const target = state.reachable.get(key);

  if (!selected) {
    if (occupant) {
      inspectUnit(occupant);
      return;
    }
    showToast("Select one of your units first.");
    return;
  }

  if (target) {
    if (window.onlineSession?.inRoom) {
      window.onlineSession.performAction(selected.id, x, y);
      return;
    }
    if (target.occupant && target.occupant.player !== selected.player) {
      resolveDuel(selected, target.occupant, target.approach);
      return;
    }

    if (!selected.location && isSpawnTile(x, y, selected.player)) {
      deployUnit(selected, x, y);
      return;
    }

    if (selected.location) {
      moveUnit(selected, x, y);
      return;
    }
  }

  if (occupant) {
    inspectUnit(occupant);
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
  if (getOccupant(x, y)) return;
  if (!isSpawnTile(x, y, unit.player)) return;

  state.board[y][x] = unit.id;
  unit.x = x;
  unit.y = y;
  unit.location = keyFor(x, y);
  unit.alive = true;
  state.lastMove = { x, y };
  addLog(`${unit.name} deploys to the ${unit.player === 1 ? "Player One" : "Player Two"} spawn.`);
  endTurn();
}

function moveUnit(unit, x, y) {
  if (!unit.location) return;

  state.board[unit.y][unit.x] = null;
  unit.x = x;
  unit.y = y;
  unit.location = keyFor(x, y);
  state.board[y][x] = unit.id;
  state.lastMove = { x, y };
  addLog(`${unit.name} advances along the lane.`);

  if (isGoalTile(x, y, unit.player)) {
    finishGame(unit.player, `${unit.name} reaches the opposing goal.`);
    return;
  }

  endTurn();
}

function resolveDuel(attacker, defender, approach) {
  state.board[attacker.y][attacker.x] = null;
  attacker.x = approach.x;
  attacker.y = approach.y;
  attacker.location = keyFor(approach.x, approach.y);
  state.board[approach.y][approach.x] = attacker.id;
  state.lastMove = { x: approach.x, y: approach.y };

  const attackerRoll = roll(attacker);
  const defenderRoll = roll(defender);
  const attackerScore = attackerRoll.score;
  const defenderScore = defenderRoll.score + (defender.defense ?? 0);
  const winner = attackerScore === defenderScore ? null : attackerScore > defenderScore ? attacker : defender;
  const loser = winner ? (winner === attacker ? defender : attacker) : null;
  const outcome = !winner ? "The duel is a tie." : winner === attacker ? `${attacker.name} wins the duel.` : `${defender.name} holds the lane.`;

  setDuelDisplay(attackerRoll.face, defenderRoll.face, attacker.name, defender.name, `${attackerScore} vs ${defenderScore} · ${outcome}`);
  showCombatOverlay({ attacker: attackerRoll.face, defender: defenderRoll.face, attackerScore, defenderScore, attackerName: attacker.name, defenderName: defender.name, attackerPlayer: attacker.player, defenderPlayer: defender.player, attackerImage: attacker.image, defenderImage: defender.image, outcome });

  if (loser) {
    state.board[loser.y][loser.x] = null;
    loser.alive = false;
    loser.x = null;
    loser.y = null;
    loser.location = null;
  }
  addLog(`${attacker.name} rolled ${attackerRoll.face}; ${defender.name} rolled ${defenderRoll.face}. ${outcome}`);

  if (attacker.alive && isGoalTile(attacker.x, attacker.y, attacker.player)) {
    finishGame(attacker.player, `${attacker.name} reaches the opposing goal after a duel.`);
    return;
  }
  if (loser && !state.units.some((unit) => unit.player === loser.player && unit.alive)) {
    finishGame(winner.player, `${winner.name} defeats the final rival.`);
    return;
  }

  endTurn();
}

function roll(unit) {
  const face = unit.faces[Math.floor(Math.random() * unit.faces.length)];
  let score = face;
  if (unit.critical && face === 6) score = 7;
  return { face: face === 0 ? "×" : face, score };
}

function endTurn() {
  state.moveCount += 1;
  if (state.currentPlayer === 2) state.round += 1;
  state.currentPlayer = state.currentPlayer === 1 ? 2 : 1;
  state.selectedId = null;
  state.inspectedId = null;
  state.reachable = new Map();
  elements.round.textContent = String(state.round).padStart(2, "0");
  elements.promptText.textContent = `Player ${state.currentPlayer}, choose a unit from the bench or a highlighted tile.`;
  elements.cancel.hidden = true;
  elements.selectionState.textContent = "NO SELECTION";
  render();
}

function finishGame(player, message) {
  state.gameOver = true;
  state.selectedId = null;
  state.inspectedId = null;
  state.reachable = new Map();
  elements.promptText.textContent = `Player ${player} wins. ${message}`;
  elements.cancel.hidden = true;
  elements.selectionState.textContent = "GAME OVER";
  addLog(`Player ${player} wins the crossing.`);
  render();
  showToast(`Player ${player} wins the crossing.`);
}

function updateTurnStatus() {
  const one = document.querySelector("#player-one-chip");
  const two = document.querySelector("#player-two-chip");
  one.classList.toggle("is-current", state.currentPlayer === 1 && !state.gameOver);
  two.classList.toggle("is-current", state.currentPlayer === 2 && !state.gameOver);
  for (const [player, id] of [[1, "#player-one-status"], [2, "#player-two-status"]]) {
    let status = state.gameOver ? "Match ended" : state.currentPlayer === player ? "Your turn" : "Waiting";
    if (window.onlineSession?.inRoom && !state.gameOver) {
      status = window.onlineSession.reconnecting ? "Reconnecting" : !window.onlineSession.playing ? "In lobby" : !window.onlineSession.connected.every(Boolean) ? "Paused" : state.currentPlayer !== player ? "Waiting" : player === window.onlineSession.player ? "Your turn" : "Their turn";
    }
    document.querySelector(id).textContent = status;
  }
}

function setDuelDisplay(attacker, defender, attackerName, defenderName, result) {
  document.querySelector("#attacker-die").textContent = attacker;
  document.querySelector("#defender-die").textContent = defender;
  document.querySelector("#attacker-label").textContent = attackerName;
  document.querySelector("#defender-label").textContent = defenderName;
  document.querySelector("#duel-result").textContent = result;
  elements.duelRecap.hidden = attackerName === "—" && defenderName === "—";
  elements.duelRecap.textContent = `${attackerName} ${attacker} vs ${defenderName} ${defender} · ${result}`;

  for (const id of ["#attacker-die", "#defender-die"]) {
    const die = document.querySelector(id);
    die.classList.remove("is-roll");
    void die.offsetWidth;
    die.classList.add("is-roll");
  }
}

let combatTimer;
function closeCombatOverlay() {
  clearTimeout(combatTimer);
  if (elements.combatOverlay.open) elements.combatOverlay.close();
}

function positionCombatOverlay() {
  if (!elements.combatOverlay.open) return;
  const board = document.querySelector(".board-frame").getBoundingClientRect();
  const width = Math.min(board.width, window.innerWidth - 16);
  const height = Math.min(board.height, window.innerHeight - 16);
  elements.combatOverlay.style.width = `${width}px`;
  elements.combatOverlay.style.height = `${height}px`;
  elements.combatOverlay.style.left = `${Math.max(8, Math.min(board.left, window.innerWidth - width - 8))}px`;
  elements.combatOverlay.style.top = `${Math.max(8, Math.min(board.top, window.innerHeight - height - 8))}px`;
}

function showCombatOverlay(duel) {
  const attacker = { player: duel.attackerPlayer, name: duel.attackerName, image: duel.attackerImage, face: duel.attacker, score: duel.attackerScore ?? duel.attacker };
  const defender = { player: duel.defenderPlayer, name: duel.defenderName, image: duel.defenderImage, face: duel.defender, score: duel.defenderScore ?? duel.defender };
  for (const contender of [attacker, defender]) {
    const side = contender.player === 1 ? "one" : "two";
    document.querySelector(`#combat-${side}-name`).textContent = contender.name;
    document.querySelector(`#combat-${side}-image`).src = contender.image;
    const die = document.querySelector(`#combat-${side}-die`);
    die.textContent = contender.face;
    die.classList.remove("is-roll");
    void die.offsetWidth;
    die.classList.add("is-roll");
  }
  const playerOne = attacker.player === 1 ? attacker : defender;
  const playerTwo = attacker.player === 2 ? attacker : defender;
  document.querySelector("#combat-result").textContent = `${playerOne.score} vs ${playerTwo.score} · ${duel.outcome ?? duel.result}`;
  if (!elements.combatOverlay.open) elements.combatOverlay.showModal();
  positionCombatOverlay();
  clearTimeout(combatTimer);
  combatTimer = setTimeout(closeCombatOverlay, 6000);
}

document.querySelector("#close-combat").addEventListener("click", closeCombatOverlay);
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
  state.selectedId = null;
  state.inspectedId = null;
  state.reachable = new Map();
  elements.promptText.textContent = "Select one of your units from the bench or board.";
  elements.cancel.hidden = true;
  elements.selectionState.textContent = "NO SELECTION";
  render();
}

elements.cancel.addEventListener("click", clearInspection);
document.querySelector("#close-inspector").addEventListener("click", clearInspection);
elements.moveInspected.addEventListener("click", () => selectUnit(getInspected()));

document.querySelector("#new-game").addEventListener("click", () => {
  if (window.onlineSession?.inRoom) return showToast("Leave the room to start a new local game.");
  startMap(randomMapSeed());
});
document.querySelector("#map-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const seed = elements.mapSeed.value.trim().toLowerCase();
  if (!MAP_SEED_PATTERN.test(seed)) {
    showToast("Enter a map seed like v2-1234abcd or 1234abcd.");
    return;
  }
  if (window.onlineSession?.inRoom) return showToast("Leave the room to load another map.");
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
elements.openSquad.addEventListener("click", () => elements.squadPanel.showModal());
document.querySelector("#close-squad").addEventListener("click", () => elements.squadPanel.close());
elements.squadPanel.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    event.preventDefault();
    elements.squadPanel.close();
  }
});
const urlSeed = new URLSearchParams(location.search).get("map")?.toLowerCase();
startMap(urlSeed && MAP_SEED_PATTERN.test(urlSeed) ? urlSeed : randomMapSeed());

window.__debugBoard = () => {
  console.table(Array.from({ length: SIZE }, (_, y) =>
    Object.fromEntries(Array.from({ length: SIZE }, (_, x) => [String(x), state.board[y][x] ?? "-"]))
  ));
};
