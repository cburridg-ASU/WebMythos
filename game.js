const SIZE = MythosMap.SIZE;

let localTeams = null;
let localAI = false;
let localAITeam = null;
let aiTimer = null;
let hasStartedMatch = false;
let aiMemory = newAIMemory();
let matchResult = null;
let resultQueued = false;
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
  tokenDecks: [],
  currentPlayer: 1,
  selectedId: null,
  inspectedId: null,
  pendingAttackUnitId: null,
  deployedUnitId: null,
  hasMoved: false,
  winner: null,
  resultShown: false,
  recentDeployments: [],
  reachable: new Map(),
  round: 1,
  gameOver: false,
  lastMove: null,
  moveCount: 0,
  objectives: [],
  mana: [0, 0],
  movementBoosts: [0, 0],
  basicCards: [],
  basicCardCatalog: [],
  cardEvents: [],
  cardEventSequence: 0,
  reaction: null,
};
let squadPreviewId = null;
let selectedBasicCard = null;
let basicPointer = null;
let basicDrawn = null;
const moveLayer = Object.assign(document.createElement("div"), { className: "move-layer" });
let lastPositions = new Map();
let lastPositionsSeed = null;
let lastMoveCount = 0;
let pendingMovementAbility = null;
let pendingTargetedMana = null;
let pendingHeavySlam = null;
let localSpellHand = null;
let cardEventCursor = 0;
let cardPresentationTimer = null;
let cardPresentationQueue = [];
let cardEffectTargets = [];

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
  if (document.querySelector("#discard-choice").open) document.querySelector("#discard-choice").close();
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

const generateMap = MythosMap.generate;

function randomMapSeed() {
  return `v7-${Math.floor(Math.random() * 4294967296).toString(16).padStart(8, "0")}`;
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
  resetCardPresentation();
  pendingMovementAbility = null;
  pendingTargetedMana = null;
  pendingHeavySlam = null;
  cancelBasicDrag();
  selectedBasicCard = null;
  matchResult = null;
  resultQueued = false;
  document.querySelector("#view-match-result").hidden = true;
  if (document.querySelector("#victory-panel").open) document.querySelector("#victory-panel").close();
  if (elements.squadPanel.open) elements.squadPanel.close();
  if (document.querySelector("#win-conditions-panel").open) document.querySelector("#win-conditions-panel").close();
  if (elements.attackChoice.open) elements.attackChoice.close();
  cancelCombatOverlay();
  state.board = makeBoard();
  state.units = [];
  state.nextTokenId = 0;
  state.currentPlayer = 1;
  state.selectedId = null;
  state.inspectedId = null;
  state.pendingAttackUnitId = null;
  state.deployedUnitId = null;
  state.recentDeployments = [];
  state.reaction = null;
  state.cardEvents = [];
  state.cardEventSequence = 0;
  state.summonerUsed = [false, false];
  state.spellDiscount = [false, false];
  localSpellHand = null;
  state.reachable = new Map();
  state.round = 1;
  state.moveCount = 0;
  state.gameOver = false;
  state.winner = null;
  state.resultShown = false;
  state.hasMoved = false;
  state.lastMove = null;
  state.objectives = MythosObjectives.createObjectives(state.positions);
  state.mana = MythosObjectives.startMana();
  state.movementBoosts = [0, 0];
  state.basicCardCatalog = BasicCards.snapshot();
  if (UnifiedCards.canBuild() && !window.onlineSession?.inRoom) {
    const decks = localTeams || [localAI && localAITeam ? localAITeam : UnifiedCards.fill([]), UnifiedCards.fill([])];
    const created = UnifiedCards.createZones(decks);
    state.units = created.units;
    state.tokenDecks = created.tokenDecks;
    state.basicCards = created.zones;
    if (BasicCards.draw(state.basicCards[0])) basicDrawn = { player: 1, index: state.basicCards[0].hand.length - 1 };
  } else {
    state.tokenDecks = [];
    state.basicCards = [1, 2].map(() => ({ deck: [], hand: [], discard: [] }));
  }
  MythosObjectives.startTurn(state, 1);

  elements.log.replaceChildren();
  elements.round.textContent = "01";
  elements.promptText.textContent = "Deploy a Mythos from your hand or select one on the board.";
  elements.cancel.hidden = true;
  elements.selectionState.textContent = "NO SELECTION";
  clearDuelDisplay();
  addLog("The field is set. Player One opens the match.");
  render();
  updateTurnStatus();
}

function basicHandPlayer() {
  if (window.onlineSession?.inRoom) return window.onlineSession.player;
  return localAI ? 1 : state.reaction?.choice?.player || state.reaction?.priority || localSpellHand || state.currentPlayer;
}

function basicCardReason(card, player) {
  if (state.gameOver) return "The match has ended.";
  if (state.summonChoice) return "Finish the summon first.";
  if (!card.unit && card.type === "Spell") {
    if (!BasicCards.isImplemented(card)) return `${card.name}'s effect is not implemented yet.`;
    if (window.onlineSession?.inRoom && !window.onlineSession.canRespond(player)) return "Wait for the connection or the previous action.";
    if (state.reaction?.choice || (state.reaction && state.reaction.priority !== player)) return "Wait for priority.";
    if (state.mana[player - 1] < BasicCards.cardCost(state, player, card)) return `Not enough mana to play ${card.name}.`;
    if (card.id === "counter-spell" && !state.reaction?.stack.some((entry) => entry.player !== player)) return "There is no opposing card to counter.";
    if (card.id === "rune-summon" && !MythosObjectives.deploySpots(state, player).length) return "No deployment objective is available.";
    if (card.id === "quick-switch" && !state.basicCards[player - 1].hand.some(UnifiedCards.isUnit)) return "You need a Mythos in your hand.";
    if (card.target && card.target !== "spell" && !state.units.some((unit) => BasicCards.validTarget(card, player, unit))) return "No valid Mythos is on the battlefield.";
    return "";
  }
  if (!card.unit && card.type === "Summoner") {
    if (!BasicCards.isImplemented(card)) return `${card.name}'s effect is not implemented yet.`;
    if (state.summonerUsed?.[player - 1]) return "Only one Summoner card can be played each turn.";
    if (card.id === "frost-guard-evoker") {
      if (window.onlineSession?.inRoom && !window.onlineSession.canRespond(player)) return "Wait for the connection or the previous action.";
      const pending = state.reaction?.pendingAction;
      return pending?.action.moves && pending.player !== player && state.reaction.priority === player && !state.reaction.choice
        ? "" : `${card.name} can only be played when an enemy Mythos is about to move.`;
    }
  }
  if (state.reaction) return "Resolve the current response window first.";
  if (state.currentPlayer !== player || aiTurnActive()) return "Wait for your turn to play a card.";
  if (window.onlineSession?.inRoom && !window.onlineSession.canControl(player)) return "Wait for the connection or the previous action.";
  if (card.unit) {
    if (state.deployedUnitId || state.pendingAttackUnitId) return "You cannot deploy another Mythos this turn.";
    if (!MythosObjectives.deploySpots(state, player).length) return "No deployment objective is available.";
    return "";
  }
  if (!BasicCards.isImplemented(card)) return `${card.name}'s effect is not implemented yet.`;
  if (state.mana[player - 1] < BasicCards.cardCost(state, player, card)) return `Not enough mana to play ${card.name}.`;
  if (card.target === "discard" && !state.basicCards[player - 1].discard.some((ref, index) =>
    BasicCards.discardChoice(state, player, `discard:${index}:${ref}`))) return "No available cards in your discard pile.";
  if (card.id === "dark-leader-mardoon" && !MythosObjectives.deploySpots(state, player).length) return "No deployment objective is available.";
  if (card.id === "wind-ward-evoker" && !state.units.some((unit) => BasicCards.validTarget(card, player, unit) && BasicCards.moveSpots(state, unit).length)) return "No Mythos can be moved.";
  if (card.target && card.target !== "region" && card.target !== "discard" && !state.units.some((unit) => BasicCards.validTarget(card, player, unit))) {
    return card.target === "wounded" ? "No wounded Mythos on the battlefield." : `No ${card.target === "ally" ? "friendly" : "enemy"} Mythos on the battlefield.`;
  }
  return "";
}

function currentBasicCard() {
  if (!selectedBasicCard || selectedBasicCard.player !== basicHandPlayer()) return null;
  const zone = state.basicCards[selectedBasicCard.player - 1];
  if (!zone?.hand || zone.hand[selectedBasicCard.index] !== selectedBasicCard.id) return null;
  const unitId = UnifiedCards.unitId(selectedBasicCard.id);
  if (unitId) {
    const unit = state.units.find((item) => item.id === unitId && item.player === selectedBasicCard.player);
    return unit ? { name: unit.name, cost: 0, unit } : null;
  }
  return BasicCards.get(selectedBasicCard.id, state) || null;
}

function renderHandCard(target, card) {
  if (card.unit) MythosCard.renderUnit(target, card.unit);
  else {
    MythosCard.clear(target);
    BasicCard.render(target, card);
  }
}

function setBasicStatus(message) {
  document.querySelector("#basic-hand-status").textContent = message;
}

function updateBasicSelection() {
  const card = currentBasicCard();
  if (!card) selectedBasicCard = null;
  document.querySelectorAll(".basic-hand-card").forEach((button, index) => {
    const selected = Boolean(card && selectedBasicCard.index === index);
    button.classList.toggle("is-selected", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
  const reason = card ? basicCardReason(card, selectedBasicCard.player) : "";
  const play = document.querySelector("#play-basic-card");
  play.hidden = !card || Boolean(card.unit || (card.target && card.target !== "discard"));
  play.disabled = Boolean(reason);
  document.querySelector("#cancel-basic-card").hidden = !card;
  if (card) {
    setBasicStatus(reason || (card.unit ? `${card.name}: drag or select a highlighted deployment objective.` : card.target === "discard"
      ? `${card.name}: choose a card from your discard pile.`
      : card.target === "spell"
      ? `${card.name}: choose an opposing spell in the response window.`
      : card.target === "region"
      ? `${card.name}: drag or select a hex in the biome region.`
      : card.target
      ? `${card.name}: drag or select a highlighted ${card.target === "wounded" ? "wounded" : card.target === "ally" ? "friendly" : card.target === "enemy" ? "enemy" : "valid"} Mythos.`
      : `${card.name}: drag to the battlefield or choose Play selected card.`));
  }
  elements.board.classList.toggle("is-card-drop", Boolean(card && !card.target && !card.unit && !reason));
  renderSpellWindow();
  renderBoard();
  renderBoardPrompts();
}

function selectBasicCard(index) {
  const player = basicHandPlayer();
  const id = state.basicCards[player - 1]?.hand?.[index];
  if (!id) return;
  cancelMovementSelection();
  selectedBasicCard = selectedBasicCard?.player === player && selectedBasicCard.index === index ? null : { player, index, id };
  if (!selectedBasicCard) setBasicStatus("Card selection canceled.");
  updateBasicSelection();
}

function playSelectedBasicCard(target, x, y, discardTarget) {
  const card = currentBasicCard();
  if (!card) {
    setBasicStatus("That card is no longer in your hand.");
    selectedBasicCard = null;
    updateBasicSelection();
    return;
  }
  const { player, index } = selectedBasicCard;
  const reason = basicCardReason(card, player);
  if (reason) {
    setBasicStatus(reason);
    return;
  }
  if (card.unit) {
    if (!Number.isInteger(x) || !Number.isInteger(y) || !MythosObjectives.canDeployAt(state, player, x, y, card.unit)) {
      setBasicStatus("Choose a highlighted open deployment objective.");
      return;
    }
    if (card.target === "discard" && !discardTarget) {
      showDiscardChoices(player);
      return;
    }
    selectedBasicCard = null;
    if (window.onlineSession?.inRoom) {
      window.onlineSession.performAction(card.unit.id, x, y);
      setBasicStatus(`Deploying ${card.name}...`);
      renderBasicHand();
      renderBoard();
    } else {
      deployUnit(card.unit, x, y);
    }
    return;
  }
  if (card.target === "region" && !BasicCards.validRegionTarget(state, x, y)) {
    setBasicStatus(`Choose a highlighted biome hex for ${card.name}.`);
    return;
  }
  if (card.target && card.target !== "region" && card.target !== "discard" && card.target !== "spell" && !BasicCards.validTarget(card, player, target)) {
    setBasicStatus(`Choose a ${card.target === "wounded" ? "wounded" : card.target === "ally" ? "friendly" : card.target === "enemy" ? "enemy" : "valid"} Mythos on the battlefield for ${card.name}.`);
    return;
  }
  if (card.target === "spell" && !discardTarget) {
    setBasicStatus("Choose an opposing card in the response window.");
    return;
  }
  if (!card.target || card.target === "region" || card.target === "discard" || card.target === "spell") target = null;
  const targetId = card.target === "region" ? `hex:${x},${y}` : card.target === "discard" || card.target === "spell" ? discardTarget : card.target ? target.id : null;
  if (window.onlineSession?.inRoom) {
    window.onlineSession.playBasicCard(index, targetId);
    selectedBasicCard = null;
    if (card.target === "region") {
      MythosObjectives.updateControl(state);
      if (getSelected() && !getSelected().alive) state.selectedId = null;
      if (getInspected() && !getInspected().alive) state.inspectedId = null;
    }
    setBasicStatus(`Playing ${card.name}...`);
    renderBasicHand();
    renderBoard();
    return;
  }
  if (!BasicCards.play(state, player, index, targetId)) {
    setBasicStatus("That card cannot be played now.");
    return;
  }
  selectedBasicCard = null;
  addLog(card.type === "Spell" || card.type === "Summoner" ? state.message : `Player ${player} plays ${card.name}${target ? ` on ${target.name}` : ""}.`);
  if (card.id === "frost-guard-evoker") refreshActiveSelection();
  setBasicStatus(`${card.name} played.`);
  if (state.mana[player - 1] >= MythosObjectives.WIN_MANA) {
    finishGame(player, `They reached ${MythosObjectives.WIN_MANA} mana.`);
    return;
  }
  render();
  scheduleReactionAI();
  if (!state.reaction && aiTurnActive()) scheduleAI();
}

function showDiscardChoices(player) {
  const list = document.querySelector("#discard-choices");
  list.replaceChildren();
  state.basicCards[player - 1].discard.forEach((ref, index) => {
    const target = `discard:${index}:${ref}`;
    const choice = BasicCards.discardChoice(state, player, target);
    if (!choice) return;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "squad-button";
    button.textContent = choice.unit?.name || BasicCards.get(ref, state).name;
    button.addEventListener("click", () => {
      document.querySelector("#discard-choice").close();
      playSelectedBasicCard(null, null, null, target);
    });
    list.append(button);
  });
  document.querySelector("#discard-choice").showModal();
}

document.querySelector("#cancel-discard-choice").addEventListener("click", () => document.querySelector("#discard-choice").close());

function cancelBasicDrag() {
  if (!basicPointer) return;
  if (basicPointer.frame) cancelAnimationFrame(basicPointer.frame);
  basicPointer.ghost?.remove();
  basicPointer.button.classList.remove("is-dragging");
  basicPointer = null;
}

function scrollBasicDrag() {
  if (!basicPointer?.dragging) return;
  const y = basicPointer.y;
  if (y < 70) window.scrollBy(0, -Math.ceil((70 - y) / 5));
  else if (y > window.innerHeight - 70) window.scrollBy(0, Math.ceil((y - window.innerHeight + 70) / 5));
  basicPointer.frame = requestAnimationFrame(scrollBasicDrag);
}

function showBasicPreview(button, card) {
  if (basicPointer) return;
  const preview = document.querySelector("#basic-hand-preview");
  renderHandCard(preview, card);
  preview.hidden = false;
  positionBasicPreview(button, preview);
}

function positionBasicPreview(button, preview) {
  const rect = button.getBoundingClientRect();
  const size = preview.getBoundingClientRect();
  preview.style.left = `${Math.max(8, Math.min(window.innerWidth - size.width - 8, rect.left + rect.width / 2 - size.width / 2))}px`;
  const above = rect.top - size.height - 8;
  preview.style.top = `${above >= 8 ? above : Math.max(8, Math.min(window.innerHeight - size.height - 8, rect.bottom + 8))}px`;
}

function hideBasicPreview() {
  document.querySelector("#basic-hand-preview").hidden = true;
}

function bindBasicCard(button, index) {
  let dragged = false;
  const ref = state.basicCards[basicHandPlayer() - 1].hand[index];
  const unit = state.units.find((item) => item.id === UnifiedCards.unitId(ref));
  const card = unit ? { name: unit.name, cost: 0, unit } : BasicCards.get(ref, state);
  button.addEventListener("pointerenter", (event) => { if (event.pointerType === "mouse") showBasicPreview(button, card); });
  button.addEventListener("pointerleave", () => { if (document.activeElement !== button) hideBasicPreview(); });
  button.addEventListener("focus", () => showBasicPreview(button, card));
  button.addEventListener("blur", hideBasicPreview);
  button.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || basicPointer) return;
    hideBasicPreview();
    dragged = false;
    basicPointer = { button, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, x: event.clientX, y: event.clientY, dragging: false };
    button.setPointerCapture(event.pointerId);
  });
  button.addEventListener("pointermove", (event) => {
    if (!basicPointer || basicPointer.pointerId !== event.pointerId) return;
    basicPointer.x = event.clientX;
    basicPointer.y = event.clientY;
    if (!basicPointer.dragging && Math.hypot(event.clientX - basicPointer.startX, event.clientY - basicPointer.startY) >= 8) {
      const player = basicHandPlayer();
      const id = state.basicCards[player - 1]?.hand?.[index];
      if (!id) return cancelBasicDrag();
      cancelMovementSelection();
      selectedBasicCard = { player, index, id };
      updateBasicSelection();
      basicPointer.dragging = true;
      dragged = true;
      const ghost = button.cloneNode(true);
      ghost.className = "basic-drag-ghost";
      ghost.setAttribute("aria-hidden", "true");
      ghost.tabIndex = -1;
      document.body.append(ghost);
      basicPointer.ghost = ghost;
      button.classList.add("is-dragging");
      scrollBasicDrag();
    }
    if (basicPointer?.dragging) {
      event.preventDefault();
      basicPointer.ghost.style.left = `${event.clientX}px`;
      basicPointer.ghost.style.top = `${event.clientY}px`;
    }
  });
  button.addEventListener("pointerup", (event) => {
    if (!basicPointer || basicPointer.pointerId !== event.pointerId) return;
    if (basicPointer.dragging) {
      const drop = document.elementFromPoint(event.clientX, event.clientY);
      const cell = drop?.closest(".cell");
      const onBoard = drop && elements.board.contains(drop);
      cancelBasicDrag();
      if (!onBoard) {
        setBasicStatus("Drop the card on the battlefield, or select a highlighted target.");
        return;
      }
      const x = cell ? Number(cell.dataset.x) : null;
      const y = cell ? Number(cell.dataset.y) : null;
      playSelectedBasicCard(cell ? getOccupant(x, y) : null, x, y);
    } else cancelBasicDrag();
  });
  button.addEventListener("pointercancel", cancelBasicDrag);
  button.addEventListener("lostpointercapture", cancelBasicDrag);
  button.addEventListener("click", () => {
    if (dragged) { dragged = false; return; }
    selectBasicCard(index);
  });
}

function renderBasicHand() {
  hideBasicPreview();
  const player = basicHandPlayer();
  const zone = state.basicCards[player - 1];
  const hand = document.querySelector("#basic-hand-cards");
  MythosCard.clear(hand);
  if (!zone || !zone.hand) {
    selectedBasicCard = null;
    hand.replaceChildren();
    document.querySelector("#basic-hand-summary").textContent = "Waiting for your hand.";
    document.querySelector("#basic-deck-count").textContent = "—";
    document.querySelector("#play-basic-card").hidden = true;
    document.querySelector("#cancel-basic-card").hidden = true;
    elements.board.classList.remove("is-card-drop");
    return;
  }
  if (!currentBasicCard()) selectedBasicCard = null;
  const deckCount = zone.deck ? zone.deck.length : zone.deckCount;
  document.querySelector("#basic-hand-summary").textContent = `PLAYER ${player} · ${zone.hand.length} IN HAND · ${zone.discard.length} DISCARDED`;
  document.querySelector("#basic-deck-count").textContent = deckCount;
  document.querySelector("#basic-deck").setAttribute("aria-label", `Deck, ${deckCount} cards remaining`);
  document.querySelector("#basic-deck-back").src = artUrl("backgrounds", "CardBack.png");
  hand.replaceChildren(...zone.hand.map((id, index) => {
    const unit = state.units.find((item) => item.id === UnifiedCards.unitId(id));
    const card = unit ? { name: unit.name, cost: 0, unit } : BasicCards.get(id, state);
    if (!card) throw new Error(`Unknown card in hand: ${id}`);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "basic-hand-card";
    button.classList.toggle("is-unavailable", Boolean(basicCardReason(card, player)));
    button.setAttribute("aria-label", `${card.name}, ${card.unit ? "Mythos" : card.type}, ${card.cost} mana`);
    button.setAttribute("aria-pressed", String(Boolean(selectedBasicCard && selectedBasicCard.index === index)));
    button.classList.toggle("is-selected", Boolean(selectedBasicCard && selectedBasicCard.index === index));
    renderHandCard(button, card);
    bindBasicCard(button, index);
    return button;
  }));
  requestAnimationFrame(updateBasicHandScroll);
  const card = currentBasicCard();
  const reason = card ? basicCardReason(card, player) : "";
  const play = document.querySelector("#play-basic-card");
  play.hidden = !card || Boolean(card.target || card.unit);
  play.disabled = Boolean(reason);
  document.querySelector("#cancel-basic-card").hidden = !card;
  document.querySelector("#switch-spell-hand").hidden = Boolean(window.onlineSession?.inRoom || localAI || state.reaction || state.gameOver);
  elements.board.classList.toggle("is-card-drop", Boolean(card && !card.target && !card.unit && !reason));
  if (basicDrawn?.player === player && hand.children[basicDrawn.index]) {
    const drawn = hand.children[basicDrawn.index];
    basicDrawn = null;
    requestAnimationFrame(() => {
      if (!drawn.isConnected) return;
      const deckRect = document.querySelector("#basic-deck").getBoundingClientRect();
      const cardRect = drawn.getBoundingClientRect();
      drawn.style.setProperty("--draw-x", `${deckRect.left + deckRect.width / 2 - cardRect.left - cardRect.width / 2}px`);
      drawn.style.setProperty("--draw-y", `${deckRect.top + deckRect.height / 2 - cardRect.top - cardRect.height / 2}px`);
      drawn.addEventListener("animationend", updateBasicHandScroll, { once: true });
      drawn.classList.add("is-drawn");
    });
  }
}

function updateBasicHandScroll() {
  const viewport = document.querySelector(".basic-hand-viewport");
  const overflow = viewport.scrollWidth > viewport.clientWidth + 1;
  const previous = document.querySelector("#basic-hand-previous");
  const next = document.querySelector("#basic-hand-next");
  previous.hidden = !overflow;
  next.hidden = !overflow;
  previous.disabled = viewport.scrollLeft <= 1;
  next.disabled = viewport.scrollLeft + viewport.clientWidth >= viewport.scrollWidth - 1;
}

document.querySelector(".basic-hand-viewport").addEventListener("scroll", updateBasicHandScroll);
window.addEventListener("resize", () => { hideBasicPreview(); updateBasicHandScroll(); });
window.addEventListener("scroll", hideBasicPreview);
document.querySelector("#basic-hand-previous").addEventListener("click", () => document.querySelector(".basic-hand-viewport").scrollBy({ left: -180, behavior: reducedMotion.matches ? "auto" : "smooth" }));
document.querySelector("#basic-hand-next").addEventListener("click", () => document.querySelector(".basic-hand-viewport").scrollBy({ left: 180, behavior: reducedMotion.matches ? "auto" : "smooth" }));
document.querySelector("#play-basic-card").addEventListener("click", () => playSelectedBasicCard(null));
document.querySelector("#cancel-basic-card").addEventListener("click", () => {
  selectedBasicCard = null;
  setBasicStatus("Card selection canceled.");
  updateBasicSelection();
});
document.querySelector("#switch-spell-hand").addEventListener("click", () => {
  localSpellHand = 3 - basicHandPlayer();
  selectedBasicCard = null;
  render();
});

function renderSpellWindow() {
  const panel = document.querySelector("#spell-window");
  const reaction = state.reaction;
  panel.hidden = !reaction;
  if (!reaction || reaction.choice) {
    panel.classList.remove("is-collapsed");
    const toggle = document.querySelector("#spell-window-toggle");
    toggle.textContent = "Minimize";
    toggle.setAttribute("aria-expanded", "true");
  }
  if (!reaction) return;
  const player = reaction.choice?.player || reaction.priority;
  const viewer = window.onlineSession?.inRoom ? window.onlineSession.player : localAI ? 1 : player;
  const canAct = viewer === player && (!window.onlineSession?.inRoom || window.onlineSession.canRespond(viewer));
  document.querySelector("#spell-window-title").textContent = reaction.choice ? "Choose card effect" : "Response opportunity";
  document.querySelector("#spell-window-status").textContent = reaction.choice
    ? `Player ${player} ${canAct ? "must make a choice" : "is choosing"}.`
    : `Player ${player} ${canAct ? "may respond or pass" : "has priority"}.`;
  const stack = document.querySelector("#spell-window-stack");
  stack.replaceChildren();
  if (reaction.pendingAction) {
    const action = reaction.pendingAction.action;
    const actor = state.units.find((unit) => unit.id === action.unitId);
    const label = action.name || action.manaAbility || action.actionAbility || action.ability || (action.kind === "move" || action.declaredMove ? "move" : "attack");
    const item = document.createElement("span");
    item.textContent = `${actor?.name || "Mythos"}: ${label} pending`;
    stack.append(item);
  }
  for (const entry of [...reaction.stack].reverse()) {
    const name = BasicCards.get(entry.cardId, state)?.name || entry.cardId;
    const counter = currentBasicCard()?.id === "counter-spell" && canAct && entry.player !== viewer;
    const item = document.createElement(counter ? "button" : "span");
    item.textContent = counter ? `Counter ${name} (Player ${entry.player})` : `${name} · Player ${entry.player}`;
    if (counter) {
      item.type = "button";
      item.className = "squad-button";
      item.addEventListener("click", () => playSelectedBasicCard(null, null, null, entry.id));
    }
    stack.append(item);
    if (canAct && !reaction.choice && entry.player !== viewer) {
      for (const unit of BasicCards.clawUnits(state, player)) {
        const claw = document.createElement("button");
        claw.type = "button";
        claw.className = "squad-button";
        claw.textContent = `Slab Claw (${unit.name}, 1 mana): counter ${name}`;
        claw.addEventListener("click", () => useSlabClaw(unit.id, entry.id));
        stack.append(claw);
      }
    }
  }
  const choices = document.querySelector("#spell-window-choices");
  choices.replaceChildren();
  const choice = reaction.choice;
  function addChoice(label, value) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "squad-button";
    button.textContent = label;
    button.addEventListener("click", () => chooseSpellOption(value));
    choices.append(button);
  }
  if (choice && canAct) {
    const zone = state.basicCards[player - 1];
    if (choice.kind === "inventory") {
      document.querySelector("#spell-window-status").textContent = "Choose a card to put on the bottom of your deck.";
      zone.hand.forEach((ref, index) => {
        const unit = state.units.find((item) => item.id === UnifiedCards.unitId(ref));
        addChoice(unit?.name || BasicCards.get(ref, state)?.name || ref, index);
      });
    } else if (choice.kind === "ability") {
      document.querySelector("#spell-window-status").textContent = choice.stage === "space" ? `${choice.label}: select a highlighted space on the board.` : choice.label;
      if (choice.stage !== "space") for (const option of choice.options) addChoice(option.label, option.value);
    } else if (choice.kind === "quick-switch") {
      document.querySelector("#spell-window-status").textContent = "Choose a Mythos from your hand to switch in.";
      for (const ref of zone.hand.filter(UnifiedCards.isUnit)) {
        const unit = state.units.find((item) => item.id === UnifiedCards.unitId(ref));
        if (unit) addChoice(unit.name, unit.id);
      }
    } else if ((choice.kind === "rune-summon" || choice.kind === "mardoon") && choice.stage === "unit") {
      document.querySelector("#spell-window-status").textContent = "Choose a Mythos from your deck.";
      const units = state.units.filter((unit) => unit.player === player && unit.alive && !unit.location
        && (!choice.options || choice.options.includes(unit.id))
        && !zone.hand.includes(UnifiedCards.unitRef(unit.id)) && (!zone.deck || zone.deck.includes(UnifiedCards.unitRef(unit.id))));
      for (const unit of units) addChoice(unit.name, unit.id);
    } else if ((choice.kind === "rune-summon" || choice.kind === "mardoon") && choice.stage === "space") {
      document.querySelector("#spell-window-status").textContent = "Select a highlighted deployment objective on the board.";
    } else if (choice.kind === "alchemist" && choice.stage === "card") {
      document.querySelector("#spell-window-status").textContent = "Choose a basic card from your deck to put in your hand.";
      for (const ref of choice.options) addChoice(BasicCards.get(ref, state)?.name || ref, ref);
    } else if (choice.kind === "alchemist") {
      const card = BasicCards.get(choice.ref, state);
      document.querySelector("#spell-window-status").textContent = `${card.name} is an Alchemist card. Play it now for free?`;
      if (card.target) {
        for (const unit of state.units.filter((item) => BasicCards.validTarget(card, player, item))) addChoice(`Play on ${unit.name} (Player ${unit.player})`, unit.id);
      } else addChoice(`Play ${card.name}`, "play");
      addChoice("Keep in hand", "keep");
    } else if (choice.kind === "wind-ward") {
      document.querySelector("#spell-window-status").textContent = "Select a highlighted space on the board.";
    }
  }
  if (!choice && canAct) {
    const index = state.basicCards[player - 1].hand.findIndex((ref) => ref === "frost-guard-evoker");
    const card = index >= 0 ? BasicCards.get("frost-guard-evoker", state) : null;
    if (card && !basicCardReason(card, player)) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "squad-button";
      button.textContent = `Counter movement with ${card.name}`;
      button.addEventListener("click", () => {
        selectedBasicCard = { player, index, id: "frost-guard-evoker" };
        playSelectedBasicCard(null);
      });
      choices.append(button);
    }
  }
  const pass = document.querySelector("#spell-pass");
  pass.hidden = Boolean(choice || !canAct);
  document.querySelector("#spell-window-help").textContent = choice ? "Complete this choice to continue."
    : canAct ? "Respond with a card from your hand, or pass priority to continue." : "Waiting for the other player.";
}

// A mover defeated by Nemato Shock ends its turn.
function endTurnIfShocked(moverId) {
  if (!moverId || state.reaction || state.gameOver || state.pendingAttackUnitId !== moverId
    || state.units.find((unit) => unit.id === moverId)?.location) return false;
  endTurn();
  return true;
}

function refreshActiveSelection() {
  const active = state.units.find((unit) => unit.id === state.pendingAttackUnitId && unit.alive && unit.location);
  state.selectedId = active?.id || null;
  state.reachable = active ? collectAttackTargets(active) : new Map();
}

// Refreshes highlights and checks for a win after a card choice changed the board.
function settleCardChoice(player) {
  refreshActiveSelection();
  if (state.gameOver) finishGame(state.winner, state.message.replace(/^Player \d wins\. /, ""));
  else if (state.mana[player - 1] >= MythosObjectives.WIN_MANA) finishGame(player, `They reached ${MythosObjectives.WIN_MANA} mana.`);
  else {
    render();
    return true;
  }
  return false;
}

function useSlabClaw(unitId, entryId) {
  if (window.onlineSession?.inRoom) {
    window.onlineSession.claw(unitId, entryId);
    return;
  }
  if (!BasicCards.counterWithClaw(state, state.reaction?.priority, unitId, entryId)) return showToast("Slab Claw cannot counter that.");
  addLog(state.message);
  selectedBasicCard = null;
  render();
  scheduleReactionAI();
  if (!state.reaction && aiTurnActive()) scheduleAI();
}

function chooseSpellOption(choice) {
  if (window.onlineSession?.inRoom) {
    window.onlineSession.chooseSpell(choice);
    return;
  }
  const player = basicHandPlayer();
  const moverId = state.reaction?.choice?.moverId;
  if (!BasicCards.chooseSpell(state, player, choice)) return showToast("That choice is no longer available.");
  addLog(state.message);
  selectedBasicCard = null;
  if (endTurnIfShocked(moverId) || !settleCardChoice(player)) return;
  scheduleReactionAI();
  if (!state.reaction && aiTurnActive()) scheduleAI();
}

function passSpellPriority() {
  if (window.onlineSession?.inRoom) {
    window.onlineSession.passSpell();
    return;
  }
  const result = BasicCards.passReaction(state, state.reaction?.priority);
  if (!result) return;
  selectedBasicCard = null;
  if (result.resolved) addLog(state.message);
  if (result.action) resolveLocalReactionAction(result.action);
  else {
    // A resolved card can change the board or win on mana.
    if (result.resolved) {
      if (!settleCardChoice([1, 2].find((player) => state.mana[player - 1] >= MythosObjectives.WIN_MANA) || state.currentPlayer)) return;
    } else render();
    scheduleReactionAI();
    if (!state.reaction && aiTurnActive()) scheduleAI();
  }
}

document.querySelector("#spell-pass").addEventListener("click", passSpellPriority);
document.querySelector("#spell-window-toggle").addEventListener("click", (event) => {
  const collapsed = document.querySelector("#spell-window").classList.toggle("is-collapsed");
  event.currentTarget.textContent = collapsed ? "Expand" : "Minimize";
  event.currentTarget.setAttribute("aria-expanded", String(!collapsed));
});

function scheduleReactionAI() {
  if (!localAI || window.onlineSession?.inRoom || !state.reaction
    || (state.reaction.choice ? state.reaction.choice.player !== 2 : state.reaction.priority !== 2)) return;
  clearTimeout(aiTimer);
  aiTimer = setTimeout(() => {
    if (!state.reaction || state.gameOver) return;
    if (state.reaction.choice) {
      const choice = MythosAI.spellChoice(state, 2, aiMemory.style);
      const moverId = state.reaction.choice.moverId;
      if (choice === null || !BasicCards.chooseSpell(state, 2, choice)) {
        console.error("AI could not make its spell choice.", state.reaction.choice);
        BasicCards.abandonChoice(state);
        render();
        scheduleReactionAI();
        if (!state.reaction && aiTurnActive()) scheduleAI();
        return;
      }
      addLog(state.message);
      if (endTurnIfShocked(moverId) || !settleCardChoice(2)) return;
      scheduleReactionAI();
      if (!state.reaction && aiTurnActive()) scheduleAI();
      return;
    }
    const action = MythosAI.cardAction(state, 2, aiMemory.usedCards, aiMemory.style);
    if (action && BasicCards.play(state, 2, action.index, action.targetId)) {
      addLog(state.message);
      if (!state.reaction) refreshActiveSelection();
      render();
      scheduleReactionAI();
      return;
    }
    const claw = BasicCards.clawUnits(state, 2)[0];
    const enemyEntry = [...state.reaction.stack].reverse().find((entry) => entry.player !== 2);
    if (claw && enemyEntry) useSlabClaw(claw.id, enemyEntry.id);
    else passSpellPriority();
  }, 400);
}

function beginLocalReactionAction(action) {
  if (!BasicCards.beginReaction(state, state.currentPlayer, action)) {
    if (aiTurnActive()) endTurn();
    return;
  }
  selectedBasicCard = null;
  pendingMovementAbility = null;
  pendingTargetedMana = null;
  pendingHeavySlam = null;
  const unit = state.units.find((item) => item.id === action.unitId);
  if (action.kind === "movement") action.moves = true;
  state.reachable = new Map();
  addLog(`${unit.name} prepares ${action.name || (action.kind === "move" ? "to move" : "an attack")}.`);
  render();
  scheduleReactionAI();
}

function resolveLocalReactionAction(pending) {
  const action = pending.action;
  const unit = state.units.find((item) => item.id === action.unitId && item.player === pending.player && item.alive && item.location);
  const ability = unit?.abilities.find((item) => item.name === action.name);
  const target = state.units.find((item) => item.id === action.targetId && item.alive && item.location);
  let resolved = false;
  if (unit && action.kind === "mana" && ability && canUseManaAbility(unit, ability, true)) {
    if (MythosAbilities.targetedManaInfo(ability)) {
      const result = BasicCards.useTargetedMana(state, unit, ability, target, Math.random, Number.isInteger(action.x) ? { x: action.x, y: action.y, choiceId: action.choiceId } : null);
      if (result) {
        addLog(MythosAbilities.targetedManaMessage(unit, target, result));
        resolved = true;
      }
    } else if (BasicCards.useSelfMana(state, unit, ability)) {
      MythosObjectives.updateControl(state);
      addLog(MythosAbilities.manaMessage(unit, ability));
      resolved = true;
    }
  } else if (unit && action.kind === "action" && ability && canUseActionAbility(unit, ability, true)) {
    for (const victim of MythosAbilities.actionTargets(state, unit)) {
      if (BasicCards.damageUnit(state, victim, 1)) MythosCombat.afterDefeat(unit, victim);
    }
    MythosObjectives.updateControl(state);
    addLog(`${unit.name} uses ${ability.name}, dealing 1 true damage to adjacent Mythos.`);
    endTurn();
    return;
  } else if (unit && action.kind === "heavy" && ability && canUseActionAbility(unit, ability, true)) {
    const result = BasicCards.useHeavySlam(state, unit, ability, target, action.x, action.y);
    if (result) {
      addLog(`${unit.name} uses Heavy Slam on ${target.name}${result.blocked ? "; the damage is blocked" : ""}.`);
      MythosObjectives.updateControl(state);
      endTurn();
      return;
    }
  } else if (unit && action.kind === "movement" && ability && canUseMovementAbility(unit, true)
    && MythosAbilities.validMovement(state, unit, ability, action.x, action.y)) {
    addLog(`${unit.name} uses ${ability.name}.`);
    moveUnit(unit, action.x, action.y, ability);
    if (aiTurnActive() && state.pendingAttackUnitId) scheduleAI();
    return;
  } else if (unit && action.kind === "move" && !getOccupant(action.x, action.y)) {
    moveUnit(unit, action.x, action.y, null, true);
    if (aiTurnActive() && state.pendingAttackUnitId) scheduleAI();
    return;
  } else if (unit && action.kind === "objective" && MythosObjectives.attackableObjectives(state, unit)
    .some((objective) => objective.x === action.x && objective.y === action.y)) {
    resolveObjectiveAttack(unit, action, true);
    return;
  } else if (unit && target && action.kind === "duel") {
    const options = state.pendingAttackUnitId === unit.id || unit.stuck ? collectAttackTargets(unit) : collectReachable(unit);
    const option = options.get(keyFor(target.x, target.y));
    if (option?.occupant?.id === target.id && (action.ranged ? option.ranged : option.approach)) {
      const approach = action.ranged ? { x: unit.x, y: unit.y } : option.approach;
      resolveDuel(unit, target, approach, action.ranged ? MythosCombat.hexDistance(unit, target) : 1, true);
      return;
    }
  }
  if (!resolved) addLog("The pending action can no longer resolve.");
  if (aiTurnActive() && !resolved && (aiMemory.failures += 1) >= 2) {
    endTurn();
    return;
  }
  if (state.pendingAttackUnitId) {
    const active = state.units.find((item) => item.id === state.pendingAttackUnitId && item.alive && item.location);
    state.selectedId = active?.id || null;
    state.reachable = active ? collectAttackTargets(active) : new Map();
  }
  render();
  // The resolved ability may have opened a choice for the AI to answer.
  scheduleReactionAI();
  if (aiTurnActive()) scheduleAI();
}
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || !selectedBasicCard || basicPointer) return;
  selectedBasicCard = null;
  setBasicStatus("Card selection canceled.");
  updateBasicSelection();
});

function collectReachable(unit) {
  const reachable = new Map();

  if (!unit.location) {
    for (const spot of MythosObjectives.deploySpots(state, unit.player, unit)) {
      reachable.set(keyFor(spot.x, spot.y), { x: spot.x, y: spot.y, occupant: null });
    }
    return reachable;
  }

  if (unit.stuck || state.recentDeployments.includes(unit.id)) return collectAttackTargets(unit);
  for (const [key, option] of MythosAbilities.movementOptions(state, unit, BasicCards.movementAllowance(state, unit))) reachable.set(key, option);
  if (MythosCombat.monstrosityLocked(unit)) {
    for (const [key, option] of reachable) if (option.occupant && option.path.length) reachable.delete(key);
    for (const [key, option] of collectAttackTargets(unit)) reachable.set(key, option);
  }

  if (MythosCombat.hasRangedAttack(unit, state)) {
    for (const opponent of state.units) {
      if (!opponent.alive || !opponent.location || opponent.player === unit.player || MythosCombat.hexDistance(unit, opponent) !== 2) continue;
      const key = keyFor(opponent.x, opponent.y);
      const target = reachable.get(key);
      reachable.set(key, { x: opponent.x, y: opponent.y, occupant: opponent, approach: target?.approach ?? null, path: target?.path, ranged: true });
    }
  }

  // A Mythos may strike an objective in range instead of moving onto it.
  for (const objective of MythosObjectives.attackableObjectives(state, unit)) {
    const key = keyFor(objective.x, objective.y);
    const existing = reachable.get(key);
    reachable.set(key, existing ? { ...existing, objectiveAttack: true }
      : { x: objective.x, y: objective.y, occupant: null, objective: true, approach: null, ranged: MythosCombat.hexDistance(unit, objective) === 2 });
  }

  return reachable;
}

function collectAttackTargets(unit) {
  const targets = new Map();
  if (!MythosCombat.attackDice(unit, state).some((die) => ["melee", "ranged", "magic"].includes(die))) return targets;
  for (const opponent of state.units) {
    if (!opponent.alive || !opponent.location || opponent.player === unit.player) continue;
    const distance = MythosCombat.hexDistance(unit, opponent);
    if (distance === 1 || (distance === 2 && MythosCombat.hasRangedAttack(unit, state))) {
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

// After a Mythos has moved, the others can still be selected to spend mana abilities, but they cannot move or attack.
function canSelectTurnUnit(unit) {
  return !isOwnAttackPhase() || unit.id === state.pendingAttackUnitId
    || Boolean(unit.player === state.currentPlayer && unit.location);
}

function lockedFromMoving(unit) {
  return isOwnAttackPhase() && !isDeploymentChoice() && unit.id !== state.pendingAttackUnitId;
}

function otherUnitCanAct(unit) {
  return state.units.some((other) =>
    other.id !== unit.id && other.player === unit.player && other.alive && other.location &&
      (canUseAnyAction(other) || collectReachable(other).size || (other.abilities || []).some((ability) =>
        !state.recentDeployments.includes(other.id) && MythosAbilities.isMovement(ability) && MythosAbilities.movementTargets(state, other, ability).length)));
}

function attackPrompt() {
  const pending = state.units.find((unit) => unit.id === state.pendingAttackUnitId);
  if (pending && canUseAnyAction(pending)) return "Choose an action ability, attack if able, or end your turn.";
  if (!isDeploymentChoice()) return pending && collectAttackTargets(pending).size
    ? "Choose a highlighted opponent to attack, spend mana or cards, or end your turn."
    : "Spend mana or cards, or end your turn.";
  const deployed = state.units.find((unit) => unit.id === state.deployedUnitId);
  if (!deployed || !collectAttackTargets(deployed).size) return otherUnitCanAct(deployed) ? "Select another Mythos on the field to move or attack, or end your turn." : "Spend mana or cards, or end your turn.";
  return otherUnitCanAct(deployed)
    ? "Attack with the deployed Mythos, select another on the field to move, or end your turn."
    : "Attack with the deployed Mythos, or end your turn.";
}

function inspectUnit(unit) {
  pendingMovementAbility = null;
  pendingTargetedMana = null;
  pendingHeavySlam = null;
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
  if (state.reaction) return;
  const ownTurn = unit?.alive && !state.gameOver && !aiTurnActive() && unit.player === state.currentPlayer
    && (!window.onlineSession?.inRoom || window.onlineSession.canControl(unit.player));
  if (ownTurn && canSelectTurnUnit(unit)) selectUnit(unit);
  else inspectUnit(unit);
}

function selectUnit(unit) {
  pendingMovementAbility = null;
  pendingTargetedMana = null;
  pendingHeavySlam = null;
  if (!unit || !unit.alive || state.gameOver || state.reaction) return;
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
  state.reachable = attackOnly ? collectAttackTargets(unit) : lockedFromMoving(unit) ? new Map() : collectReachable(unit);
  elements.promptText.textContent = attackOnly ? attackPrompt() : lockedFromMoving(unit) ? `${unit.name} can spend mana, but another Mythos has already moved this turn.` : unit.stuck
    ? `${unit.name} is stuck and can attack without moving.`
    : unit.location
    ? `${unit.name} can move to a connected space or strike a rival.`
    : `${unit.name} is in the bench. Choose a highlighted open deployment objective.`;
  elements.cancel.hidden = isOwnAttackPhase();
  elements.selectionState.textContent = `PLAYER ${unit.player}`;
  render();
  renderLegend(unit);
  elements.board.querySelector(".cell.is-move, .cell.is-duel")?.focus({ preventScroll: true });
}

// Summons and card moves let their owner pick the space on the board: Rune Summon, Mardoon, Wind Ward, and Snotosis once its source is known.
let summonSource = null;
let summonSourcePrompt = false;
function pendingSpotChoice() {
  if (state.gameOver) return null;
  const summon = state.summonChoice;
  if (summon?.spots && (!window.onlineSession?.inRoom || window.onlineSession.player === summon.player)) {
    return { kind: "snotosis", spots: summon.from || summonSource ? summon.spots : [], needsSource: !summon.from && !summonSource, label: "Snotosis" };
  }
  const card = state.reaction?.choice;
  if (card && (["rune-summon", "mardoon", "wind-ward"].includes(card.kind) || card.kind === "ability") && card.stage === "space" && card.player === basicHandPlayer()
    && !(localAI && card.player === 2) && (!window.onlineSession?.inRoom || window.onlineSession.canRespond(card.player))) {
    const spots = card.kind === "wind-ward" || card.kind === "ability"
      ? card.options.map((option) => { const [x, y] = option.split(",").map(Number); return { x, y }; })
      : MythosObjectives.deploySpots(state, card.player, state.units.find((unit) => unit.id === card.unitId));
    return { kind: "card", spots, label: card.kind === "ability" ? card.label : BasicCards.get(card.cardId || "rune-summon", state)?.name || "Rune Summon" };
  }
  return null;
}

async function promptSummonSource(summon) {
  summonSourcePrompt = true;
  const from = await chooseOption("Snotosis: summon a copy from where?", [
    { value: "deck", label: `Deck (${summon.deck.length})` }, { value: "discard", label: `Discard pile (${summon.discard.length})` }]);
  summonSourcePrompt = false;
  summonSource = from;
  render();
}

function chooseSummonSpot(choice, x, y) {
  if (!choice.spots.some((spot) => spot.x === x && spot.y === y)) {
    showToast(choice.needsSource ? "Choose where to summon from first." : "Choose a highlighted space.");
    return;
  }
  if (choice.kind === "card") {
    chooseSpellOption(`${x},${y}`);
    return;
  }
  const from = state.summonChoice.from || summonSource;
  summonSource = null;
  if (window.onlineSession?.inRoom) {
    window.onlineSession.summon(from, x, y);
    return;
  }
  if (!BasicCards.resolveSummon(state, state.summonChoice.player, from, x, y)) {
    showToast("That summon is not valid.");
    return;
  }
  addLog(state.message);
  endTurn();
}

function render() {
  if (state.gameOver && state.winner && !state.resultShown && !window.onlineSession?.inRoom) {
    finishGame(state.winner, state.message.replace(/^Player \d wins\.\s*/, ""));
    return;
  }
  cancelBasicDrag();
  MythosObjectives.updateControl(state);
  const spotChoice = pendingSpotChoice();
  if (spotChoice) {
    state.reachable = new Map(spotChoice.spots.map((spot) => [keyFor(spot.x, spot.y), { x: spot.x, y: spot.y, occupant: null }]));
    elements.promptText.textContent = spotChoice.needsSource ? `${spotChoice.label}: choose where to summon from.` : `${spotChoice.label}: choose a highlighted space.`;
    elements.cancel.hidden = true;
    if (spotChoice.needsSource && !summonSourcePrompt) setTimeout(() => promptSummonSource(state.summonChoice), 0);
  }
  renderBoard();
  renderRoster();
  updateTurnStatus();
  renderBasicHand();
  renderSpellWindow();
  const selected = getSelected();
  const inspected = getInspected();
  const canFinishTurn = !state.gameOver && !state.reaction && !state.summonChoice && !aiTurnActive() && (!window.onlineSession?.inRoom || window.onlineSession.canControl(state.currentPlayer));
  elements.finishTurn.hidden = !canFinishTurn;
  const selectedBiome = inspected?.location ? state.map.biomes[inspected.y][inspected.x] : null;
  elements.biomeBackdrops.forEach((backdrop) => backdrop.classList.toggle("is-visible", backdrop.dataset.biome === selectedBiome));
  elements.inspector.hidden = !inspected;
  if (inspected) {
    MythosCard.renderUnit(elements.inspectorCard, inspected);
    elements.inspectorTeam.textContent = `PLAYER ${inspected.player} · ${inspected.location ? selectedBiome || "BASE" : "BENCH"}`;
    elements.inspectorHp.textContent = `${inspected.health}/${inspected.maxHealth}`;
    elements.inspector.style.setProperty("--health", `${healthPercent(inspected)}%`);
    elements.inspectorMove.textContent = inspected.move;
    elements.inspectorDefense.textContent = MythosCombat.defenseDice(inspected, state);
    renderAttackDice(elements.inspectorFaces, inspected.dice);
    renderAbilities(elements.inspectorAbilities, inspected.abilities, inspected);
    const equipment = document.querySelector("#inspector-equipment");
    equipment.hidden = !inspected.equipment;
    equipment.textContent = inspected.equipment ? `Attached: ${BasicCards.attachmentName(inspected.equipment, state)} · View card` : "";
    const status = document.querySelector("#inspector-status");
    status.hidden = !inspected.stuck;
    status.textContent = inspected.stuck ? "Stuck: cannot move until the end of its owner's turn." : "";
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
  renderBoardPrompts();
  syncCardPresentation();
}

function healthPercent(unit) {
  return Math.max(0, Math.min(100, unit.health / unit.maxHealth * 100));
}

function renderBoardPrompts() {
  const unit = getInspected();
  const pending = pendingMovementAbility || pendingTargetedMana || pendingHeavySlam;
  const active = (unit?.abilities || []).filter((ability) => MythosAbilities.isMovement(ability)
    || MythosAbilities.isAction(ability) || MythosAbilities.isHeavySlam(ability)
    || MythosAbilities.isMana(ability) || MythosAbilities.targetedManaInfo(ability));
  const bar = document.querySelector("#board-ability-bar");
  bar.hidden = !unit?.location || unit.player !== state.currentPlayer || !active.length
    || state.gameOver || Boolean(state.reaction) || Boolean(pending) || aiTurnActive()
    || Boolean(window.onlineSession?.inRoom && !window.onlineSession.canControl(unit.player));
  if (!bar.hidden) {
    document.querySelector("#board-ability-title").textContent = `${unit.name} · Active abilities`;
    renderAbilities(document.querySelector("#board-abilities"), active, unit);
    document.querySelector("#board-ability-help").textContent = unit.id === state.deployedUnitId || state.recentDeployments.includes(unit.id)
      ? "Newly deployed Mythos cannot use movement abilities this turn."
      : MythosCombat.isSilenced(unit) ? "Silenced Mythos cannot use abilities." : "";
  }
  const prompt = document.querySelector("#board-action-prompt");
  const card = currentBasicCard();
  const cardTarget = card && (card.unit || (card.target && card.target !== "spell" && card.target !== "discard"))
    && !basicCardReason(card, basicHandPlayer());
  prompt.hidden = !pending && !cardTarget;
  if (!prompt.hidden) {
    document.querySelector("#board-action-text").textContent = pending
      ? elements.promptText.textContent : `${card.name}: choose a highlighted ${card.unit ? "deployment objective" : card.target === "region" ? "biome hex" : "Mythos"}.`;
  }
}

document.querySelector("#board-ability-toggle").addEventListener("click", (event) => {
  const bar = document.querySelector("#board-ability-bar");
  const collapsed = bar.classList.toggle("is-collapsed");
  event.currentTarget.textContent = collapsed ? "+" : "−";
  event.currentTarget.setAttribute("aria-expanded", String(!collapsed));
  event.currentTarget.title = event.currentTarget.ariaLabel = collapsed ? "Expand abilities" : "Collapse abilities";
});

document.querySelector("#board-cancel-action").addEventListener("click", () => {
  if (pendingMovementAbility || pendingTargetedMana || pendingHeavySlam) {
    cancelMovementSelection();
    render();
  } else document.querySelector("#cancel-basic-card").click();
});

function resetCardPresentation() {
  clearTimeout(cardPresentationTimer);
  cardPresentationTimer = null;
  cardPresentationQueue = [];
  cardEffectTargets = [];
  cardEventCursor = 0;
  document.querySelector("#card-presentation").hidden = true;
}

function syncCardPresentation() {
  for (const event of state.cardEvents || []) {
    if (event.id <= cardEventCursor) continue;
    cardEventCursor = event.id;
    cardPresentationQueue.push(event);
  }
  showNextCardPresentation();
}

function showNextCardPresentation() {
  if (cardPresentationTimer || !cardPresentationQueue.length) return;
  const event = cardPresentationQueue.shift();
  const card = event.unit || BasicCards.get(event.cardId, state);
  if (!card) {
    console.error("Cannot display played card.", event.cardId);
    showToast(`Cannot display played card: ${event.cardId}.`);
    showNextCardPresentation();
    return;
  }
  const panel = document.querySelector("#card-presentation");
  document.querySelector("#card-presentation-title").textContent = `PLAYER ${event.player} · ${event.phase === "play" ? "PLAYS" : "EFFECT"}`;
  document.querySelector("#card-presentation-message").textContent = event.message || card.name;
  if (event.unit) MythosCard.renderUnit(document.querySelector("#card-presentation-card"), card);
  else BasicCard.render(document.querySelector("#card-presentation-card"), card);
  panel.hidden = false;
  cardEffectTargets = event.phase === "effect" ? event.targets : [];
  paintCardEffects();
  cardPresentationTimer = setTimeout(() => {
    cardPresentationTimer = null;
    cardEffectTargets = [];
    panel.hidden = true;
    paintCardEffects();
    showNextCardPresentation();
  }, reducedMotion.matches ? 700 : event.phase === "play" ? 1400 : 1000);
}

function markCardEffect(cell, x, y) {
  const affected = cardEffectTargets.some((target) => {
    const unit = state.units.find((item) => item.id === target.unitId && item.alive && item.location);
    return (unit?.x ?? target.x) === x && (unit?.y ?? target.y) === y;
  });
  if (!affected) return;
  cell.classList.add("is-card-effect");
  const effect = document.createElement("span");
  effect.className = "card-effect-label";
  effect.textContent = "EFFECT";
  effect.setAttribute("aria-hidden", "true");
  cell.append(effect);
}

function paintCardEffects() {
  elements.board.querySelectorAll(".is-card-effect").forEach((cell) => {
    cell.classList.remove("is-card-effect");
    cell.querySelector(".card-effect-label")?.remove();
  });
  if (!cardEffectTargets.length) return;
  elements.board.querySelectorAll(".cell").forEach((cell) => markCardEffect(cell, Number(cell.dataset.x), Number(cell.dataset.y)));
}

function showEquipmentPreview() {
  const attachment = getInspected()?.equipment;
  if (!attachment) return;
  const button = document.querySelector("#inspector-equipment");
  const card = BasicCards.get(attachment.cardId, state);
  if (card) return showBasicPreview(button, card);
  const labels = {
    "token:burned": "Attack dice are halved, rounding up.",
    "token:freezing": "This Mythos cannot roll defense dice.",
    "token:silenced": "This Mythos cannot use its abilities.",
    "token:decay": "Takes 1 damage at the start of each of its owner's next two turns.",
    bubble: "This Mythos has the ocean tag until the end of its owner's turn.",
  };
  const preview = document.querySelector("#basic-hand-preview");
  const token = document.createElement("div");
  token.className = "attachment-token-preview";
  const title = document.createElement("strong");
  title.textContent = BasicCards.attachmentName(attachment, state);
  const text = document.createElement("p");
  text.textContent = labels[attachment.cardId] || "Attached status token.";
  token.append(title, text);
  preview.replaceChildren(token);
  preview.hidden = false;
  positionBasicPreview(button, preview);
}

const equipmentButton = document.querySelector("#inspector-equipment");
let equipmentPreviewVisibleOnPointerDown = false;
equipmentButton.addEventListener("pointerenter", (event) => { if (event.pointerType === "mouse") showEquipmentPreview(); });
equipmentButton.addEventListener("pointerleave", () => { if (document.activeElement !== equipmentButton) hideBasicPreview(); });
equipmentButton.addEventListener("pointerdown", () => { equipmentPreviewVisibleOnPointerDown = !document.querySelector("#basic-hand-preview").hidden; });
equipmentButton.addEventListener("focus", showEquipmentPreview);
equipmentButton.addEventListener("blur", hideBasicPreview);
equipmentButton.addEventListener("click", (event) => {
  if (event.detail ? !equipmentPreviewVisibleOnPointerDown : document.querySelector("#basic-hand-preview").hidden) showEquipmentPreview();
  else hideBasicPreview();
});

function renderAttackDice(container, dice) {
  container.replaceChildren(...dice.map((die) => {
    const chip = document.createElement("span");
    chip.className = `inspector-die die-${die}`;
    chip.textContent = die[0].toUpperCase() + die.slice(1);
    return chip;
  }));
}

function renderAbilities(container, abilities = [], unit = null) {
  if (!abilities.length) {
    container.textContent = "No abilities available";
    return;
  }
  container.replaceChildren(...abilities.map((ability) => {
    const movement = MythosAbilities.isMovement(ability);
    const action = MythosAbilities.isAction(ability) || MythosAbilities.isHeavySlam(ability);
    const mana = MythosAbilities.isMana(ability) || Boolean(MythosAbilities.targetedManaInfo(ability));
    const charging = unit && MythosAbilities.needsCharge(unit, ability);
    const element = document.createElement((movement || action || mana) && unit ? "button" : "span");
    const implemented = movement || action || mana || MythosCombat.isAbilityImplemented(ability);
    element.className = `ability-kind ability-kind-${MythosAbilities.kind(ability)}`;
    element.textContent = `${MythosAbilities.label(ability)}${implemented ? "" : " (not active yet)"}`;
    element.title = `${ability.cost || "Passive"}: ${MythosAbilities.displayText(ability) || ability.text || ""}`;
    if (movement && unit) {
      element.type = "button";
      element.disabled = !canUseMovementAbility(unit);
      element.addEventListener("click", () => selectMovementAbility(unit, ability));
    }
    if (action && unit) {
      element.type = "button";
      element.disabled = !canUseActionAbility(unit, ability);
      element.addEventListener("click", () => useActionAbility(unit, ability));
    }
    if (charging) {
      element.type = "button";
      element.textContent = `Charge ${ability.name}`;
      element.disabled = !canChargeAbility(unit, ability);
      element.addEventListener("click", () => chargeAbility(unit, ability));
    } else if (mana && unit) {
      element.type = "button";
      element.disabled = !canUseManaAbility(unit, ability);
      element.addEventListener("click", () => useManaAbility(unit, ability));
    }
    return element;
  }));
}

function canChargeAbility(unit, ability) {
  return Boolean(MythosAbilities.canCharge(state, unit, ability) && !aiTurnActive() && !MythosCombat.isSilenced(unit)
    && (!window.onlineSession?.inRoom || window.onlineSession.canControl(unit.player)));
}

function chargeAbility(unit, ability) {
  if (!canChargeAbility(unit, ability)) return;
  if (window.onlineSession?.inRoom) {
    window.onlineSession.chargeAbility(unit.id, ability.name);
    return;
  }
  MythosAbilities.charge(state, unit, ability);
  addLog(`${unit.name} charges ${ability.name} and ends the turn.`);
  endTurn();
}

function canUseManaAbility(unit, ability, resolving = false) {
  const rule = MythosAbilities.targetedManaInfo(ability);
  return Boolean(unit?.alive && unit.location && unit.player === state.currentPlayer && !state.gameOver && !state.reaction && (resolving || !aiTurnActive())
    && !MythosCombat.isSilenced(unit)
    && state.mana[unit.player - 1] >= (rule ? MythosAbilities.abilityCost(state, unit, ability) : MythosAbilities.manaCost(ability)) && !unit.manaAbilitiesUsed?.includes(ability.name)
    && (rule?.tile ? MythosAbilities.manaTiles(state, unit, ability).length : rule ? MythosAbilities.targetedManaTargets(state, unit, ability).length : MythosAbilities.canUseSelfMana(state, unit, ability))
    && (!window.onlineSession?.inRoom || window.onlineSession.canControl(unit.player)));
}

function chooseOption(title, options) {
  return new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.className = "choice-dialog";
    const heading = document.createElement("p");
    heading.textContent = title;
    const buttons = options.map((option) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = option.label;
      button.addEventListener("click", () => { dialog.close(); resolve(option.value); });
      return button;
    });
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.textContent = "Cancel";
    cancel.addEventListener("click", () => { dialog.close(); resolve(null); });
    dialog.append(heading, ...buttons, cancel);
    dialog.addEventListener("close", () => { dialog.remove(); resolve(null); });
    document.body.append(dialog);
    dialog.showModal();
  });
}

async function useManaAbility(unit, ability) {
  if (!canUseManaAbility(unit, ability)) return;
  let choiceId = null;
  if (MythosAbilities.targetedManaInfo(ability)?.tile === "swarm") {
    const options = MythosAbilities.swarmChoices(state, unit);
    choiceId = options.length > 1 ? await chooseOption(`${ability.name}: choose a Mythos from your hand.`,
      options.map((option) => ({ value: option.id, label: `${option.name} (${option.health} HP, ${option.dice.length} dice)` }))) : options[0]?.id;
    if (!choiceId || !canUseManaAbility(unit, ability)) return;
  }
  if (MythosAbilities.targetedManaInfo(ability)) {
    selectedBasicCard = null;
    pendingMovementAbility = null;
    pendingHeavySlam = null;
    pendingTargetedMana = { unitId: unit.id, name: ability.name, choiceId };
    state.selectedId = unit.id;
    state.inspectedId = unit.id;
    const tiles = MythosAbilities.targetedManaInfo(ability).tile;
    state.reachable = new Map(tiles ? MythosAbilities.manaTiles(state, unit, ability).map((spot) => [keyFor(spot.x, spot.y), { x: spot.x, y: spot.y }])
      : MythosAbilities.targetedManaTargets(state, unit, ability).map((target) => [keyFor(target.x, target.y), { x: target.x, y: target.y, occupant: target }]));
    elements.promptText.textContent = tiles ? `${ability.name}: choose a highlighted space.` : `${ability.name}: choose a highlighted Mythos.`;
    elements.cancel.hidden = false;
    render();
    return;
  }
  if (!MythosAbilities.isMana(ability)) return;
  if (window.onlineSession?.inRoom) {
    window.onlineSession.useManaAbility(unit.id, ability.name);
    return;
  }
  beginLocalReactionAction({ kind: "mana", unitId: unit.id, name: ability.name });
}

function canUseWhirling(unit) {
  return !MythosCombat.isSilenced(unit) && (unit.abilities || []).some(MythosAbilities.isAction) && MythosAbilities.actionTargets(state, unit).length > 0;
}

function canUseAnyAction(unit) {
  return canUseWhirling(unit) || (!MythosCombat.isSilenced(unit) && (unit.abilities || []).some(MythosAbilities.isHeavySlam)
    && MythosAbilities.heavySlamTargets(state, unit).length > 0);
}

function canUseActionAbility(unit, ability, resolving = false) {
  return Boolean(unit?.alive && unit.location && unit.player === state.currentPlayer && !state.gameOver && !state.reaction && (resolving || !aiTurnActive())
    && canSelectTurnUnit(unit) && (MythosAbilities.isHeavySlam(ability) ? MythosAbilities.heavySlamTargets(state, unit).length : canUseWhirling(unit))
    && !MythosCombat.isSilenced(unit)
    && (!window.onlineSession?.inRoom || window.onlineSession.canControl(unit.player)));
}

function useActionAbility(unit, ability) {
  if (!canUseActionAbility(unit, ability)) return;
  if (MythosAbilities.isHeavySlam(ability)) {
    selectedBasicCard = null;
    pendingMovementAbility = null;
    pendingTargetedMana = null;
    pendingHeavySlam = { unitId: unit.id, name: ability.name, targetId: null };
    state.selectedId = unit.id;
    state.inspectedId = unit.id;
    state.reachable = new Map(MythosAbilities.heavySlamTargets(state, unit)
      .map((target) => [keyFor(target.x, target.y), { x: target.x, y: target.y, occupant: target }]));
    elements.promptText.textContent = "Heavy Slam: choose an adjacent enemy.";
    elements.cancel.hidden = false;
    render();
    return;
  }
  if (!MythosAbilities.isAction(ability)) return;
  if (window.onlineSession?.inRoom) {
    window.onlineSession.useActionAbility(unit.id, ability.name);
    return;
  }
  beginLocalReactionAction({ kind: "action", unitId: unit.id, name: ability.name });
}

function canUseMovementAbility(unit, resolving = false) {
  return Boolean(unit?.alive && unit.location && !unit.stuck && unit.player === state.currentPlayer && !state.gameOver && !state.reaction && (resolving || !aiTurnActive())
    && !MythosCombat.isSilenced(unit)
    && unit.id !== state.deployedUnitId && !state.recentDeployments.includes(unit.id) && (!state.pendingAttackUnitId || isDeploymentChoice())
    && (!window.onlineSession?.inRoom || window.onlineSession.canControl(unit.player)));
}

function cancelMovementSelection() {
  if (!pendingMovementAbility && !pendingTargetedMana && !pendingHeavySlam) return;
  pendingMovementAbility = null;
  pendingTargetedMana = null;
  pendingHeavySlam = null;
  const unit = isOwnAttackPhase() && state.units.find((item) => item.id === state.pendingAttackUnitId);
  state.selectedId = unit?.id || null;
  state.inspectedId = unit?.id || null;
  state.reachable = unit ? collectAttackTargets(unit) : new Map();
  elements.promptText.textContent = unit ? attackPrompt() : "Deploy a Mythos from your hand or select one on the board.";
  elements.cancel.hidden = true;
}

function selectMovementAbility(unit, ability) {
  if (!canUseMovementAbility(unit)) return;
  const targets = MythosAbilities.movementTargets(state, unit, ability);
  if (!targets.length) {
    showToast(`${ability.name} has no valid destination.`);
    return;
  }
  selectedBasicCard = null;
  pendingTargetedMana = null;
  pendingHeavySlam = null;
  pendingMovementAbility = { unitId: unit.id, name: ability.name };
  state.selectedId = unit.id;
  state.inspectedId = unit.id;
  state.reachable = new Map(targets.map((target) => [keyFor(target.x, target.y), { ...target, occupant: null }]));
  elements.promptText.textContent = `${ability.name}: choose a highlighted destination.`;
  elements.cancel.hidden = false;
  render();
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
  elements.squadPreviewDefense.textContent = MythosCombat.defenseDice(unit, state);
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
      const terrain = state.map.biomes[y][x];
      const baseOwner = isGoalTile(x, y, 2) ? 1 : isGoalTile(x, y, 1) ? 2 : null;
      const artwork = baseOwner ? `${baseOwner === 2 ? "2" : ""}Base${state.map.baseVariants[baseOwner]}.png`
        : terrain === "Ocean" ? "OceanBiome.png" : `${terrain}.png`;
      cell.style.setProperty("--terrain", `url("${artUrl("board", artwork)}")`);
      if (terrain === "Ocean") cell.classList.add("is-ocean");
      cell.setAttribute("role", "gridcell");
      const tileType = isSpawnTile(x, y, 1) || isSpawnTile(x, y, 2) ? ", spawn" : "";
      cell.setAttribute("aria-label", `${baseOwner ? `Player ${baseOwner} base, goal for Player ${3 - baseOwner}` : terrain} hex ${x + 1}, ${y + 1}${tileType}${occupant ? `, ${occupant.name}, Player ${occupant.player}, HP ${occupant.health} of ${occupant.maxHealth}${occupant.stuck ? ", stuck" : ""}` : ""}`);

      if (isSpawnTile(x, y, 1) || isSpawnTile(x, y, 2)) cell.classList.add("is-spawn");
      if (isSpawnTile(x, y, 1)) cell.classList.add("is-spawn-one");
      if (isSpawnTile(x, y, 2)) cell.classList.add("is-spawn-two");
      if (isGoalTile(x, y, 1) || isGoalTile(x, y, 2)) cell.classList.add("is-goal");
      if (target) cell.classList.add(target.occupant || target.objective ? "is-duel" : "is-move");
      markCardEffect(cell, x, y);
      if (isSelected) cell.classList.add("is-selected");
      if (lastMove) cell.classList.add("is-last-move");
      const basicCard = currentBasicCard();
      if (basicCard && !basicCardReason(basicCard, basicHandPlayer()) && (basicCard.unit
        ? MythosObjectives.canDeployAt(state, basicHandPlayer(), x, y, basicCard.unit)
        : basicCard.target === "region" ? BasicCards.validRegionTarget(state, x, y)
          : BasicCards.validTarget(basicCard, basicHandPlayer(), occupant))) {
        cell.classList.add("is-card-target");
        cell.setAttribute("aria-label", `${cell.getAttribute("aria-label")}, valid target for ${basicCard.name}`);
      }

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
        piece.dataset.unitId = occupant.id;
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

      if (occupant && canDragMythos(occupant)) cell.classList.add("is-draggable");
      cell.disabled = state.gameOver;
      cell.addEventListener("click", () => onCellClick(x, y));
      fragment.append(cell);
    }
  }

  fragment.append(moveLayer);
  elements.board.replaceChildren(fragment);
  animateMoves();
}


// Compares unit positions with the previous draw and animates anyone who moved between two board hexes.
function animateMoves() {
  const next = new Map();
  for (const unit of state.units) if (unit.alive && unit.location) next.set(unit.id, { x: unit.x, y: unit.y });
  const fresh = lastPositionsSeed !== state.map.seed || (state.moveCount || 0) < lastMoveCount || document.querySelector("#game-view").hidden;
  if (!fresh) {
    for (const unit of state.units) {
      const before = lastPositions.get(unit.id);
      const after = next.get(unit.id);
      if (before && after && (before.x !== after.x || before.y !== after.y)) MoveAnimation.play(elements.board, moveLayer, unit, before, after);
    }
  }
  MoveAnimation.hideMoving(elements.board);
  lastPositions = next;
  lastPositionsSeed = state.map.seed;
  lastMoveCount = state.moveCount || 0;
}

function renderRoster() {
  const fragment = document.createDocumentFragment();
  const bench = document.createDocumentFragment();
  const units = state.units.filter((unit) => unit.player === state.currentPlayer && unit.alive && unit.location);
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
  elements.legendStats.innerHTML = `<span class="stat">HP <b>${unit.health}/${unit.maxHealth}</b></span><span class="stat">MOVE <b>${unit.move}</b></span><span class="stat">ATK <b>${unit.dice.length}</b></span><span class="stat">DEF <b>${MythosCombat.defenseDice(unit, state)}</b></span><span class="stat">TEAM <b>${unit.player === 1 ? "I" : "II"}</b></span>`;

  const dice = unit.dice.map((type) => `<span class="mini-face" title="${type}">${dieLabel(type)}</span>`).join("");
  elements.legendStats.insertAdjacentHTML("afterend", `<div class="mini-die" aria-label="${unit.name}'s dice">${dice}</div>`);
}

function dieLabel(type) {
  return { melee: "MEL", ranged: "RNG", magic: "MAG", defense: "DEF", block: "BLK", half: "½", "1": "1", "2": "2", miss: "×" }[type];
}

let pendingAttack = null;
function attackTarget(unit, target, attackMode) {
  if (target.objective) {
    if (window.onlineSession?.inRoom) window.onlineSession.performAction(unit.id, target.x, target.y, "objective");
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

// Drag a Mythos onto a hex as an alternative to clicking it and then the destination.
let mythosDrag = null;
let mythosDragEnded = false;

function canDragMythos(unit) {
  if (!unit?.alive || !unit.location || unit.player !== state.currentPlayer || !canSelectTurnUnit(unit)) return false;
  if (state.gameOver || state.reaction || state.summonChoice || aiTurnActive() || currentBasicCard()) return false;
  if (pendingHeavySlam || pendingTargetedMana) return false;
  if (pendingMovementAbility && pendingMovementAbility.unitId !== unit.id) return false;
  return !window.onlineSession?.inRoom || window.onlineSession.canControl(unit.player);
}

function endMythosDrag() {
  if (!mythosDrag) return;
  mythosDrag.ghost?.remove();
  document.body.classList.remove("is-mythos-dragging");
  if (elements.board.hasPointerCapture(mythosDrag.pointerId)) elements.board.releasePointerCapture(mythosDrag.pointerId);
  mythosDrag = null;
}

function dragDestination(event) {
  const cell = document.elementFromPoint(event.clientX, event.clientY)?.closest(".cell");
  if (!cell || !elements.board.contains(cell)) return null;
  return { x: Number(cell.dataset.x), y: Number(cell.dataset.y) };
}

function startMythosDrag(event) {
  const unit = state.units.find((item) => item.id === mythosDrag.unitId);
  if (!unit || !canDragMythos(unit)) return endMythosDrag();
  // Keep a chosen movement ability (and its destinations) if one is waiting on this Mythos.
  if (!pendingMovementAbility) selectUnit(unit);
  const piece = elements.board.querySelector(`.cell .piece[data-unit-id="${unit.id}"]`);
  if (state.selectedId !== unit.id || !piece) return endMythosDrag();
  const ghost = document.createElement("div");
  ghost.className = `mythos-drag-ghost ${event.pointerType === "touch" ? "is-touch" : ""}`;
  ghost.setAttribute("aria-hidden", "true");
  ghost.style.width = `${piece.getBoundingClientRect().width}px`;
  const copy = piece.cloneNode(true);
  copy.style.visibility = "visible";
  ghost.append(copy);
  document.body.append(ghost);
  document.body.classList.add("is-mythos-dragging");
  mythosDrag.ghost = ghost;
  elements.board.setPointerCapture(event.pointerId);
}

elements.board.addEventListener("pointerdown", (event) => {
  mythosDragEnded = false;
  if (event.button !== 0 || mythosDrag) return;
  const cell = event.target.closest(".cell");
  const unit = cell && getOccupant(Number(cell.dataset.x), Number(cell.dataset.y));
  if (!unit || !canDragMythos(unit)) return;
  mythosDrag = { unitId: unit.id, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, ghost: null };
});

window.addEventListener("pointermove", (event) => {
  if (!mythosDrag || mythosDrag.pointerId !== event.pointerId) return;
  if (!mythosDrag.ghost) {
    if (Math.hypot(event.clientX - mythosDrag.startX, event.clientY - mythosDrag.startY) < 8) return;
    startMythosDrag(event);
    if (!mythosDrag) return;
  }
  event.preventDefault();
  const { ghost, unitId } = mythosDrag;
  ghost.style.left = `${event.clientX}px`;
  ghost.style.top = `${event.clientY}px`;
  const spot = dragDestination(event);
  const unit = state.units.find((item) => item.id === unitId);
  const home = spot && unit && spot.x === unit.x && spot.y === unit.y;
  const valid = Boolean(spot && state.reachable.has(keyFor(spot.x, spot.y)));
  ghost.classList.toggle("is-valid", valid);
  ghost.classList.toggle("is-invalid", !valid && !home);
});

window.addEventListener("pointerup", (event) => {
  if (!mythosDrag || mythosDrag.pointerId !== event.pointerId) return;
  const { ghost, unitId } = mythosDrag;
  const spot = ghost && dragDestination(event);
  endMythosDrag();
  if (!ghost) return;
  mythosDragEnded = true;
  const unit = state.units.find((item) => item.id === unitId);
  if (spot && unit && state.selectedId === unitId && canDragMythos(unit) && state.reachable.has(keyFor(spot.x, spot.y))) onCellClick(spot.x, spot.y);
});

window.addEventListener("pointercancel", (event) => {
  if (mythosDrag?.pointerId === event.pointerId) endMythosDrag();
});
window.addEventListener("keydown", (event) => { if (event.key === "Escape") endMythosDrag(); });
elements.board.addEventListener("contextmenu", (event) => { if (event.target.closest(".cell.is-draggable")) event.preventDefault(); });
// Releasing a drag must not also count as a click.
elements.board.addEventListener("click", (event) => {
  if (!mythosDragEnded || !event.detail) return;
  mythosDragEnded = false;
  event.stopPropagation();
}, true);

function moveSelected(selected, x, y) {
  if (window.onlineSession?.inRoom) {
    window.onlineSession.performAction(selected.id, x, y);
    return;
  }
  if (!selected.location && MythosObjectives.canDeployAt(state, selected.player, x, y, selected)) deployUnit(selected, x, y);
  else if (selected.location) moveUnit(selected, x, y);
}

function onCellClick(x, y) {
  if (state.gameOver) return;
  const spotChoice = pendingSpotChoice();
  if (spotChoice) {
    chooseSummonSpot(spotChoice, x, y);
    return;
  }
  if (state.summonChoice) {
    showToast("Waiting for the summon choice.");
    return;
  }
  if (state.reaction) {
    if (currentBasicCard() && !state.reaction.choice) playSelectedBasicCard(getOccupant(x, y), x, y);
    else showToast("Resolve the current response window first.");
    return;
  }
  if (pendingHeavySlam) {
    const choice = pendingHeavySlam;
    const unit = state.units.find((item) => item.id === choice.unitId);
    const ability = unit?.abilities.find((item) => item.name === choice.name);
    if (!unit || !ability || !canUseActionAbility(unit, ability)) {
      showToast("Heavy Slam is no longer available.");
      clearInspection();
      return;
    }
    if (!choice.targetId) {
      const target = getOccupant(x, y);
      if (!MythosAbilities.heavySlamTargets(state, unit).includes(target)) {
        showToast("Choose a highlighted adjacent enemy.");
        return;
      }
      choice.targetId = target.id;
      state.reachable = new Map(MythosAbilities.heavySlamDestinations(state, unit)
        .map((spot) => [keyFor(spot.x, spot.y), { ...spot, occupant: null }]));
      elements.promptText.textContent = "Heavy Slam: choose an empty adjacent destination.";
      render();
      return;
    }
    const target = state.units.find((item) => item.id === choice.targetId);
    if (!MythosAbilities.heavySlamDestinations(state, unit).some((spot) => spot.x === x && spot.y === y)) {
      showToast("Choose a highlighted destination.");
      return;
    }
    pendingHeavySlam = null;
    if (window.onlineSession?.inRoom) window.onlineSession.useActionAbility(unit.id, ability.name, target.id, x, y);
    else beginLocalReactionAction({ kind: "heavy", unitId: unit.id, name: ability.name, targetId: target.id, x, y });
    return;
  }
  if (pendingTargetedMana) {
    const choice = pendingTargetedMana;
    const unit = state.units.find((item) => item.id === choice.unitId);
    const ability = unit?.abilities.find((item) => item.name === choice.name);
    const rule = ability && MythosAbilities.targetedManaInfo(ability);
    const target = rule?.tile ? null : choice.targetId ? state.units.find((item) => item.id === choice.targetId) : getOccupant(x, y);
    const valid = rule?.tile ? MythosAbilities.manaTiles(state, unit, ability).some((spot) => spot.x === x && spot.y === y)
      : choice.targetId ? MythosAbilities.destinations(state, unit, ability, state.units.find((item) => item.id === choice.targetId)).some((spot) => spot.x === x && spot.y === y)
        : MythosAbilities.targetedManaTargets(state, unit, ability).includes(target);
    if (!unit || !ability || !canUseManaAbility(unit, ability) || !valid) {
      showToast("Choose a highlighted ability target.");
      return;
    }
    if (MythosAbilities.needsSpot(rule) && !choice.targetId) {
      pendingTargetedMana = { ...choice, targetId: target.id };
      state.reachable = new Map(MythosAbilities.destinations(state, unit, ability, target).map((spot) => [keyFor(spot.x, spot.y), { x: spot.x, y: spot.y }]));
      elements.promptText.textContent = `${ability.name}: choose ${rule.lure ? "an empty Darklands space" : "a highlighted space"}.`;
      render();
      return;
    }
    pendingTargetedMana = null;
    const spot = rule.tile || MythosAbilities.needsSpot(rule) ? { x, y, choiceId: choice.choiceId } : {};
    if (window.onlineSession?.inRoom) window.onlineSession.useManaAbility(unit.id, ability.name, target?.id, spot.x, spot.y, spot.choiceId);
    else beginLocalReactionAction({ kind: "mana", unitId: unit.id, name: ability.name, targetId: target?.id, x: spot.x, y: spot.y, choiceId: spot.choiceId });
    return;
  }
  if (pendingMovementAbility) {
    const choice = pendingMovementAbility;
    const unit = state.units.find((item) => item.id === choice.unitId);
    const ability = unit?.abilities.find((item) => item.name === choice.name);
    if (!unit || !canUseMovementAbility(unit) || !MythosAbilities.validMovement(state, unit, ability, x, y)) {
      showToast("Choose a highlighted ability destination.");
      return;
    }
    pendingMovementAbility = null;
    if (window.onlineSession?.inRoom) window.onlineSession.performAction(unit.id, x, y, null, ability.name);
    else beginLocalReactionAction({ kind: "movement", unitId: unit.id, name: ability.name, x, y });
    return;
  }
  if (currentBasicCard()) {
    playSelectedBasicCard(getOccupant(x, y), x, y);
    return;
  }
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
    if (target.objectiveAttack) {
      chooseOption("Center objective", [{ value: "attack", label: "Attack it from here" }, { value: "move", label: "Move onto it" }]).then((choice) => {
        if (choice === "attack") attackTarget(selected, { x, y, objective: true }, "ranged");
        else if (choice === "move") moveSelected(selected, x, y);
      });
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

    moveSelected(selected, x, y);
    return;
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
  if (state.deployedUnitId || state.pendingAttackUnitId || unit.player !== state.currentPlayer) return;
  const hand = state.basicCards[unit.player - 1].hand;
  const handIndex = hand.indexOf(UnifiedCards.unitRef(unit.id));
  if (handIndex < 0) return;
  if (getOccupant(x, y)) return;
  if (!MythosObjectives.canDeployAt(state, unit.player, x, y, unit)) return;

  hand.splice(handIndex, 1);
  state.board[y][x] = unit.id;
  unit.x = x;
  unit.y = y;
  unit.location = keyFor(x, y);
  unit.alive = true;
  MythosCombat.onDeployment(state, unit);
  BasicCards.recordDeployment(state, unit, { fromHand: true });
  state.deployedUnitId = unit.id;
  state.lastMove = { x, y };
  addLog(`${unit.name} deploys onto the field.`);
  finishMovement(unit);
  scheduleReactionAI();
}

function moveUnit(unit, x, y, ability = null, resolving = false) {
  if (!unit.location || unit.stuck || unit.id === state.deployedUnitId || state.recentDeployments.includes(unit.id)) return;
  if (state.pendingAttackUnitId && state.pendingAttackUnitId !== state.deployedUnitId) return;
  const path = ability ? MythosAbilities.movementPath(state, unit, ability, x, y)
    : MythosAbilities.movementOptions(state, unit, BasicCards.movementAllowance(state, unit)).get(keyFor(x, y))?.path;
  if (!path) {
    showToast("That movement is no longer available.");
    return;
  }
  if (!ability && !resolving && BasicCards.canCounterMovement(state, 3 - unit.player)) {
    beginLocalReactionAction({ kind: "move", unitId: unit.id, x, y, moves: true });
    return;
  }
  if (ability) state.mana[unit.player - 1] -= MythosAbilities.manaCost(ability);
  state.hasMoved = true;
  const from = { x: unit.x, y: unit.y };
  MoveAnimation.hint(unit.id, { ability: ability?.name, path });
  if (!BasicCards.moveAlong(state, unit, path)) {
    addLog(`${unit.name} is defeated by Cursed Trinket.`);
    endTurn();
    return;
  }
  addLog(`${unit.name} moves across the field.`);
  if (ability && MythosAbilities.afterMovement(state, unit, ability)) addLog(`${unit.name} gains evasion.`);
  BasicCards.reactionStrikes(state, unit, from);
  finishMovement(unit);
  scheduleReactionAI();
}

function finishMovement(unit) {
  // A pending Nemato Shock is answered before a goal can be claimed.
  if (!state.reaction && isGoalTile(unit.x, unit.y, unit.player)) {
    finishGame(unit.player, `${unit.name} reaches the opposing goal.`);
    return;
  }

  const targets = state.deployedUnitId !== unit.id && MythosCombat.monstrosityLocked(unit)
    ? new Map() : collectAttackTargets(unit);
  // Moving or deploying never ends the turn: mana, cards and attacks can still follow.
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
}

function resolveObjectiveAttack(unit, target, resolving = false) {
  if (!resolving) return beginLocalReactionAction({ kind: "objective", unitId: unit.id, x: target.x, y: target.y });
  const objective = MythosObjectives.objectiveAt(state, target.x, target.y);
  const result = MythosObjectives.attack(state, MythosCombat, unit, objective);
  const outcome = result.hit ? `${unit.name} damages an objective and gains a permanent point there.` : `${unit.name} fails to damage the objective.`;
  const duel = MythosObjectives.duelResult(unit, objective, result, outcome);
  setDuelDisplay(duel);
  showCombatOverlay(duel);
  addLog(outcome);
  endTurn();
}

function resolveDuel(attacker, defender, approach, range = 1, resolving = false) {
  if (!resolving) return beginLocalReactionAction({ kind: "duel", unitId: attacker.id, targetId: defender.id, ranged: range > 1,
    moves: range <= 1 && (approach.x !== attacker.x || approach.y !== attacker.y) });
  const path = attacker.x === approach.x && attacker.y === approach.y ? []
    : MythosAbilities.movementOptions(state, attacker, BasicCards.movementAllowance(state, attacker)).get(keyFor(approach.x, approach.y))?.path;
  if (!path) {
    showToast("That attack approach is no longer available.");
    if (aiTurnActive()) endTurn();
    else render();
    return;
  }
  MoveAnimation.hint(attacker.id, { path });
  const from = { x: attacker.x, y: attacker.y };
  if (!BasicCards.moveAlong(state, attacker, path)) {
    addLog(`${attacker.name} is defeated by Cursed Trinket.`);
    endTurn();
    return;
  }
  state.lastMove = { x: approach.x, y: approach.y };

  const defenderPosition = { x: defender.x, y: defender.y };
  const defenderHealthBefore = defender.health;
  const combat = BasicCards.performDuel(state, attacker, defender, range);
  const duel = { attackerPosition: { x: approach.x, y: approach.y }, defenderPosition, defenderHealthBefore, attackerRolls: combat.attacker, defenderRolls: combat.defender, damageToAttacker: combat.damageToAttacker, damageToDefender: combat.damageToDefender, attackerHealth: combat.attackerHealth, attackerMaxHealth: attacker.maxHealth, defenderHealth: combat.defenderHealth, defenderMaxHealth: defender.maxHealth, range, attackerName: attacker.name, defenderName: defender.name, attackerPlayer: attacker.player, defenderPlayer: defender.player, attackerImage: attacker.image, defenderImage: defender.image, outcome: combat.outcome };
  setDuelDisplay(duel);
  showCombatOverlay(duel);
  addLog(combat.outcome);
  if (attacker.location) BasicCards.reactionStrikes(state, attacker, from, defender.id);

  if (!state.reaction && attacker.alive && isGoalTile(attacker.x, attacker.y, attacker.player)) {
    finishGame(attacker.player, `${attacker.name} reaches the opposing goal after a duel.`);
    return;
  }
  endTurn();
  scheduleReactionAI();
}

function endTurn() {
  aiMemory.failures = 0;
  localSpellHand = null;
  pendingMovementAbility = null;
  pendingTargetedMana = null;
  pendingHeavySlam = null;
  if (state.gameOver) {
    render();
    return;
  }
  if (BasicCards.beginSummons(state, state.currentPlayer, localAI ? [2] : [])) {
    render();
    return;
  }
  const fishing = BasicCards.summonFishingTokens(state, state.currentPlayer);
  for (const name of fishing.summoned) addLog(`${name} summons Guish with Old Fishing Rod.`);
  for (const failure of fishing.failed) addLog(`Old Fishing Rod: ${failure}.`);
  MythosObjectives.updateControl(state);
  MythosAbilities.endTurn(state, state.currentPlayer);
  for (const name of BasicCards.drawEndTurnAbilities(state, state.currentPlayer)) addLog(`${name} draws a card with Forage.`);
  const extraTurn = BasicCards.endTurnEffects(state, state.currentPlayer);
  state.movementBoosts[state.currentPlayer - 1] = 0;
  state.moveCount += 1;
  if (state.currentPlayer === 2) state.round += 1;
  if (extraTurn) addLog(`Player ${state.currentPlayer} takes an additional turn with Ravage.`);
  else state.currentPlayer = state.currentPlayer === 1 ? 2 : 1;
  if (state.currentPlayer === 2) {
    aiMemory.usedCards.clear();
    aiMemory.chargeCooldown = Math.max(0, aiMemory.chargeCooldown - 1);
  }
  MythosAbilities.startTurn(state, state.currentPlayer);
  if (!BasicCards.draw(state.basicCards[state.currentPlayer - 1])) {
    finishGame(state.currentPlayer === 1 ? 2 : 1, `Player ${state.currentPlayer} could not draw a card.`);
    return;
  }
  basicDrawn = { player: state.currentPlayer, index: state.basicCards[state.currentPlayer - 1].hand.length - 1 };
  selectedBasicCard = null;
  setBasicStatus("Drag a card to the battlefield, or select a card and choose a target. Unsupported card effects cannot be played yet.");
  for (const name of MythosCombat.startTurn(state, state.currentPlayer)) addLog(`${name} heals with Sun Bathe.`);
  for (const line of BasicCards.startTurnAbilities(state, state.currentPlayer)) addLog(line);
  if (state.gameOver) {
    finishGame(state.winner, state.message.replace(/^Player \d wins\.\s*/, ""));
    return;
  }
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
  state.hasMoved = false;
  state.recentDeployments = [];
  state.reachable = new Map();
  elements.round.textContent = String(state.round).padStart(2, "0");
  elements.promptText.textContent = `Player ${state.currentPlayer}, deploy from your hand or select a Mythos on the field.`;
  elements.cancel.hidden = true;
  elements.selectionState.textContent = "NO SELECTION";
  render();
  scheduleAI();
}

// Each match the AI favors defending, rushing the goal, or controlling mana.
function newAIMemory() {
  const styles = ["defensive", "aggressive", "mana"];
  return { front: null, stalled: 0, style: styles[Math.floor(Math.random() * styles.length)], usedCards: new Set(), chargeCooldown: 0, failures: 0 };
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
  if (!aiTurnActive() || state.reaction || elements.combatOverlay.open || combatMapTimer || combatDeferred) return;
  aiTimer = setTimeout(takeAITurn, 900 + MoveAnimation.remaining());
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
  if (!aiTurnActive() || state.reaction || state.summonChoice) return;
  const mine = state.units.filter((unit) => unit.player === 2 && unit.alive);
  const inPlay = mine.filter((unit) => unit.location && unit.id !== state.deployedUnitId);
  const goal = state.positions.goals[2];
  const canMove = !state.pendingAttackUnitId || isDeploymentChoice();
  const finisher = canMove && inPlay.find((unit) => {
    if (unit.stuck || state.recentDeployments.includes(unit.id)) return false;
    const option = collectReachable(unit).get(keyFor(goal.x, goal.y));
    return option && !option.occupant;
  });
  if (finisher) {
    moveUnit(finisher, goal.x, goal.y);
    return;
  }

  const hand = state.basicCards[1].hand;
  const bench = state.deployedUnitId ? [] : mine.filter((unit) => !unit.location && hand.includes(UnifiedCards.unitRef(unit.id)));
  const openSpawns = bench.length ? MythosObjectives.deploySpots(state, 2) : [];
  const home = state.positions.goals[1];
  const rushers = state.units.filter((unit) => unit.player === 1 && unit.alive && unit.location && MythosCombat.hexDistance(unit, home) <= MythosAI.reach(unit) + 2);
  const blocker = mine.find((unit) => unit.location && unit.x === home.x && unit.y === home.y);
  const defensive = aiMemory.style === "defensive";
  const defenders = inPlay.filter((unit) => aiTilt(unit) > 0);
  const wantBase = !blocker && (rushers.length > 0 || defensive || defenders.length > 0);
  const immediateGoalThreat = !blocker && rushers.some((unit) => MythosCombat.hexDistance(unit, home) <= MythosAI.reach(unit));
  let choice = MythosAI.turnAction(state, 2, aiMemory.usedCards, aiMemory.style);
  // Charging costs the whole turn, so leave a turn to advance between charges, and only
  // use it to stall when every available attack would be a losing trade.
  if (choice?.kind === "charge") {
    const outlook = MythosAI.attackOutlook(state, inPlay, collectReachable);
    if (aiMemory.chargeCooldown > 0 || outlook.favorable || !outlook.any) choice = null;
  }
  const chosenCard = choice?.type === "card" ? BasicCards.get(hand[choice.index], state) : null;
  const instantManaWin = chosenCard?.id === "mana-potion" && state.mana[1] - chosenCard.cost + 4 >= MythosObjectives.WIN_MANA;
  const abilityGoalWin = choice?.type === "ability" && choice.kind === "movement" && choice.x === goal.x && choice.y === goal.y;

  if (immediateGoalThreat && canMove && !instantManaWin && !abilityGoalWin) {
    const holder = [...inPlay].filter((unit) => {
      if (unit.stuck || state.recentDeployments.includes(unit.id)) return false;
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

  if (choice?.type === "card") {
    if (!BasicCards.play(state, 2, choice.index, choice.targetId)) {
      console.error("AI selected an invalid card action.", choice);
      showToast("AI selected an invalid card action.");
      return;
    }
    aiMemory.usedCards.add(chosenCard.id);
    addLog(chosenCard.type === "Spell" ? state.message : `Player 2 plays ${chosenCard.name}.`);
    MythosObjectives.updateControl(state);
    if (state.mana[1] >= MythosObjectives.WIN_MANA) {
      finishGame(2, `They reached ${MythosObjectives.WIN_MANA} mana.`);
      return;
    }
    render();
    scheduleReactionAI();
    if (!state.reaction) scheduleAI();
    return;
  }
  if (choice?.type === "ability") {
    const { type, ...action } = choice;
    if (action.kind === "charge") {
      const unit = state.units.find((item) => item.id === action.unitId);
      const ability = unit?.abilities.find((item) => item.name === action.name);
      aiMemory.chargeCooldown = 2;
      if (!unit || !MythosAbilities.charge(state, unit, ability)) return endTurn();
      addLog(`${unit.name} charges ${ability.name} and ends the turn.`);
      endTurn();
      return;
    }
    beginLocalReactionAction(action);
    return;
  }

  // Deploying must come before moving, so a Mythos in hand always goes out first.
  if (!state.pendingAttackUnitId && bench.length && openSpawns.length) {
    aiDeploy(aiPickBench(bench, defensive && !blocker), openSpawns);
    return;
  }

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
  aiShouldReinforce();
  const reinforce = bench.length > 0;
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

  // With a single Mythos left on the board and nothing to deploy, losing it loses the game.
  const onBoard = mine.filter((unit) => unit.location).length;
  const fragile = onBoard <= 1 && !(bench.length && openSpawns.length);
  const rivalsOnBoard = state.units.filter((unit) => unit.player === 1 && unit.alive && unit.location);
  const exposure = (spot) => rivalsOnBoard.filter((rival) => MythosCombat.hexDistance(rival, spot) <= MythosAI.reach(rival) + 1).length;
  const nearest = (spot) => rivalsOnBoard.length ? Math.min(...rivalsOnBoard.map((rival) => MythosCombat.hexDistance(rival, spot))) : 99;
  let retreat = null;
  let winning = null;
  let attack = null;
  let blockDeploy = null;
  let advance = null;
  for (const unit of movers) {
    const reachable = collectReachable(unit);
    for (const option of reachable.values()) {
      if (option.occupant || option.objective) {
        const picked = bestAITarget(unit, new Map([[0, option]]));
        if (picked && fragile && !option.objective && aiAttackScore(unit, picked) <= 0) continue;
        if (picked && (!attack || aiAttackScore(unit, picked) > aiAttackScore(attack.unit, attack.target))) attack = { unit, target: picked };
        continue;
      }
      if (option.x === goal.x && option.y === goal.y) winning = { unit, option };
      if (fragile) {
        const safety = nearest(option) - exposure(option) * 10;
        if (!retreat || safety > retreat.safety) retreat = { unit, option, safety };
        if (exposure(option) > 0) continue;
      }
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
  else if (blockDeploy && state.units.some((unit) => unit.player === 1 && unit.alive && unit.location)) moveUnit(blockDeploy.unit, blockDeploy.option.x, blockDeploy.option.y);
  else if (advance) moveUnit(advance.unit, advance.option.x, advance.option.y);
  else if (fragile && retreat && exposure(retreat.unit) > 0 && exposure(retreat.option) < exposure(retreat.unit)) moveUnit(retreat.unit, retreat.option.x, retreat.option.y);
  else endTurn();
  if (aiTurnActive() && state.pendingAttackUnitId) scheduleAI();
}

// Safety net: if the AI's turn stops progressing, nudge it, and as a last resort end its turn.
let aiWatch = { signature: "", ticks: 0 };
setInterval(() => {
  if (!aiTurnActive() || state.summonChoice || elements.combatOverlay.open || combatMapTimer || combatDeferred || MoveAnimation.remaining()) { aiWatch.ticks = 0; return; }
  const waitingOnHuman = state.reaction && (state.reaction.choice ? state.reaction.choice.player !== 2 : state.reaction.priority !== 2);
  if (waitingOnHuman) { aiWatch.ticks = 0; return; }
  const signature = JSON.stringify([state.moveCount, state.pendingAttackUnitId, state.mana, state.reaction?.stack.length, state.reaction?.passes, state.reaction?.priority,
    state.units.map((unit) => `${unit.x},${unit.y},${unit.health}`).join(";"), state.basicCards.map((zone) => zone.hand.length)]);
  if (signature !== aiWatch.signature) { aiWatch = { signature, ticks: 0 }; return; }
  aiWatch.ticks += 1;
  if (aiWatch.ticks === 2) {
    if (state.reaction) scheduleReactionAI();
    else scheduleAI();
  } else if (aiWatch.ticks >= 4) {
    aiWatch.ticks = 0;
    if (state.reaction) BasicCards.abandonChoice(state, true);
    if (!state.reaction) {
      addLog("The AI could not find a play and ends its turn.");
      endTurn();
    } else render();
  }
}, 2000);

function finishGame(player, message) {
  state.resultShown = true;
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
    team: state.units.filter((unit) => unit.alive && unit.location && (!winner || unit.player === winner)).map((unit) => ({ name: unit.name, image: unit.image, player: unit.player })),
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
    const side = player === 1 ? "one" : "two";
    document.querySelector(`#mini-${side}-mana`).textContent = state.mana[player - 1];
    document.querySelector(`#mini-${side}`).classList.toggle("is-current", state.currentPlayer === player && !state.gameOver);
  }
}

// Shows the compact scoreboard once the full match bar has scrolled out of view.
if ("IntersectionObserver" in window) {
  const miniScore = document.querySelector("#mini-score");
  const placeMiniScore = () => {
    const column = document.querySelector(".board-column").getBoundingClientRect();
    miniScore.style.setProperty("--mini-left", `${Math.max(8, column.left)}px`);
    miniScore.style.setProperty("--mini-right", `${Math.max(8, window.innerWidth - column.right)}px`);
  };
  new IntersectionObserver(([entry]) => {
    const above = !entry.isIntersecting && entry.boundingClientRect.top < 0;
    if (above) placeMiniScore();
    miniScore.classList.toggle("is-visible", above);
  }).observe(document.querySelector(".matchbar"));
  window.addEventListener("resize", placeMiniScore);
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
let combatDeferred = 0;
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
  if (MoveAnimation.remaining() && !duel.afterMove) {
    combatDeferred += 1;
    setTimeout(() => { combatDeferred -= 1; showCombatOverlay({ ...duel, afterMove: true }); }, MoveAnimation.remaining());
    return;
  }
  if (activeCombat || combatMapTimer) {
    combatQueue.push(duel);
    return;
  }
  activeCombat = duel;
  const plan = CombatPresentation.plan(duel);
  const terrain = state.map.biomes[duel.attackerPosition.y][duel.attackerPosition.x];
  elements.combatOverlay.style.backgroundImage = terrain && terrain !== "Ocean"
    ? `url("${artUrl("backgrounds", `${terrain}.png`)}")` : "none";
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
  pendingMovementAbility = null;
  pendingTargetedMana = null;
  pendingHeavySlam = null;
  if (isOwnAttackPhase()) {
    const unit = state.units.find((item) => item.id === state.pendingAttackUnitId);
    state.selectedId = unit?.id || null;
    state.reachable = unit ? collectAttackTargets(unit) : new Map();
    state.inspectedId = null;
    elements.promptText.textContent = attackPrompt();
    elements.cancel.hidden = true;
    render();
    return;
  }
  state.selectedId = null;
  state.inspectedId = null;
  state.reachable = new Map();
  elements.promptText.textContent = "Deploy a Mythos from your hand or select one on the board.";
  elements.cancel.hidden = true;
  elements.selectionState.textContent = "NO SELECTION";
  render();
}

elements.cancel.addEventListener("click", clearInspection);
elements.finishTurn.addEventListener("click", () => {
  if (state.gameOver || state.reaction || aiTurnActive()) return;
  if (window.onlineSession?.inRoom) window.onlineSession.finishTurn(state.pendingAttackUnitId);
  else endTurn();
});
document.querySelector("#close-inspector").addEventListener("click", clearInspection);
elements.moveInspected.addEventListener("click", () => selectUnit(getInspected()));

function readyLocalTeams() {
  if (localAI && localAITeam) {
    const team = window.onlineSession.getDeck(1);
    if (!team) {
      showToast("Build and save a complete deck for Player 1 first.");
      return false;
    }
    localAITeam = team;
  }
  if (!localTeams) return true;
  const teams = [window.onlineSession.getDeck(1), window.onlineSession.getDeck(2)];
  if (teams.some((team) => !team)) {
    showToast("Build and save a complete deck for both players first.");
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
    showToast("Enter a map seed like v7-1234abcd, v6-1234abcd, v5-1234abcd, v4-1234abcd, v3-1234abcd, v2-1234abcd, or 1234abcd.");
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
  const [updated, basicsUpdated] = await Promise.all([MythosData.refresh({ maxAge }), BasicCards.refresh({ maxAge })]);
  document.querySelector("#roster-status").textContent = MythosData.source === "unavailable"
    ? "The Mythos roster is unavailable. Connect to the sheet to play."
    : BasicCards.source === "unavailable"
      ? "The basic card catalog is unavailable. Connect to the sheet to play."
    : !UnifiedCards.canBuild()
      ? "Not enough live cards are available to build a legal deck."
      : MythosData.lastError || MythosData.source === "cache" || BasicCards.lastError || BasicCards.source === "cache"
        ? "Using the last loaded card catalogs; the sheet is unavailable."
        : "";
  return updated || basicsUpdated;
}
MythosData.onUpdate(() => {
  MythosData.repaintBiomes();
  syncMenuArt();
  commanderShowcase.sync();
  if (!hasStartedMatch && !window.onlineSession?.inRoom) startMap(state.map.seed);
});
BasicCards.onUpdate(() => {
  if (!hasStartedMatch && !window.onlineSession?.inRoom) startMap(state.map.seed);
});
MythosData.useCached();
BasicCards.useCached();
const firstRefresh = refreshMythosData();
setInterval(() => refreshMythosData(30000), 60000);

// Loading screen: stays until the page has loaded and a roster is available (saved or live). If the sheet can't be reached it says so and offers a retry.
(() => {
  const boot = document.querySelector("#boot-screen");
  if (!boot) return;
  const note = document.querySelector("#boot-note");
  const retry = document.querySelector("#boot-retry");
  const loaded = document.readyState === "complete" ? Promise.resolve() : new Promise((resolve) => addEventListener("load", resolve, { once: true }));
  const hasData = () => MythosData.source !== "unavailable" && BasicCards.source !== "unavailable";
  const slow = setTimeout(() => { if (note && !hasData() && retry.hidden) note.textContent = "Still loading. This can take a moment on a slow connection."; }, 4000);
  function finish() {
    clearTimeout(slow);
    boot.classList.add("is-done");
    setTimeout(() => boot.remove(), 500);
    // Hidden biome backdrops are large, so they download only after the menu is usable.
    (window.requestIdleCallback || setTimeout)(() => document.body.classList.add("backdrops-ready"));
  }
  async function attempt(pending) {
    retry.hidden = true;
    if (note) note.textContent = "Loading the realm…";
    await Promise.all([loaded, hasData() ? null : pending.catch(() => {})]);
    if (hasData()) return finish();
    const reason = [MythosData.lastError, BasicCards.lastError].find(Boolean);
    note.textContent = `Couldn't load the Mythos Realms sheet${reason ? ` (${reason.message || reason})` : ""}. Check your connection, then try again.`;
    retry.hidden = false;
  }
  retry.addEventListener("click", () => attempt(refreshMythosData()));
  attempt(firstRefresh);
})();

window.__debugBoard = () => {
  console.table(Array.from({ length: SIZE }, (_, y) =>
    Object.fromEntries(Array.from({ length: SIZE }, (_, x) => [String(x), state.board[y][x] ?? "-"]))
  ));
};
