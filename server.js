const express = require("express");
const http = require("node:http");
const path = require("node:path");
const crypto = require("node:crypto");
const { WebSocketServer, WebSocket } = require("ws");
const MythosCombat = require("./combat");
const MythosData = require("./mythos-data");
const MythosObjectives = require("./objectives");
const MythosMap = require("./map-layout");
const CHARACTER_FILES = require("./characters");
const { BACKGROUND_DIR, manifestSource } = require("./background-manifest");

const SIZE = MythosMap.SIZE;
const BENCH_SIZE = 6;
const RECONNECT_GRACE_MS = 15 * 60 * 1000;
const SEED_PATTERN = MythosMap.SEED_PATTERN;
const ART_ROOT = path.join(__dirname, ".github", "workflows", "Assets", "2D");
const rooms = new Map();
const app = express();
for (const file of ["index.html", "art.js", "combat.js", "combat-presentation.js", "objectives.js", "ai-strategy.js", "mythos-data.js", "map-layout.js", "game.js", "styles.css", "commander-theme.css", "commander-backdrop.js", "commander-showcase.js", "characters.js", "online.js", "team-builder.js", "mythos-card.js", "mythos-card.css", "card-layouts.js"]) {
  app.get(file === "index.html" ? ["/", "/index.html"] : `/${file}`, (request, response) => response.sendFile(path.join(__dirname, file)));
}
app.get("/assets/backgrounds/landscapes.js", (request, response) => {
  response.setHeader("Cache-Control", "no-cache");
  response.type("application/javascript").send(manifestSource());
});
app.get(/^\/assets\/backgrounds\/orig\d+\.png$/, (request, response) => {
  response.setHeader("Cache-Control", "no-cache");
  response.sendFile(path.join(BACKGROUND_DIR, path.basename(request.path)));
});
app.get("/assets/backgrounds/CardBack.png", (request, response, next) => {
  response.setHeader("Cache-Control", "no-cache");
  response.sendFile(path.join(ART_ROOT, "Web", "CardBack.png"), { dotfiles: "allow" }, (error) => { if (error) next(error); });
});
for (const [route, folder] of Object.entries({ backgrounds: "Background", board: "Board", characters: "Characters", monsters: "Mythos", ui: "Web" })) {
  app.use(`/assets/${route}`, express.static(path.join(ART_ROOT, folder), {
    dotfiles: "deny",
    setHeaders(response) { response.setHeader("Cache-Control", "no-cache"); },
  }));
}
app.use("/assets", express.static(path.join(__dirname, "assets"), {
  dotfiles: "deny",
  fallthrough: false,
  setHeaders(response) { response.setHeader("Cache-Control", "no-cache"); },
}));
const server = http.createServer(app);
const sockets = new WebSocketServer({ server, maxPayload: 4096 });
const heartbeat = setInterval(() => {
  for (const socket of sockets.clients) {
    if (!socket.isAlive) { socket.terminate(); continue; }
    socket.isAlive = false;
    socket.ping();
  }
}, 30000);
heartbeat.unref();
server.on("close", () => clearInterval(heartbeat));

function send(socket, message) {
  if (socket && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
}

function broadcast(room, message) {
  for (const player of room.players) if (player) send(player.socket, message);
}

function roomInfo(room) {
  return { type: "room", code: room.code, players: room.players.map((player) => player ? player.profile : null), connected: room.players.map((player) => Boolean(player?.socket)), teamReady: room.players.map((player) => Boolean(player && MythosData.validTeam(player.team))), mode: room.mode, playing: Boolean(room.game) };
}

function validProfile(profile) {
  return profile && typeof profile.name === "string" && profile.name.trim().length > 0 && profile.name.trim().length <= 24 && Number.isInteger(profile.avatar) && profile.avatar >= 0 && profile.avatar < CHARACTER_FILES.length;
}

function roomCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code;
  do {
    code = Array.from({ length: 6 }, () => alphabet[crypto.randomInt(alphabet.length)]).join("");
  } while (rooms.has(code));
  return code;
}

function createGame(seed, teams = null) {
  const pool = [...MythosData.catalog];
  if (!teams && pool.length < BENCH_SIZE * 2) throw new Error("At least 12 live Mythos are needed for random teams.");
  for (let index = pool.length - 1; index > 0; index -= 1) {
    const randomIndex = crypto.randomInt(index + 1);
    [pool[index], pool[randomIndex]] = [pool[randomIndex], pool[index]];
  }
  const units = teams ? teams.flatMap((team, player) => team.map((member, index) => MythosData.makeUnit(member, player + 1, index))) : [1, 2].flatMap((player) => pool.slice((player - 1) * BENCH_SIZE, player * BENCH_SIZE).map((mythos, index) => MythosData.makeBaseUnit(mythos, player, index)));
  const game = { id: crypto.randomUUID(), seed, board: Array.from({ length: SIZE }, () => Array(SIZE).fill(null)), units, currentPlayer: 1, pendingAttackUnitId: null, deployedUnitId: null, objectives: MythosObjectives.createObjectives(MythosMap.positions(seed)), mana: MythosObjectives.startMana(), round: 1, gameOver: false, winner: null, lastMove: null, lastDuel: null, message: "The field is set. Player One opens the match." };
  MythosObjectives.startTurn(game, 1);
  return game;
}

function neighbors(x, y) {
  const offset = y % 2 === 0 ? -1 : 1;
  return [[-1, 0], [1, 0], [0, -1], [offset, -1], [0, 1], [offset, 1]]
    .map(([dx, dy]) => ({ x: x + dx, y: y + dy }))
    .filter((spot) => spot.x >= 0 && spot.y >= 0 && spot.x < SIZE && spot.y < SIZE);
}

function occupant(game, x, y) {
  return game.units.find((unit) => unit.id === game.board[y][x]) || null;
}

function canReach(game, unit, x, y) {
  if (!unit.location) return MythosObjectives.canDeployAt(game, unit.player, x, y) ? { x, y } : null;
  const queue = [{ x: unit.x, y: unit.y, steps: 0 }];
  const visited = new Set([`${unit.x},${unit.y}`]);
  while (queue.length) {
    const current = queue.shift();
    for (const spot of neighbors(current.x, current.y)) {
      const key = `${spot.x},${spot.y}`;
      if (!MythosMap.isPlayable(game.seed, spot.x, spot.y) || visited.has(key) || current.steps + 1 > unit.move) continue;
      const other = occupant(game, spot.x, spot.y);
      if (other && other.player === unit.player) continue;
      if (spot.x === x && spot.y === y) return other ? { x: current.x, y: current.y } : { x, y };
      visited.add(key);
      if (!other) queue.push({ ...spot, steps: current.steps + 1 });
    }
  }
  return null;
}

function attackableFrom(game, unit) {
  const canAttack = unit.dice.some((die) => ["melee", "ranged", "magic"].includes(die));
  return canAttack && (MythosObjectives.attackableObjectives(game, unit).length > 0 || game.units.some((target) => {
    if (!target.alive || !target.location || target.player === unit.player) return false;
    const distance = MythosCombat.hexDistance(unit, target);
    return distance === 1 || (distance === 2 && unit.dice.includes("ranged"));
  }));
}

function otherUnitCanAct(game, deployed) {
  return game.units.some((unit) => unit.id !== deployed.id && unit.player === deployed.player && unit.alive && unit.location && (
    (unit.move > 0 && neighbors(unit.x, unit.y).some((spot) =>
      MythosMap.isPlayable(game.seed, spot.x, spot.y) && occupant(game, spot.x, spot.y)?.player !== unit.player))
    || (unit.dice.includes("ranged") && game.units.some((target) =>
      target.alive && target.location && target.player !== unit.player && MythosCombat.hexDistance(unit, target) === 2))
  ));
}

function advanceTurn(game, player) {
  game.pendingAttackUnitId = null;
  game.deployedUnitId = null;
  if (player === 2) game.round += 1;
  game.currentPlayer = player === 1 ? 2 : 1;
  const winner = MythosObjectives.startTurn(game, game.currentPlayer);
  if (winner) {
    game.gameOver = true;
    game.winner = winner;
    game.message = `Player ${winner} wins. They reached ${MythosObjectives.WIN_MANA} mana.`;
  }
}

function performAction(game, player, action, random = () => crypto.randomInt(2 ** 24) / 2 ** 24) {
  if (game.gameOver || player !== game.currentPlayer) return false;
  if (action.endTurn === true) {
    if (!game.pendingAttackUnitId || action.unitId !== game.pendingAttackUnitId) return false;
    game.message = `Player ${player} ends their turn.`;
    advanceTurn(game, player);
    return true;
  }
  if (!MythosMap.isPlayable(game.seed, action.x, action.y)) return false;
  const unit = game.units.find((candidate) => candidate.id === action.unitId && candidate.player === player && candidate.alive);
  if (!unit) return false;
  const deploymentChoice = game.pendingAttackUnitId && game.pendingAttackUnitId === game.deployedUnitId;
  if (game.pendingAttackUnitId && game.pendingAttackUnitId !== unit.id && !(deploymentChoice && unit.location)) return false;
  if (!unit.location && game.deployedUnitId) return false;
  const attackOnly = game.pendingAttackUnitId === unit.id;
  const target = occupant(game, action.x, action.y);
  if (attackOnly && !target) {
    const objective = MythosObjectives.objectiveAt(game, action.x, action.y);
    if (!objective || !MythosObjectives.attackableObjectives(game, unit).includes(objective)) return false;
    const result = MythosObjectives.attack(game, MythosCombat, unit, objective, random);
    game.message = result.hit ? `${unit.name} damages an objective and gains a permanent point there.` : `${unit.name} fails to damage the objective.`;
    game.lastDuel = { id: crypto.randomUUID(), ...MythosObjectives.duelResult(unit, objective, result, game.message) };
    advanceTurn(game, player);
    return true;
  }
  if (action.attackMode && !["approach", "ranged"].includes(action.attackMode)) return false;
  const ranged = action.attackMode === "ranged";
  const range = ranged && unit.location ? MythosCombat.hexDistance(unit, { x: action.x, y: action.y }) : 1;
  if (ranged && (!target || target.player === player || !unit.location || !unit.dice.includes("ranged") || range < 1 || range > 2)) return false;
  if (attackOnly) {
    const distance = target && target.player !== player ? MythosCombat.hexDistance(unit, target) : 0;
    if (distance !== 1 && !(distance === 2 && ranged)) return false;
  }
  const destination = ranged || attackOnly ? { x: unit.x, y: unit.y } : canReach(game, unit, action.x, action.y);
  if (!destination) return false;
  const wasDeployed = Boolean(unit.location);
  if (!wasDeployed) game.deployedUnitId = unit.id;
  if (wasDeployed) game.board[unit.y][unit.x] = null;
  unit.x = destination.x;
  unit.y = destination.y;
  unit.location = `${destination.x},${destination.y}`;
  game.board[destination.y][destination.x] = unit.id;
  game.lastMove = { x: destination.x, y: destination.y };
  if (target) {
    const defenderPosition = { x: target.x, y: target.y };
    const defenderHealthBefore = target.health;
    const combat = MythosCombat.resolve(unit, target, range, random);
    const damage = MythosCombat.applyDamage(unit, target, combat);
    for (const defeated of [unit, target]) {
      if (defeated.health > 0) continue;
      game.board[defeated.y][defeated.x] = null;
      defeated.alive = false;
      defeated.x = null;
      defeated.y = null;
      defeated.location = null;
    }
    game.lastDuel = { id: crypto.randomUUID(), attackerPosition: { x: destination.x, y: destination.y }, defenderPosition, defenderHealthBefore, attackerRolls: combat.attacker, defenderRolls: combat.defender, damageToAttacker: combat.damageToAttacker, damageToDefender: combat.damageToDefender, attackerHealth: unit.health, attackerMaxHealth: unit.maxHealth, defenderHealth: target.health, defenderMaxHealth: target.maxHealth, range, attackerName: unit.name, defenderName: target.name, attackerPlayer: unit.player, defenderPlayer: target.player, attackerImage: unit.image, defenderImage: target.image, outcome: damage.outcome };
    game.message = damage.outcome;
  } else {
    game.message = wasDeployed ? `${unit.name} advances along the lane.` : `${unit.name} deploys onto the field.`;
  }
  game.pendingAttackUnitId = null;
  MythosObjectives.updateControl(game);
  const goal = MythosMap.positions(game.seed).goals[player];
  if (unit.alive && unit.x === goal.x && unit.y === goal.y) {
    game.gameOver = true;
    game.winner = player;
    game.message = `Player ${player} wins. ${unit.name} reaches the opposing goal.`;
  } else {
    const remaining = [1, 2].filter((side) => game.units.some((candidate) => candidate.player === side && candidate.alive));
    const canAttack = !target && attackableFrom(game, unit);
    const anotherCanAct = !target && !wasDeployed && otherUnitCanAct(game, unit);
    if (remaining.length < 2) {
      game.gameOver = true;
      game.winner = remaining[0] ?? null;
      game.message = remaining.length ? `Player ${remaining[0]} wins. The final rival is defeated.` : "Both sides are defeated. The match is a draw.";
    } else if (canAttack || anotherCanAct) {
      game.pendingAttackUnitId = unit.id;
      game.message = !canAttack ? "Select another Mythos on the field to move or attack, or end the turn."
        : anotherCanAct ? `${unit.name} can attack, or another Mythos already on the field can move.`
          : `${unit.name} can attack or end the turn.`;
    } else {
      advanceTurn(game, player);
    }
  }
  return true;
}

function removePlayer(room, index, message) {
  const player = room.players[index];
  if (!player) return;
  clearTimeout(player.disconnectTimer);
  if (player.socket) player.socket.room = null;
  if (index === 0) {
    rooms.delete(room.code);
    if (room.players[1]) {
      clearTimeout(room.players[1].disconnectTimer);
      if (room.players[1].socket) room.players[1].socket.room = null;
      send(room.players[1].socket, { type: "closed", message });
    }
  } else {
    room.players[1] = null;
    room.game = null;
    broadcast(room, { type: "notice", message });
    broadcast(room, roomInfo(room));
  }
}

function leave(socket) {
  const room = socket.room;
  if (!room) return;
  const index = room.players.findIndex((player) => player?.socket === socket);
  socket.room = null;
  if (index < 0) return;
  removePlayer(room, index, index === 0 ? "The host left the room." : "Player Two left. The match has ended.");
}

function disconnect(socket) {
  const room = socket.room;
  if (!room) return;
  const index = room.players.findIndex((player) => player?.socket === socket);
  socket.room = null;
  if (index < 0) return;
  const player = room.players[index];
  player.socket = null;
  player.disconnectTimer = setTimeout(() => {
    if (room.players[index] === player && !player.socket) {
      removePlayer(room, index, index === 0 ? "The host did not reconnect in time." : "Player Two did not reconnect in time. The match has ended.");
    }
  }, RECONNECT_GRACE_MS);
  player.disconnectTimer.unref();
  broadcast(room, roomInfo(room));
}

sockets.on("connection", (socket, request) => {
  if (request.headers.origin) {
    try {
      if (new URL(request.headers.origin).host !== request.headers.host) return socket.close(1008, "Invalid origin");
    } catch {
      return socket.close(1008, "Invalid origin");
    }
  }
  socket.isAlive = true;
  socket.on("pong", () => { socket.isAlive = true; });
  socket.on("message", (data) => {
    let message;
    try { message = JSON.parse(data); } catch { return send(socket, { type: "error", message: "Invalid message." }); }
    if (!message || typeof message !== "object") return;
    if (message.type === "leave") return leave(socket);
    if (message.type === "resume") {
      const room = typeof message.code === "string" ? rooms.get(message.code.trim().toUpperCase()) : null;
      const token = typeof message.token === "string" && /^[0-9a-f]{64}$/.test(message.token) ? message.token : "";
      const index = room && token ? room.players.findIndex((player) => player && crypto.timingSafeEqual(Buffer.from(player.token), Buffer.from(token))) : -1;
      if (socket.room || index < 0) return send(socket, { type: "resume_failed", message: "Your room is no longer available." });
      const player = room.players[index];
      clearTimeout(player.disconnectTimer);
      if (player.socket && player.socket !== socket) {
        player.socket.room = null;
        player.socket.close(4001, "Seat reconnected elsewhere");
      }
      player.socket = socket;
      socket.room = room;
      send(socket, { type: "joined", player: index + 1, code: room.code, token: player.token });
      broadcast(room, roomInfo(room));
      if (room.game) send(socket, { type: "game", game: room.game });
      return;
    }
    if (message.type === "create" || message.type === "join") {
      if (socket.room || !validProfile(message.profile)) return send(socket, { type: "error", message: "Enter a valid profile first." });
      if (message.team != null && !MythosData.validTeam(message.team)) return send(socket, { type: "error", message: "Your saved team is invalid. Edit and save it again." });
      const profile = { name: message.profile.name.trim(), avatar: message.profile.avatar };
      if (message.type === "create") {
        if (message.mode != null && !["random", "custom"].includes(message.mode)) return send(socket, { type: "error", message: "Invalid room mode." });
        if (message.mode === "custom" && !MythosData.validTeam(message.team)) return send(socket, { type: "error", message: "Build and save a complete six-Mythos team before creating a saved-team room." });
        const code = roomCode();
        const token = crypto.randomBytes(32).toString("hex");
        const room = { code, mode: message.mode || "random", players: [{ socket, profile, token, team: message.team || null }, null], game: null };
        rooms.set(code, room);
        socket.room = room;
        send(socket, { type: "joined", player: 1, code, token });
        return broadcast(room, roomInfo(room));
      }
      const room = typeof message.code === "string" ? rooms.get(message.code.trim().toUpperCase()) : null;
      if (!room) return send(socket, { type: "error", message: "Room not found." });
      if (room.players[1] || room.game) return send(socket, { type: "error", message: "This room is full or already playing." });
      if (room.mode === "custom" && !MythosData.validTeam(message.team)) return send(socket, { type: "error", message: "Build and save a complete six-Mythos team before joining this room." });
      const token = crypto.randomBytes(32).toString("hex");
      room.players[1] = { socket, profile, token, team: message.team || null };
      socket.room = room;
      send(socket, { type: "joined", player: 2, code: room.code, token });
      return broadcast(room, roomInfo(room));
    }
    const room = socket.room;
    if (!room) return send(socket, { type: "error", message: "Join a room first." });
    const player = room.players.findIndex((entry) => entry?.socket === socket) + 1;
    if (message.type === "team") {
      if (room.game && !room.game.gameOver) return send(socket, { type: "error", message: "Teams cannot be changed during a match." });
      if (message.team !== null && !MythosData.validTeam(message.team)) return send(socket, { type: "error", message: "Your saved team is invalid. Edit and save it again." });
      room.players[player - 1].team = message.team;
      return broadcast(room, roomInfo(room));
    }
    if (message.type === "sync") {
      send(socket, roomInfo(room));
      if (room.game) send(socket, { type: "game", game: room.game });
      return;
    }
    if (message.type === "start") {
      if (player !== 1 || !room.players[1]?.socket || (room.game && !room.game.gameOver) || typeof message.seed !== "string" || !SEED_PATTERN.test(message.seed)) return send(socket, { type: "error", message: "The host can start when both players have joined." });
      if (room.mode === "custom" && !room.players.every((entry) => MythosData.validTeam(entry.team))) return send(socket, { type: "error", message: "Both players must save a valid team before starting." });
      if (room.mode !== "custom" && MythosData.catalog.length < BENCH_SIZE * 2) return send(socket, { type: "error", message: "At least 12 live Mythos are needed for random teams. Check the sheet and try again." });
      room.game = createGame(message.seed, room.mode === "custom" ? room.players.map((entry) => entry.team) : null);
      broadcast(room, roomInfo(room));
      return broadcast(room, { type: "game", game: room.game });
    }
    if (message.type === "action") {
      if (!room.game || !room.players[0]?.socket || !room.players[1]?.socket || !performAction(room.game, player, message)) return send(socket, { type: "error", message: "That move is not allowed." });
      return broadcast(room, { type: "game", game: room.game });
    }
  });
  socket.on("close", () => disconnect(socket));
  socket.on("error", () => {});
});

if (require.main === module) {
  // Keep stats in step with the live Google Sheet.
  MythosData.refresh();
  setInterval(() => MythosData.refresh(), 30000).unref();
}
if (require.main === module) server.listen(process.env.PORT || 3000, "0.0.0.0", () => console.log(`Mythos listening on port ${process.env.PORT || 3000}`));
module.exports = { server, createGame, performAction };