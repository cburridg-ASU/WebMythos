const PROFILE_KEY = "mythos.profile.v1";
const CHARACTER_FILES = [
  "Screenshot 2026-12-09 143330.png", "Screenshot 2026-12-09 143411.png",
  "Screenshot 2026-12-09 143442.png", "Screenshot 2026-12-09 143512.png",
  "Screenshot 2026-12-09 143536.png", "Screenshot 2026-12-09 143607.png",
  "Screenshot 2026-12-09 143634.png",
];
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

function avatarPath(index) {
  return `assets/characters/${CHARACTER_FILES[index]}`;
}

function loadProfile() {
  try {
    const saved = JSON.parse(localStorage.getItem(PROFILE_KEY) || "null");
    if (saved && typeof saved.name === "string" && saved.name.trim().length <= 24 && Number.isInteger(saved.avatar) && saved.avatar >= 0 && saved.avatar < CHARACTER_FILES.length) return { name: saved.name.trim(), avatar: saved.avatar };
  } catch {}
  return { name: "", avatar: 0 };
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
document.querySelector("#close-profile").addEventListener("click", () => { returnToLobby = false; profilePanel.close(); });
profilePanel.addEventListener("cancel", () => { returnToLobby = false; });
document.querySelector("#profile-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const name = profileName.value.trim();
  if (!name || name.length > 24) {
    profileName.setCustomValidity("Enter a player name.");
    profileName.reportValidity();
    return;
  }
  const updated = { name, avatar: selectedAvatar };
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(updated));
  } catch {
    showToast("Could not save your profile in this browser.");
    return;
  }
  profile = updated;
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
  hasSnapshot: false,
  matchId: null,
  lastDuel: "",
  canControl(player) {
    return this.inRoom && this.playing && this.hasSnapshot && !this.pending && this.player === player && state.currentPlayer === player && !state.gameOver;
  },
  performAction(unitId, x, y) {
    if (!this.canControl(state.currentPlayer) || !connection || connection.readyState !== WebSocket.OPEN) return showToast("Wait for your turn or reconnect.");
    this.pending = true;
    connection.send(JSON.stringify({ type: "action", unitId, x, y }));
  },
};
window.onlineSession = onlineSession;

function updateRoom(message) {
  const wasPlaying = onlineSession.playing;
  onlineSession.playing = message.playing;
  document.querySelector("#room-code").textContent = message.code;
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
    name.textContent = player ? `${player.name}${index + 1 === onlineSession.player ? " (you)" : ""}` : "Waiting for Player Two";
    row.append(name);
    roomPlayers.append(row);
  });
  startRoom.hidden = onlineSession.player !== 1;
  startRoom.disabled = !message.players[1] || message.playing;
  startRoom.textContent = "Start match";
  lobbyStatus.textContent = message.playing ? "Match in progress" : message.players[1] ? "Both players are ready" : "Waiting for another player";
  if (wasPlaying && !message.playing) {
    onlineSession.hasSnapshot = false;
    onlineSession.pending = false;
    startMap(state.map.seed);
    if (!lobbyPanel.open && !profilePanel.open && !elements.squadPanel.open) lobbyPanel.showModal();
  }
  if (!message.playing) elements.promptText.textContent = "Waiting in the online lobby.";
  render();
}

function applyGame(game) {
  onlineSession.playing = true;
  onlineSession.pending = false;
  if (!onlineSession.hasSnapshot || onlineSession.matchId !== game.id || state.map.seed !== game.seed) {
    startMap(game.seed);
    onlineSession.lastDuel = "";
    onlineSession.hasSnapshot = true;
    onlineSession.matchId = game.id;
  }
  state.board = game.board;
  state.units = game.units;
  state.currentPlayer = game.currentPlayer;
  state.round = game.round;
  state.gameOver = game.gameOver;
  state.lastMove = game.lastMove;
  state.selectedId = null;
  state.inspectedId = null;
  state.reachable = new Map();
  elements.round.textContent = String(game.round).padStart(2, "0");
  elements.cancel.hidden = true;
  elements.selectionState.textContent = game.gameOver ? "GAME OVER" : "NO SELECTION";
  elements.promptText.textContent = game.gameOver ? game.message : game.currentPlayer === onlineSession.player ? "Your turn. Choose a monster." : "Waiting for your opponent.";
  const duel = JSON.stringify(game.lastDuel);
  if (game.lastDuel && duel !== onlineSession.lastDuel) {
    const result = game.lastDuel;
    setDuelDisplay(result.attacker, result.defender, result.attackerName, result.defenderName, result.result);
  }
  onlineSession.lastDuel = duel;
  addLog(game.message);
  render();
  if (game.gameOver && onlineSession.player === 1) {
    startRoom.disabled = false;
    startRoom.textContent = "Rematch";
    lobbyStatus.textContent = "Match ended";
  }
  if (lobbyPanel.open && !game.gameOver) lobbyPanel.close();
}

function resetConnection(message) {
  const wasInRoom = onlineSession.inRoom;
  onlineSession.inRoom = false;
  onlineSession.playing = false;
  onlineSession.player = 0;
  onlineSession.pending = false;
  onlineSession.hasSnapshot = false;
  onlineSession.matchId = null;
  lobbyEntry.hidden = false;
  lobbyRoom.hidden = true;
  lobbyStatus.textContent = message || "Not connected";
  localSlots();
  if (wasInRoom) startMap(state.map.seed);
}

function connectToRoom(type, code = "") {
  if (!profile.name) {
    if (lobbyPanel.open) lobbyPanel.close();
    returnToLobby = true;
    openProfile();
    return;
  }
  if (location.protocol !== "http:" && location.protocol !== "https:") {
    lobbyStatus.textContent = "Online play requires the Mythos server.";
    return;
  }
  if (connection) return;
  lobbyStatus.textContent = "Connecting...";
  const socket = new WebSocket(`${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}`);
  connection = socket;
  socket.addEventListener("open", () => socket.send(JSON.stringify({ type, code, profile })));
  socket.addEventListener("message", (event) => {
    let message;
    try { message = JSON.parse(event.data); } catch { return; }
    if (message.type === "joined") {
      onlineSession.inRoom = true;
      onlineSession.player = message.player;
      onlineSession.hasSnapshot = false;
    } else if (message.type === "room") {
      updateRoom(message);
    } else if (message.type === "game") {
      applyGame(message.game);
    } else if (message.type === "notice") {
      lobbyStatus.textContent = message.message;
      showToast(message.message);
    } else if (message.type === "error") {
      onlineSession.pending = false;
      lobbyStatus.textContent = message.message;
      showToast(message.message);
      if (!onlineSession.inRoom) { connection = null; socket.close(); }
      else render();
    } else if (message.type === "closed") {
      connection = null;
      socket.close();
      resetConnection(message.message);
      showToast(message.message);
    }
  });
  socket.addEventListener("close", () => {
    if (connection !== socket) return;
    connection = null;
    resetConnection("Connection lost. Join or create a room again.");
    showToast("Connection to the lobby was lost.");
  });
  socket.addEventListener("error", () => { lobbyStatus.textContent = "Unable to connect to the server."; });
}

document.querySelector("#open-lobby").addEventListener("click", () => { if (!lobbyPanel.open) lobbyPanel.showModal(); });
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
  if (connection) {
    if (connection.readyState === WebSocket.OPEN) connection.send(JSON.stringify({ type: "leave" }));
    const socket = connection;
    connection = null;
    socket.close();
  }
  resetConnection("You left the room.");
});

localSlots();