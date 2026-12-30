const PROFILE_KEY = "mythos.profile.v1";
const SESSION_KEY = "mythos.roomSession.v1";
const profilePanel = document.querySelector("#profile-panel");
const lobbyPanel = document.querySelector("#lobby-panel");
const profileName = document.querySelector("#profile-name");
const avatarOptions = document.querySelector("#avatar-options");
const lobbyStatus = document.querySelector("#lobby-status");
const lobbyEntry = document.querySelector("#lobby-entry");
const lobbyRoom = document.querySelector("#lobby-room");
const roomPlayers = document.querySelector("#room-players");
const startRoom = document.querySelector("#start-room");
let profile = loadProfile();
let selectedAvatar = profile.avatar;
let connection = null;
let returnToLobby = false;
let reconnectTimer = null;
let reconnectAttempts = 0;
let syncTimer = null;
let resumeTicket = loadRoomSession();

function loadRoomSession() {
  try {
    const saved = JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
    if (saved && /^[A-Z2-9]{6}$/.test(saved.code) && /^[0-9a-f]{64}$/.test(saved.token)) return saved;
  } catch {}
  return null;
}

function saveRoomSession(ticket) {
  resumeTicket = ticket;
  try { localStorage.setItem(SESSION_KEY, JSON.stringify(ticket)); } catch {}
}

function clearRoomSession() {
  resumeTicket = null;
  clearTimeout(reconnectTimer);
  reconnectTimer = null;
  clearTimeout(syncTimer);
  syncTimer = null;
  try { localStorage.removeItem(SESSION_KEY); } catch {}
}

function avatarPath(index) {
  return artUrl("characters", CHARACTER_FILES[index]);
}

function renderMenuProfile() {
  const badge = document.querySelector("#menu-profile-badge");
  badge.hidden = !profile.name;
  if (!profile.name) return;
  badge.setAttribute("aria-label", `Edit profile: ${profile.name}`);
  badge.title = `Edit profile: ${profile.name}`;
  document.querySelector("#menu-profile-name").textContent = profile.name;
  document.querySelector("#menu-profile-image").src = avatarPath(profile.avatar);
}

function loadProfile() {
  try {
    const saved = JSON.parse(localStorage.getItem(PROFILE_KEY) || "null");
    if (saved && typeof saved.name === "string" && saved.name.trim().length <= 24 && Number.isInteger(saved.avatar) && saved.avatar >= 0 && saved.avatar < CHARACTER_FILES.length) return { name: saved.name.trim(), avatar: saved.avatar, teams: saved.teams || {}, basicDecks: saved.basicDecks || {}, decks: saved.decks || {}, slots: Array.isArray(saved.slots) ? saved.slots : [], active: saved.active || {} };
  } catch {}
  return { name: "", avatar: 0, teams: {}, basicDecks: {}, decks: {}, slots: [], active: {} };
}

function renderAvatars() {
  avatarOptions.replaceChildren();
  CHARACTER_FILES.forEach((file, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "avatar-option";
    button.setAttribute("aria-label", `Character ${index + 1}`);
    button.setAttribute("aria-pressed", String(index === selectedAvatar));
    const image = document.createElement("img");
    image.src = avatarPath(index);
    image.alt = "";
    button.append(image);
    button.addEventListener("click", () => { selectedAvatar = index; renderAvatars(); avatarOptions.children[index].focus(); });
    avatarOptions.append(button);
  });
}

function setPlayerSlot(player, details) {
  const suffix = player === 1 ? "one" : "two";
  const marker = document.querySelector(`#player-${suffix}-avatar`);
  document.querySelector(`#player-${suffix}-name`).textContent = details?.name || `PLAYER ${player === 1 ? "ONE" : "TWO"}`;
  marker.replaceChildren();
  if (details) {
    const image = document.createElement("img");
    image.src = avatarPath(details.avatar);
    image.alt = "";
    marker.append(image);
  } else {
    marker.textContent = player === 1 ? "I" : "II";
  }
}

function localSlots() {
  setPlayerSlot(1, profile.name ? profile : null);
  setPlayerSlot(2, null);
}

function openProfile() {
  profileName.value = profile.name;
  profileName.setCustomValidity("");
  selectedAvatar = profile.avatar;
  renderAvatars();
  if (!profilePanel.open) profilePanel.showModal();
}

document.querySelector("#open-profile").addEventListener("click", openProfile);
document.querySelector("#menu-profile-badge").addEventListener("click", openProfile);
document.querySelector("#close-profile").addEventListener("click", () => { returnToLobby = false; profilePanel.close(); });
profilePanel.addEventListener("cancel", () => { returnToLobby = false; });
document.querySelector("#profile-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const name = profileName.value.trim();
  if (!name || name.length > 20) {
    profileName.setCustomValidity("Enter a player name of at most 20 characters.");
    profileName.reportValidity();
    return;
  }
  const updated = { ...profile, name, avatar: selectedAvatar };
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(updated));
  } catch {
    showToast("Could not save your profile in this browser.");
    return;
  }
  profile = updated;
  renderMenuProfile();
  if (!onlineSession.inRoom) localSlots();
  profilePanel.close();
  if (returnToLobby) {
    returnToLobby = false;
    lobbyStatus.textContent = "Profile saved. Create or join a room.";
    lobbyPanel.showModal();
  } else {
    showToast(onlineSession.inRoom ? "Profile saved for your next room." : "Profile saved.");
  }
});
profileName.addEventListener("input", () => profileName.setCustomValidity(""));

const onlineSession = {
  inRoom: false,
  playing: false,
  player: 0,
  pending: false,
  pendingBasicCard: false,
  hasSnapshot: false,
  matchId: null,
  lastDuel: "",
  lastSnapshot: "",
  lastResultMatchId: null,
  reconnecting: false,
  connected: [false, false],
  mode: "random",
  teamReady: [false, false],
  pendingTeamSync: false,
  getDeck(player) {
    let deck = profile.decks?.[player];
    if (deck == null && (profile.teams?.[player] || profile.basicDecks?.[player])) {
      try {
        const team = profile.teams?.[player];
        const basics = profile.basicDecks?.[player];
        if ((team != null && (!Array.isArray(team) || team.some((member) => !member || typeof member.mythosId !== "string")))
          || (basics != null && (!Array.isArray(basics) || basics.some((id) => typeof id !== "string")))) {
          throw new Error("The old saved team or basic deck has an invalid format.");
        }
        deck = UnifiedCards.migrate(team, basics);
        const oldRefs = [
          ...(team || []).map((member) => UnifiedCards.mythosRef(member.mythosId)),
          ...(basics || []).map(UnifiedCards.basicRef),
        ];
        if (!this.saveDeck(player, deck)) return null;
        if (oldRefs.some((ref) => oldRefs.filter((item) => item === ref).length > deck.filter((item) => item === ref).length)) {
          showToast("Some old cards could not be migrated. Review your saved deck.");
        }
      } catch (error) {
        console.error("Could not migrate the saved deck.", error);
        showToast("Could not migrate the saved deck. Review your cards.");
        return null;
      }
    }
    if (deck != null && !UnifiedCards.validDeck(deck) && UnifiedCards.validDraft(deck)) {
      try {
        const filled = UnifiedCards.fill(deck);
        if (this.saveDeck(player, filled)) {
          deck = filled;
          showToast(`Player ${player}'s deck was extended to ${UnifiedCards.deckSize} cards. Review it in the deck builder.`);
        }
      } catch (error) {
        console.error("Could not extend the saved deck.", error);
      }
    }
    if (deck != null && !UnifiedCards.validDeck(deck)) {
      showToast(`Player ${player}'s saved deck is invalid. Review it in the deck builder.`);
      return null;
    }
    if (deck == null && !profile.teams?.[player] && !profile.basicDecks?.[player]) deck = UnifiedCards.starterDeck();
    return deck ? deck.slice() : null;
  },
  deckSlotCount: 4,
  getSlot(slot) {
    const deck = profile.slots?.[slot];
    return Array.isArray(deck) ? deck.slice() : null;
  },
  activeSlot(player) {
    const slot = profile.active?.[player];
    return Number.isInteger(slot) && slot >= 0 && slot < 4 ? slot : 0;
  },
  activateSlot(player, slot) {
    const deck = this.getSlot(slot);
    if (!deck || !UnifiedCards.validDeck(deck)) return false;
    return this.saveDeck(player, deck, slot);
  },
  getDeckDraft(player) {
    const valid = this.getDeck(player);
    if (valid) return valid;
    const deck = profile.decks?.[player];
    return Array.isArray(deck) ? deck.slice() : null;
  },
  saveDeck(player, deck, slot = this.activeSlot(player)) {
    if (!UnifiedCards.validDeck(deck)) return false;
    const slots = Array.from({ length: 4 }, (_, index) => profile.slots?.[index] || null);
    slots[slot] = deck.slice();
    const updated = { ...profile, decks: { ...profile.decks, [player]: deck.slice() }, slots, active: { ...profile.active, [player]: slot } };
    try {
      localStorage.setItem(PROFILE_KEY, JSON.stringify(updated));
    } catch {
      showToast("Could not save your deck in this browser.");
      return false;
    }
    profile = updated;
    if (player === 1 && this.inRoom) {
      this.pendingTeamSync = true;
      syncSavedTeam(!this.playing || state.gameOver);
    }
    return true;
  },
  getDraft(player) {
    const team = profile.teams?.[player];
    return MythosData.validDraft(team) ? team : null;
  },
  getTeam(player) {
    const team = this.getDraft(player);
    return MythosData.validTeam(team) ? team : null;
  },
  getBasicDeck(player) {
    const deck = profile.basicDecks?.[player];
    return BasicCards.validDeck(deck) ? deck.slice() : null;
  },
  basicDeckInvalid(player) {
    const deck = profile.basicDecks?.[player];
    return deck != null && !BasicCards.validDeck(deck);
  },
  saveBasicDeck(player, deck) {
    if (!BasicCards.validDeck(deck)) return false;
    const updated = { ...profile, basicDecks: { ...profile.basicDecks, [player]: deck.slice() } };
    try {
      localStorage.setItem(PROFILE_KEY, JSON.stringify(updated));
    } catch {
      showToast("Could not save your basic deck in this browser.");
      return false;
    }
    profile = updated;
    if (player === 1 && this.inRoom) {
      this.pendingTeamSync = true;
      syncSavedTeam(!this.playing || state.gameOver);
    }
    return true;
  },
  teamInvalid(player) {
    const team = profile.teams?.[player];
    return team != null && !MythosData.validDraft(team);
  },
  saveTeam(player, team) {
    if (!MythosData.validDraft(team)) return false;
    const updated = { ...profile, teams: { ...profile.teams, [player]: team } };
    try {
      localStorage.setItem(PROFILE_KEY, JSON.stringify(updated));
    } catch {
      showToast("Could not save your team in this browser.");
      return false;
    }
    profile = updated;
    if (player === 1 && this.inRoom) {
      this.pendingTeamSync = true;
      syncSavedTeam(!this.playing || state.gameOver);
    }
    return true;
  },
  canControl(player) {
    return this.canRespond(player) && state.currentPlayer === player && !state.reaction;
  },
  canRespond(player) {
    return this.inRoom && this.playing && this.hasSnapshot && !this.reconnecting && this.connected.every(Boolean) && connection?.readyState === WebSocket.OPEN && !this.pending && this.player === player && !state.gameOver;
  },
  performAction(unitId, x, y, attackMode, ability) {
    if (!this.canControl(state.currentPlayer) || !connection || connection.readyState !== WebSocket.OPEN) return showToast("Wait for your turn or reconnect.");
    this.pending = true;
    connection.send(JSON.stringify({ type: "action", unitId, x, y, attackMode, ability }));
  },
  useActionAbility(unitId, actionAbility, targetId, x, y) {
    if (!this.canControl(state.currentPlayer) || !connection || connection.readyState !== WebSocket.OPEN) return showToast("Wait for your turn or reconnect.");
    this.pending = true;
    connection.send(JSON.stringify({ type: "action", unitId, actionAbility, targetId, x, y }));
  },
  chargeAbility(unitId, chargeAbility) {
    if (!this.canControl(state.currentPlayer) || !connection || connection.readyState !== WebSocket.OPEN) return showToast("Wait for your turn or reconnect.");
    this.pending = true;
    connection.send(JSON.stringify({ type: "action", unitId, chargeAbility }));
  },
  useManaAbility(unitId, manaAbility, targetId, x, y, choiceId) {
    if (!this.canControl(state.currentPlayer) || !connection || connection.readyState !== WebSocket.OPEN) return showToast("Wait for your turn or reconnect.");
    this.pending = true;
    connection.send(JSON.stringify({ type: "action", unitId, manaAbility, targetId, x, y, choiceId }));
  },
  finishTurn(unitId) {
    if (!this.canControl(state.currentPlayer) || !connection || connection.readyState !== WebSocket.OPEN) return showToast("Wait for your turn or reconnect.");
    this.pending = true;
    connection.send(JSON.stringify({ type: "action", unitId, endTurn: true }));
  },
  playBasicCard(handIndex, targetId) {
    if (!this.canRespond(this.player) || !connection || connection.readyState !== WebSocket.OPEN) return showToast("Wait for your turn or reconnect.");
    this.pending = true;
    this.pendingBasicCard = true;
    connection.send(JSON.stringify({ type: "basic-card", handIndex, targetId }));
  },
  passSpell() {
    if (!this.canRespond(this.player)) return showToast("Wait for the connection.");
    this.pending = true;
    connection.send(JSON.stringify({ type: "spell-pass" }));
  },
  summon(from, x, y) {
    if (!this.canRespond(this.player)) return showToast("Wait for the connection.");
    this.pending = true;
    connection.send(JSON.stringify({ type: "summon", from, x, y }));
  },
  claw(unitId, entryId) {
    if (!this.canRespond(this.player)) return showToast("Wait for the connection.");
    this.pending = true;
    connection.send(JSON.stringify({ type: "claw", unitId, entryId }));
  },
  chooseSpell(choice) {
    if (!this.canRespond(this.player)) return showToast("Wait for the connection.");
    this.pending = true;
    connection.send(JSON.stringify({ type: "spell-choice", choice }));
  },
};
window.onlineSession = onlineSession;

function syncSavedTeam(allowed) {
  if (!allowed || !onlineSession.pendingTeamSync || connection?.readyState !== WebSocket.OPEN) return;
  connection.send(JSON.stringify({ type: "team", deck: onlineSession.getDeck(1) }));
  onlineSession.pendingTeamSync = false;
}

function updateRoom(message) {
  const wasPlaying = onlineSession.playing;
  onlineSession.playing = message.playing;
  onlineSession.connected = message.connected;
  onlineSession.mode = message.mode;
  onlineSession.teamReady = message.teamReady;
  onlineSession.reconnecting = false;
  document.querySelector("#room-code").textContent = message.code;
  document.querySelector("#room-mode-status").textContent = message.mode === "custom" ? "Saved decks: both players must save a deck." : "Random decks";
  lobbyEntry.hidden = true;
  lobbyRoom.hidden = false;
  roomPlayers.replaceChildren();
  message.players.forEach((player, index) => {
    setPlayerSlot(index + 1, player);
    const row = document.createElement("div");
    row.className = "room-player";
    if (player) {
      const image = document.createElement("img");
      image.src = avatarPath(player.avatar);
      image.alt = "";
      row.append(image);
    } else {
      const placeholder = document.createElement("span");
      placeholder.className = "room-player-placeholder";
      row.append(placeholder);
    }
    const name = document.createElement("strong");
    name.textContent = player ? `${player.name}${index + 1 === onlineSession.player ? " (you)" : ""}${message.connected[index] ? "" : " (disconnected)"}${message.mode === "custom" ? message.teamReady[index] ? " · deck ready" : " · deck needed" : ""}` : "Waiting for Player Two";
    row.append(name);
    roomPlayers.append(row);
  });
  startRoom.hidden = onlineSession.player !== 1;
  startRoom.disabled = !message.connected.every(Boolean) || (message.mode === "custom" && !message.teamReady.every(Boolean)) || (message.playing && !state.gameOver);
  startRoom.textContent = message.playing && state.gameOver ? "Rematch" : "Start match";
  lobbyStatus.textContent = message.players.some((player, index) => player && !message.connected[index]) ? "A player disconnected. Waiting for them to reconnect." : message.playing ? "Match in progress" : message.mode === "custom" && message.players.some((player, index) => player && !message.teamReady[index]) ? "Both players need a complete saved deck." : message.players[1] ? "Both players are ready" : "Waiting for another player";
  if (wasPlaying && !message.playing) {
    onlineSession.hasSnapshot = false;
    onlineSession.pending = false;
    startMap(state.map.seed);
    showMainMenu();
    document.querySelector("#resume-match").hidden = true;
    if (!lobbyPanel.open && !profilePanel.open && !elements.squadPanel.open) lobbyPanel.showModal();
  }
  if (message.playing) restorePendingAttack();
  syncSavedTeam(!message.playing);
  if (!message.playing) elements.promptText.textContent = "Waiting in the online lobby.";
  else if (!message.connected.every(Boolean)) elements.promptText.textContent = "Opponent disconnected. Waiting for them to reconnect.";
  else if (onlineSession.hasSnapshot && !state.gameOver) elements.promptText.textContent = state.pendingAttackUnitId && state.currentPlayer === onlineSession.player ? attackPrompt() : state.currentPlayer === onlineSession.player ? "Your turn. Choose a Mythos." : "Waiting for your opponent.";
  render();
}

function restorePendingAttack() {
  if (!state.pendingAttackUnitId || !onlineSession.hasSnapshot || !onlineSession.canControl(state.currentPlayer)) return;
  const unit = state.units.find((candidate) => candidate.id === state.pendingAttackUnitId);
  if (!unit) return;
  state.selectedId = unit.id;
  state.reachable = collectAttackTargets(unit);
}

function applyGame(game) {
  const newMatch = !onlineSession.hasSnapshot || onlineSession.matchId !== game.id || state.map.seed !== game.seed;
  const previousZone = !newMatch ? state.basicCards[onlineSession.player - 1] : null;
  const nextZone = game.basicCards[onlineSession.player - 1];
  if (previousZone?.hand && nextZone?.hand && nextZone.deckCount < previousZone.deckCount && nextZone.hand.length > previousZone.hand.length) {
    basicDrawn = { player: onlineSession.player, index: nextZone.hand.length - 1 };
  }
  if (onlineSession.hasSnapshot && state.currentPlayer !== game.currentPlayer) {
    selectedBasicCard = null;
    setBasicStatus("Drag a card to the battlefield, or select a card and choose a target. Unsupported card effects cannot be played yet.");
  }
  onlineSession.playing = true;
  onlineSession.pending = false;
  onlineSession.pendingBasicCard = false;
  const snapshot = JSON.stringify(game);
  if (onlineSession.hasSnapshot && onlineSession.lastSnapshot === snapshot) {
    restorePendingAttack();
    if (!game.gameOver) elements.promptText.textContent = onlineSession.connected.every(Boolean) ? (state.pendingAttackUnitId && game.currentPlayer === onlineSession.player ? attackPrompt() : game.currentPlayer === onlineSession.player ? "Your turn. Choose a Mythos." : "Waiting for your opponent.") : "Opponent disconnected. Waiting for them to reconnect.";
    render();
    return;
  }
  if (!onlineSession.hasSnapshot || onlineSession.matchId !== game.id || state.map.seed !== game.seed) {
    startMap(game.seed);
    showGameView();
    onlineSession.lastDuel = "";
    onlineSession.hasSnapshot = true;
    onlineSession.matchId = game.id;
  }
  onlineSession.lastSnapshot = snapshot;
  pendingMovementAbility = null;
  pendingTargetedMana = null;
  pendingHeavySlam = null;
  state.board = game.board;
  state.units = game.units;
  state.currentPlayer = game.currentPlayer;
  state.round = game.round;
  state.gameOver = game.gameOver;
  state.lastMove = game.lastMove;
  state.objectives = game.objectives;
  state.mana = game.mana;
  state.movementBoosts = game.movementBoosts;
  state.reaction = game.reaction;
  state.recentDeployments = game.recentDeployments || [];
  state.basicCards = game.basicCards;
  state.basicCardCatalog = game.basicCardCatalog;
  state.cardEvents = game.cardEvents || [];
  state.summonerUsed = game.summonerUsed || [false, false];
  state.spellDiscount = game.spellDiscount || [false, false];
  if (newMatch) cardEventCursor = state.cardEvents.at(-1)?.id || 0;
  if (newMatch && nextZone?.hand?.length) basicDrawn = { player: onlineSession.player, index: nextZone.hand.length - 1 };
  if (game.message.startsWith(`Player ${onlineSession.player} plays `)) {
    setBasicStatus(game.message);
  }
  state.pendingAttackUnitId = game.pendingAttackUnitId || null;
  state.deployedUnitId = game.deployedUnitId || null;
  state.hasMoved = Boolean(game.hasMoved);
  state.selectedId = null;
  state.inspectedId = null;
  state.reachable = new Map();
  if (state.pendingAttackUnitId && game.currentPlayer === onlineSession.player && onlineSession.connected.every(Boolean) && !game.gameOver) {
    const unit = state.units.find((candidate) => candidate.id === state.pendingAttackUnitId);
    if (unit) {
      state.selectedId = unit.id;
      state.inspectedId = unit.id;
      state.reachable = collectAttackTargets(unit);
    }
  }
  elements.round.textContent = String(game.round).padStart(2, "0");
  elements.cancel.hidden = true;
  elements.selectionState.textContent = game.gameOver ? "GAME OVER" : "NO SELECTION";
  elements.promptText.textContent = game.gameOver ? game.message : !onlineSession.connected.every(Boolean) ? "Opponent disconnected. Waiting for them to reconnect." : state.selectedId && state.pendingAttackUnitId ? attackPrompt() : game.currentPlayer === onlineSession.player ? "Your turn. Choose a Mythos." : "Waiting for your opponent.";
  const duel = JSON.stringify(game.lastDuel);
  if (game.lastDuel && duel !== onlineSession.lastDuel) {
    const result = game.lastDuel;
    setDuelDisplay(result);
    showCombatOverlay(result);
  }
  onlineSession.lastDuel = duel;
  addLog(game.message);
  render();
  if (state.selectedId && state.pendingAttackUnitId) renderLegend(getSelected());
  if (game.gameOver && onlineSession.player === 1) {
    startRoom.disabled = !onlineSession.connected.every(Boolean) || (onlineSession.mode === "custom" && !onlineSession.teamReady.every(Boolean));
    startRoom.textContent = "Rematch";
    lobbyStatus.textContent = "Match ended";
  }
  if (game.gameOver) syncSavedTeam(true);
  if (lobbyPanel.open && !game.gameOver) lobbyPanel.close();
  if (game.gameOver && onlineSession.lastResultMatchId !== game.id) {
    if (game.winner === 1 || game.winner === 2 || game.winner === null) {
      onlineSession.lastResultMatchId = game.id;
      queueMatchResult(game.winner, game.message);
    } else {
      console.error("The completed match is missing its winner.", game.id);
    }
  }
}

function resetConnection(message) {
  const wasInRoom = onlineSession.inRoom;
  onlineSession.inRoom = false;
  onlineSession.playing = false;
  onlineSession.player = 0;
  onlineSession.pending = false;
  onlineSession.pendingBasicCard = false;
  onlineSession.hasSnapshot = false;
  onlineSession.matchId = null;
  onlineSession.lastSnapshot = "";
  onlineSession.reconnecting = false;
  onlineSession.connected = [false, false];
  onlineSession.pendingTeamSync = false;
  lobbyEntry.hidden = false;
  lobbyRoom.hidden = true;
  lobbyStatus.textContent = message || "Not connected";
  localSlots();
  if (wasInRoom) {
    if (localTeams && (!onlineSession.getDeck(1) || !onlineSession.getDeck(2))) {
      localTeams = null;
      showToast("Saved local decks are incomplete. Switched to random local play.");
    }
    startMap(state.map.seed);
    document.querySelector("#match-lobby").hidden = true;
    document.querySelector("#resume-match").hidden = true;
    showMainMenu();
  }
}

function scheduleReconnect(immediate = false) {
  if (!resumeTicket || reconnectTimer || connection) return;
  onlineSession.inRoom = true;
  onlineSession.reconnecting = true;
  onlineSession.pending = false;
  onlineSession.pendingBasicCard = false;
  onlineSession.connected = [false, false];
  lobbyEntry.hidden = true;
  lobbyRoom.hidden = false;
  document.querySelector("#room-code").textContent = resumeTicket.code;
  startRoom.hidden = true;
  startRoom.disabled = true;
  lobbyStatus.textContent = "Connection lost. Reconnecting...";
  elements.promptText.textContent = "Connection lost. Reconnecting...";
  render();
  const delay = immediate ? 0 : Math.min(15000, 1000 * 2 ** Math.min(reconnectAttempts, 4));
  reconnectAttempts += 1;
  reconnectTimer = setTimeout(() => { reconnectTimer = null; connectToRoom("resume"); }, delay);
}

function connectToRoom(type, code = "") {
  if (type !== "resume" && !profile.name) {
    if (lobbyPanel.open) lobbyPanel.close();
    returnToLobby = true;
    openProfile();
    return;
  }
  if (type === "create" && document.querySelector("#room-mode").value === "custom" && !onlineSession.getDeck(1)) {
    lobbyStatus.textContent = "Build and save a complete deck before creating a saved-deck room.";
    showToast(lobbyStatus.textContent);
    return;
  }
  if (location.protocol !== "http:" && location.protocol !== "https:") {
    lobbyStatus.textContent = "Online play requires the Mythos server.";
    return;
  }
  if (connection) return;
  lobbyStatus.textContent = type === "resume" ? "Reconnecting..." : "Connecting...";
  const socket = new WebSocket(`${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}`);
  connection = socket;
  const connectTimer = setTimeout(() => { if (socket.readyState === WebSocket.CONNECTING) socket.close(); }, 10000);
  socket.addEventListener("open", () => {
    clearTimeout(connectTimer);
    socket.send(JSON.stringify(type === "resume" ? { type, ...resumeTicket } : { type, code, profile: { name: profile.name, avatar: profile.avatar }, deck: onlineSession.getDeck(1), mode: document.querySelector("#room-mode").value }));
  });
  socket.addEventListener("message", (event) => {
    clearTimeout(syncTimer);
    syncTimer = null;
    let message;
    try { message = JSON.parse(event.data); } catch { return; }
    if (message.type === "joined") {
      onlineSession.inRoom = true;
      onlineSession.player = message.player;
      onlineSession.reconnecting = false;
      reconnectAttempts = 0;
      saveRoomSession({ code: message.code, token: message.token });
      if (type === "resume") onlineSession.pendingTeamSync = true;
    } else if (message.type === "room") {
      updateRoom(message);
    } else if (message.type === "game") {
      applyGame(message.game);
    } else if (message.type === "notice") {
      lobbyStatus.textContent = message.message;
      showToast(message.message);
    } else if (message.type === "error") {
      if (onlineSession.pendingBasicCard) setBasicStatus(message.message);
      onlineSession.pending = false;
      onlineSession.pendingBasicCard = false;
      lobbyStatus.textContent = message.message;
      showToast(message.message);
      if (!onlineSession.inRoom) { connection = null; socket.close(); }
      else render();
    } else if (message.type === "closed" || message.type === "resume_failed") {
      clearRoomSession();
      connection = null;
      socket.close();
      resetConnection(message.message);
      showToast(message.message);
    }
  });
  socket.addEventListener("close", (event) => {
    clearTimeout(connectTimer);
    if (connection !== socket) return;
    connection = null;
    clearTimeout(syncTimer);
    syncTimer = null;
    if (event.code === 4001) {
      resumeTicket = null;
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
      resetConnection("This seat was reconnected in another tab.");
      showToast("This seat was reconnected in another tab.");
    } else if (resumeTicket) {
      scheduleReconnect();
    } else {
      resetConnection("Connection lost. Join or create a room again.");
      showToast("Connection to the lobby was lost.");
    }
  });
  socket.addEventListener("error", () => { lobbyStatus.textContent = "Unable to connect to the server."; });
}

document.querySelector("#open-lobby").addEventListener("click", () => { if (!lobbyPanel.open) lobbyPanel.showModal(); });
document.querySelector("#lobby-team").addEventListener("click", () => { lobbyPanel.close(); document.querySelector("#open-teams").click(); });
document.querySelector("#lobby-build-team").addEventListener("click", () => { lobbyPanel.close(); document.querySelector("#open-teams").click(); });
document.querySelector("#close-lobby").addEventListener("click", () => lobbyPanel.close());
document.querySelector("#create-room").addEventListener("click", () => connectToRoom("create"));
document.querySelector("#join-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const code = document.querySelector("#room-code-input").value.trim().toUpperCase();
  if (!/^[A-Z2-9]{6}$/.test(code)) { lobbyStatus.textContent = "Enter a valid six-character room code."; return; }
  connectToRoom("join", code);
});
startRoom.addEventListener("click", () => {
  if (connection?.readyState === WebSocket.OPEN) connection.send(JSON.stringify({ type: "start", seed: state.map.seed }));
});
document.querySelector("#leave-room").addEventListener("click", () => {
  clearRoomSession();
  if (connection) {
    if (connection.readyState === WebSocket.OPEN) connection.send(JSON.stringify({ type: "leave" }));
    const socket = connection;
    connection = null;
    socket.close();
  }
  resetConnection("You left the room.");
});

renderMenuProfile();
localSlots();
if (resumeTicket && (location.protocol === "http:" || location.protocol === "https:")) scheduleReconnect(true);

function checkRoomConnection() {
  if (!resumeTicket) return;
  if (connection?.readyState === WebSocket.OPEN && onlineSession.inRoom) {
    connection.send(JSON.stringify({ type: "sync" }));
    clearTimeout(syncTimer);
    const socket = connection;
    syncTimer = setTimeout(() => { if (connection === socket) socket.close(); }, 5000);
  } else if (!connection) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
    scheduleReconnect(true);
  }
}

window.addEventListener("online", checkRoomConnection);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") checkRoomConnection(); });