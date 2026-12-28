const express = require("express");
const http = require("node:http");
const path = require("node:path");
const crypto = require("node:crypto");
const { WebSocketServer, WebSocket } = require("ws");
const MythosCombat = require("./combat");
const MythosData = require("./mythos-data");
const MythosObjectives = require("./objectives");
const MythosMap = require("./map-layout");
const MythosAbilities = require("./abilities");
const BasicCards = require("./basic-cards");
const UnifiedCards = require("./unified-cards");
const CHARACTER_FILES = require("./characters");
const { BACKGROUND_DIR, manifestSource } = require("./background-manifest");

const SIZE = MythosMap.SIZE;
const RECONNECT_GRACE_MS = 15 * 60 * 1000;
const SEED_PATTERN = MythosMap.SEED_PATTERN;
const ART_ROOT = path.join(__dirname, ".github", "workflows", "Assets", "2D");
const rooms = new Map();
const app = express();
for (const file of ["index.html", "art.js", "combat.js", "combat-presentation.js", "objectives.js", "ai-strategy.js", "mythos-data.js", "basic-cards.js", "unified-cards.js", "basic-card.js", "basic-card.css", "map-layout.js", "abilities.js", "game.js", "move-animation.js", "styles.css", "commander-theme.css", "commander-backdrop.js", "commander-showcase.js", "characters.js", "online.js", "team-builder.js", "mythos-card.js", "mythos-card.css", "card-layouts.js"]) {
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

function sendGame(room, index) {
  send(room.players[index]?.socket, { type: "game", game: UnifiedCards.viewForPlayer(room.game, index + 1) });
}

function broadcastGame(room) {
  room.players.forEach((player, index) => { if (player) sendGame(room, index); });
}

function roomInfo(room) {
  return { type: "room", code: room.code, players: room.players.map((player) => player ? player.profile : null), connected: room.players.map((player) => Boolean(player?.socket)), teamReady: room.players.map((player) => Boolean(player && UnifiedCards.validDeck(player.deck))), mode: room.mode, playing: Boolean(room.game) };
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

function createGame(seed, decks = null) {
  const random = () => crypto.randomInt(2 ** 24) / 2 ** 24;
  const created = UnifiedCards.createZones(decks || [UnifiedCards.fill([], random), UnifiedCards.fill([], random)], random);
  const game = { id: crypto.randomUUID(), seed, map: MythosMap.generate(seed), board: Array.from({ length: SIZE }, () => Array(SIZE).fill(null)), units: created.units, tokenDecks: created.tokenDecks, basicCards: created.zones, basicCardCatalog: BasicCards.snapshot(), currentPlayer: 1, pendingAttackUnitId: null, deployedUnitId: null, hasMoved: false, recentDeployments: [], objectives: MythosObjectives.createObjectives(MythosMap.positions(seed)), mana: MythosObjectives.startMana(), movementBoosts: [0, 0], round: 1, gameOver: false, winner: null, lastMove: null, lastDuel: null, message: "The field is set. Player One opens the match." };
  BasicCards.draw(game.basicCards[0]);
  game.summonerUsed = [false, false];
  game.spellDiscount = [false, false];
  MythosObjectives.startTurn(game, 1);
  return game;
}

function checkManaWin(game, player) {
  if (game.gameOver || game.mana[player - 1] < MythosObjectives.WIN_MANA) return;
  game.gameOver = true;
  game.winner = player;
  game.message = `Player ${player} wins. They reached ${MythosObjectives.WIN_MANA} mana.`;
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
  const option = MythosAbilities.movementOptions(game, unit, BasicCards.movementAllowance(game, unit)).get(`${x},${y}`);
  return option ? { ...(option.approach || { x, y }), path: option.path } : null;
}

function attackableFrom(game, unit) {
  const canAttack = MythosCombat.attackDice(unit, game).some((die) => ["melee", "ranged", "magic"].includes(die));
  return canAttack && (MythosObjectives.attackableObjectives(game, unit).length > 0 || game.units.some((target) => {
    if (!target.alive || !target.location || target.player === unit.player) return false;
    const distance = MythosCombat.hexDistance(unit, target);
    return distance === 1 || (distance === 2 && MythosCombat.hasRangedAttack(unit, game));
  }));
}

function canUseAction(game, unit) {
  return !MythosCombat.isSilenced(unit) && (unit.abilities || []).some((ability) =>
    (MythosAbilities.isAction(ability) && MythosAbilities.actionTargets(game, unit).length > 0)
    || (MythosAbilities.isHeavySlam(ability) && MythosAbilities.heavySlamTargets(game, unit).length > 0));
}

function otherUnitCanAct(game, deployed) {
  return game.units.some((unit) => {
    if (unit.id === deployed.id || unit.player !== deployed.player || !unit.alive || !unit.location) return false;
    if (game.recentDeployments?.includes(unit.id)) return canUseAction(game, unit) || attackableFrom(game, unit);
    return canUseAction(game, unit) ||
    (unit.abilities || []).some((ability) => MythosAbilities.isMovement(ability) && MythosAbilities.movementTargets(game, unit, ability).length)
    ||
    (!unit.stuck && BasicCards.movementAllowance(game, unit) > 0 && neighbors(unit.x, unit.y).some((spot) =>
      MythosMap.isPlayable(game.seed, spot.x, spot.y) && occupant(game, spot.x, spot.y)?.player !== unit.player))
    || (unit.stuck && attackableFrom(game, unit))
    || (MythosCombat.hasRangedAttack(unit, game) && game.units.some((target) =>
      target.alive && target.location && target.player !== unit.player && MythosCombat.hexDistance(unit, target) === 2));
  });
}

function advanceTurn(game, player) {
  if (game.gameOver) return;
  if (BasicCards.beginSummons(game, player)) return;
  const fishing = BasicCards.summonFishingTokens(game, player);
  if (fishing.summoned.length) {
    MythosObjectives.updateControl(game);
    game.message += ` ${fishing.summoned.join(", ")} summons Guish with Old Fishing Rod.`;
  }
  if (fishing.failed.length) game.message += ` Old Fishing Rod: ${fishing.failed.join("; ")}.`;
  MythosAbilities.endTurn(game, player);
  const foraged = BasicCards.drawEndTurnAbilities(game, player);
  if (foraged.length) game.message += ` ${foraged.join(", ")} draws with Forage.`;
  const extraTurn = BasicCards.endTurnEffects(game, player);
  game.movementBoosts[player - 1] = 0;
  game.pendingAttackUnitId = null;
  game.deployedUnitId = null;
  game.hasMoved = false;
  game.recentDeployments = [];
  if (player === 2) game.round += 1;
  if (extraTurn) game.message += ` Player ${player} takes an additional turn with Ravage.`;
  else game.currentPlayer = player === 1 ? 2 : 1;
  MythosAbilities.startTurn(game, game.currentPlayer);
  if (!BasicCards.draw(game.basicCards[game.currentPlayer - 1])) {
    game.gameOver = true;
    game.winner = player;
    game.message = `Player ${player} wins. Player ${game.currentPlayer} could not draw a card.`;
    return;
  }
  const herbal = BasicCards.drawTurnAbilities(game, game.currentPlayer);
  if (herbal.failed) {
    game.gameOver = true;
    game.winner = player;
    game.message = `Player ${player} wins. Player ${game.currentPlayer} could not draw a card.`;
    return;
  }
  if (herbal.drawn.length) game.message += ` ${herbal.drawn.join(", ")} draws with Herbal Restoration.`;
  const healed = MythosCombat.startTurn(game, game.currentPlayer);
  if (healed.length) game.message += ` ${healed.join(", ")} heals with Sun Bathe.`;
  const winner = MythosObjectives.startTurn(game, game.currentPlayer);
  if (winner) {
    game.gameOver = true;
    game.winner = winner;
    game.message = `Player ${winner} wins. They reached ${MythosObjectives.WIN_MANA} mana.`;
  }
}

function performAction(game, player, action, random = () => crypto.randomInt(2 ** 24) / 2 ** 24) {
  if (game.gameOver || game.reaction || game.summonChoice || player !== game.currentPlayer) return false;
  if (action.endTurn === true) {
    if (game.pendingAttackUnitId && action.unitId !== game.pendingAttackUnitId) return false;
    game.message = `Player ${player} ends their turn.`;
    advanceTurn(game, player);
    return true;
  }
  const unit = game.units.find((candidate) => candidate.id === action.unitId && candidate.player === player && candidate.alive);
  if (!unit) return false;
  const deploymentChoice = game.pendingAttackUnitId && game.pendingAttackUnitId === game.deployedUnitId;
  if (action.chargeAbility != null) {
    const ability = (unit.abilities || []).find((item) => item.name === action.chargeAbility);
    if (!MythosAbilities.charge(game, unit, ability)) return false;
    game.message = `${unit.name} charges ${ability.name} and ends the turn.`;
    advanceTurn(game, player);
    return true;
  }
  if (action.manaAbility != null) {
    const ability = (unit.abilities || []).find((item) => item.name === action.manaAbility);
    if (MythosAbilities.targetedManaInfo(ability)) {
      const target = game.units.find((item) => item.id === action.targetId);
      const spot = Number.isInteger(action.x) && Number.isInteger(action.y) ? { x: action.x, y: action.y, choiceId: action.choiceId } : null;
      const result = BasicCards.useTargetedMana(game, unit, ability, target, random, spot);
      if (!result) return false;
      MythosObjectives.updateControl(game);
      game.message = MythosAbilities.targetedManaMessage(unit, target, result);
      return true;
    }
    if (!MythosAbilities.useMana(game, unit, ability, { damage: (victim) => { if (BasicCards.damageUnit(game, victim, 1)) MythosCombat.afterDefeat(unit, victim); } })) return false;
    MythosObjectives.updateControl(game);
    game.message = MythosAbilities.manaMessage(unit, ability);
    return true;
  }
  if (game.pendingAttackUnitId && game.pendingAttackUnitId !== unit.id && !(deploymentChoice && unit.location)) return false;
  if (action.actionAbility != null) {
    const ability = (unit.abilities || []).find((item) => item.name === action.actionAbility && (MythosAbilities.isAction(item) || MythosAbilities.isHeavySlam(item)));
    if (!ability || !unit.location || !canUseAction(game, unit)) return false;
    if (MythosAbilities.isHeavySlam(ability)) {
      const target = game.units.find((item) => item.id === action.targetId);
      const result = BasicCards.useHeavySlam(game, unit, ability, target, action.x, action.y, random);
      if (!result) return false;
      game.message = `${unit.name} uses Heavy Slam on ${target.name}${result.blocked ? "; the damage is blocked" : ""}.`;
    } else {
      for (const target of MythosAbilities.actionTargets(game, unit)) {
        if (BasicCards.damageUnit(game, target, 1)) MythosCombat.afterDefeat(unit, target);
      }
      game.message = `${unit.name} uses ${ability.name}, dealing 1 true damage to adjacent Mythos.`;
    }
    MythosObjectives.updateControl(game);
    advanceTurn(game, player);
    return true;
  }
  if (!MythosMap.isPlayable(game.seed, action.x, action.y)) return false;
  if (!unit.location && (game.deployedUnitId || game.pendingAttackUnitId || !game.basicCards[player - 1].hand.includes(UnifiedCards.unitRef(unit.id)))) return false;
  const attackOnly = game.pendingAttackUnitId === unit.id;
  const target = occupant(game, action.x, action.y);
  let movementAbility = null;
  if (action.ability != null) {
    movementAbility = (unit.abilities || []).find((ability) => ability.name === action.ability);
    if (action.attackMode || attackOnly || !unit.location || unit.id === game.deployedUnitId || game.recentDeployments?.includes(unit.id)
      || !MythosAbilities.validMovement(game, unit, movementAbility, action.x, action.y)) return false;
  }
  if (action.attackMode === "objective") {
    const objective = !target && unit.location && MythosObjectives.objectiveAt(game, action.x, action.y);
    if (!objective || !MythosObjectives.attackableObjectives(game, unit).includes(objective)) return false;
    const result = MythosObjectives.attack(game, MythosCombat, unit, objective, random);
    game.message = result.hit ? `${unit.name} damages an objective and gains a permanent point there.` : `${unit.name} fails to damage the objective.`;
    game.lastDuel = { id: crypto.randomUUID(), ...MythosObjectives.duelResult(unit, objective, result, game.message) };
    advanceTurn(game, player);
    return true;
  }
  const stationaryOnly = unit.stuck || MythosCombat.monstrosityLocked(unit);
  if ((attackOnly || unit.stuck) && !target && !MythosObjectives.objectiveAt(game, action.x, action.y)) return false;
  if ((attackOnly || stationaryOnly) && !target && MythosObjectives.objectiveAt(game, action.x, action.y)) {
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
  if (ranged && (!target || target.player === player || !unit.location || !MythosCombat.hasRangedAttack(unit, game) || range < 1 || range > 2)) return false;
  if (attackOnly || unit.stuck || (stationaryOnly && target)) {
    const distance = target && target.player !== player ? MythosCombat.hexDistance(unit, target) : 0;
    if (distance !== 1 && !(distance === 2 && ranged)) return false;
  }
  const destination = movementAbility ? { x: action.x, y: action.y, path: MythosAbilities.movementPath(game, unit, movementAbility, action.x, action.y) }
    : ranged || attackOnly || unit.stuck || (stationaryOnly && target) ? { x: unit.x, y: unit.y, path: [] } : canReach(game, unit, action.x, action.y);
  if (!destination) return false;
  if (unit.location && game.recentDeployments?.includes(unit.id) && (destination.x !== unit.x || destination.y !== unit.y)) return false;
  if (movementAbility) game.mana[player - 1] -= MythosAbilities.manaCost(movementAbility);
  const wasDeployed = Boolean(unit.location);
  const from = { x: unit.x, y: unit.y };
  if (!wasDeployed) {
    game.deployedUnitId = unit.id;
    const hand = game.basicCards[player - 1].hand;
    hand.splice(hand.indexOf(UnifiedCards.unitRef(unit.id)), 1);
  }
  if (wasDeployed) {
    game.hasMoved = true;
    if (!BasicCards.moveAlong(game, unit, destination.path)) {
      game.message = `${unit.name} is defeated by Cursed Trinket.`;
      MythosObjectives.updateControl(game);
      advanceTurn(game, player);
      return true;
    }
    if (movementAbility) MythosAbilities.afterMovement(game, unit, movementAbility);
    for (const line of BasicCards.reactionStrikes(game, unit, from, random)) game.message = line;
    if (!unit.alive) {
      MythosObjectives.updateControl(game);
      advanceTurn(game, player);
      return true;
    }
  } else {
    unit.x = destination.x;
    unit.y = destination.y;
    unit.location = `${destination.x},${destination.y}`;
    game.board[destination.y][destination.x] = unit.id;
    MythosCombat.onDeployment(game, unit);
    BasicCards.recordDeployment(game, unit);
  }
  game.lastMove = { x: destination.x, y: destination.y };
  if (target) {
    const defenderPosition = { x: target.x, y: target.y };
    const defenderHealthBefore = target.health;
    const combat = MythosCombat.resolve(unit, target, range, random, game);
    if (combat.shieldConsumed) BasicCards.discardEquipment(game, target);
    if (combat.attackerShieldConsumed) BasicCards.discardEquipment(game, unit);
    const attackerHealthBefore = unit.health;
    const damage = MythosCombat.applyDamage(unit, target, combat);
    for (const defeated of [unit, target]) {
      if (defeated.health > 0) continue;
      BasicCards.defeatUnit(game, defeated);
    }
    BasicCards.afterDamage(game, unit, attackerHealthBefore);
    BasicCards.afterDamage(game, target, defenderHealthBefore);
    if (MythosCombat.applyAfterAttack(unit, target, combat.damageToDefender > 0)) damage.outcome += ` ${target.name} is stuck.`;
    game.lastDuel = { id: crypto.randomUUID(), attackerPosition: { x: destination.x, y: destination.y }, defenderPosition, defenderHealthBefore, attackerRolls: combat.attacker, defenderRolls: combat.defender, damageToAttacker: combat.damageToAttacker, damageToDefender: combat.damageToDefender, attackerHealth: unit.health, attackerMaxHealth: unit.maxHealth, defenderHealth: target.health, defenderMaxHealth: target.maxHealth, range, attackerName: unit.name, defenderName: target.name, attackerPlayer: unit.player, defenderPlayer: target.player, attackerImage: unit.image, defenderImage: target.image, outcome: damage.outcome };
    game.message = damage.outcome;
  } else {
    game.message = movementAbility ? `${unit.name} uses ${movementAbility.name}.` : wasDeployed ? `${unit.name} advances along the lane.` : `${unit.name} deploys onto the field.`;
  }
  game.pendingAttackUnitId = null;
  MythosObjectives.updateControl(game);
  const goal = MythosMap.positions(game.seed).goals[player];
  if (unit.alive && unit.x === goal.x && unit.y === goal.y) {
    game.gameOver = true;
    game.winner = player;
    game.message = `Player ${player} wins. ${unit.name} reaches the opposing goal.`;
  } else {
    // Moving or deploying never ends the turn: mana, cards and attacks can still follow.
    if (target) advanceTurn(game, player);
    else {
      const canAct = canUseAction(game, unit);
      const canAttack = !(wasDeployed && MythosCombat.monstrosityLocked(unit)) && attackableFrom(game, unit);
      const anotherCanAct = !wasDeployed && otherUnitCanAct(game, unit);
      game.pendingAttackUnitId = unit.id;
      game.message = canAct ? `${unit.name} can use an action, attack if able, or end the turn.`
        : canAttack ? (anotherCanAct ? `${unit.name} can attack, or another Mythos already on the field can move.` : `${unit.name} can attack or end the turn.`)
        : anotherCanAct ? "Select another Mythos on the field to move or attack, or end the turn."
          : "Spend mana or cards, or end the turn.";
    }
  }
  return true;
}

function submitAction(game, player, action) {
  if (game.gameOver || game.reaction || game.summonChoice || player !== game.currentPlayer) return false;
  const unit = game.units.find((item) => item.id === action.unitId && item.player === player && item.alive && item.location);
  const target = Number.isInteger(action.x) && Number.isInteger(action.y) && game.board[action.y]?.[action.x]
    ? occupant(game, action.x, action.y) : null;
  const attacksObjective = unit && MythosObjectives.attackableObjectives(game, unit)
    .some((objective) => objective.x === action.x && objective.y === action.y);
  const interruptible = unit && action.chargeAbility == null && (action.manaAbility != null || action.actionAbility != null || action.ability != null
    || (target && target.player !== player) || attacksObjective);
  const counterable = Boolean(unit) && BasicCards.canCounterMovement(game, 3 - player);
  if (!interruptible && !counterable) return performAction(game, player, action);
  const preview = structuredClone(game);
  preview.lastMove = null;
  if (!performAction(preview, player, action, () => 0.99)) return false;
  const moves = Boolean(unit && preview.lastMove && (preview.lastMove.x !== unit.x || preview.lastMove.y !== unit.y));
  if (!interruptible && !(counterable && moves)) return performAction(game, player, action);
  const declared = { ...action, moves };
  if (target && target.player !== player) declared.declaredTargetId = target.id;
  else if (attacksObjective && (game.pendingAttackUnitId === unit.id || unit.stuck || action.attackMode === "objective")) declared.declaredObjective = true;
  else if (!interruptible) declared.declaredMove = true;
  if (!BasicCards.beginReaction(game, player, declared)) return false;
  game.message = `${unit.name} prepares ${action.manaAbility || action.actionAbility || action.ability || (interruptible ? "an attack" : "to move")}.`;
  return true;
}

function passSpellWindow(game, player) {
  const result = BasicCards.passReaction(game, player, () => crypto.randomInt(2 ** 24) / 2 ** 24);
  if (!result) return false;
  const action = result.action?.action;
  const targetChanged = action?.declaredTargetId && game.board[action.y]?.[action.x] !== action.declaredTargetId
    || (action?.declaredObjective || action?.declaredMove) && Boolean(game.board[action.y]?.[action.x]);
  if (result.action && (targetChanged || !performAction(game, result.action.player, action))) {
    game.message = "The pending action can no longer resolve.";
  }
  if (result.resolved) {
    MythosObjectives.updateControl(game);
    for (const owner of [1, 2]) checkManaWin(game, owner);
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
      if (room.game) sendGame(room, index);
      return;
    }
    if (message.type === "create" || message.type === "join") {
      if (socket.room || !validProfile(message.profile)) return send(socket, { type: "error", message: "Enter a valid profile first." });
      if (message.deck != null && !UnifiedCards.validDeck(message.deck)) return send(socket, { type: "error", message: "Your saved deck is invalid. Edit and save it again." });
      const profile = { name: message.profile.name.trim(), avatar: message.profile.avatar };
      if (message.type === "create") {
        if (message.mode != null && !["random", "custom"].includes(message.mode)) return send(socket, { type: "error", message: "Invalid room mode." });
        if (message.mode === "custom" && !UnifiedCards.validDeck(message.deck)) return send(socket, { type: "error", message: "Build and save a complete deck before creating a saved-deck room." });
        const code = roomCode();
        const token = crypto.randomBytes(32).toString("hex");
        const room = { code, mode: message.mode || "random", players: [{ socket, profile, token, deck: message.deck || null }, null], game: null };
        rooms.set(code, room);
        socket.room = room;
        send(socket, { type: "joined", player: 1, code, token });
        return broadcast(room, roomInfo(room));
      }
      const room = typeof message.code === "string" ? rooms.get(message.code.trim().toUpperCase()) : null;
      if (!room) return send(socket, { type: "error", message: "Room not found." });
      if (room.players[1] || room.game) return send(socket, { type: "error", message: "This room is full or already playing." });
      if (room.mode === "custom" && !UnifiedCards.validDeck(message.deck)) return send(socket, { type: "error", message: "Build and save a complete deck before joining this room." });
      const token = crypto.randomBytes(32).toString("hex");
      room.players[1] = { socket, profile, token, deck: message.deck || null };
      socket.room = room;
      send(socket, { type: "joined", player: 2, code: room.code, token });
      return broadcast(room, roomInfo(room));
    }
    const room = socket.room;
    if (!room) return send(socket, { type: "error", message: "Join a room first." });
    const player = room.players.findIndex((entry) => entry?.socket === socket) + 1;
    if (message.type === "team") {
      if (room.game && !room.game.gameOver) return send(socket, { type: "error", message: "Decks cannot be changed during a match." });
      if (message.deck !== null && !UnifiedCards.validDeck(message.deck)) return send(socket, { type: "error", message: "Your saved deck is invalid. Edit and save it again." });
      room.players[player - 1].deck = message.deck;
      return broadcast(room, roomInfo(room));
    }
    if (message.type === "sync") {
      send(socket, roomInfo(room));
      if (room.game) sendGame(room, player - 1);
      return;
    }
    if (message.type === "start") {
      if (player !== 1 || !room.players[1]?.socket || (room.game && !room.game.gameOver) || typeof message.seed !== "string" || !SEED_PATTERN.test(message.seed)) return send(socket, { type: "error", message: "The host can start when both players have joined." });
      if (room.mode === "custom" && !room.players.every((entry) => UnifiedCards.validDeck(entry.deck))) return send(socket, { type: "error", message: "Both players must save a valid deck before starting." });
      if (BasicCards.source === "unavailable") return send(socket, { type: "error", message: "The basic card catalog is unavailable. Try again when the sheet is reachable." });
      if (!UnifiedCards.canBuild()) return send(socket, { type: "error", message: "Not enough live cards are available to build a legal deck." });
      const random = () => crypto.randomInt(2 ** 24) / 2 ** 24;
      const decks = room.mode === "custom" ? room.players.map((entry) => entry.deck) : [UnifiedCards.fill([], random), UnifiedCards.fill([], random)];
      room.game = createGame(message.seed, decks);
      broadcast(room, roomInfo(room));
      return broadcastGame(room);
    }
    if (message.type === "basic-card") {
      const card = room.game && BasicCards.get(room.game.basicCards[player - 1].hand[message.handIndex], room.game);
      const target = room.game && room.game.units.find((unit) => unit.id === message.targetId);
      if (!room.game || !room.players[0]?.socket || !room.players[1]?.socket || !BasicCards.play(room.game, player, message.handIndex, message.targetId)) return send(socket, { type: "error", message: "That basic card cannot be played." });
      if (card.target === "region") MythosObjectives.updateControl(room.game);
      if (card.type === "Item" || card.type === "Equip") room.game.message = `Player ${player} plays ${card.name}${target ? ` on ${target.name}` : ""}.`;
      checkManaWin(room.game, player);
      return broadcastGame(room);
    }
    if (message.type === "spell-pass") {
      if (!room.game || !room.players[0]?.socket || !room.players[1]?.socket || !passSpellWindow(room.game, player)) return send(socket, { type: "error", message: "You cannot pass priority now." });
      return broadcastGame(room);
    }
    if (message.type === "spell-choice") {
      if (!room.game || !room.players[0]?.socket || !room.players[1]?.socket || !BasicCards.chooseSpell(room.game, player, message.choice, () => crypto.randomInt(2 ** 24) / 2 ** 24)) return send(socket, { type: "error", message: "That spell choice is not valid." });
      checkManaWin(room.game, player);
      return broadcastGame(room);
    }
    if (message.type === "summon") {
      const choice = room.game?.summonChoice;
      if (!choice || !room.players[0]?.socket || !room.players[1]?.socket || !BasicCards.resolveSummon(room.game, player, message.from, message.x, message.y)) return send(socket, { type: "error", message: "That summon is not valid." });
      MythosObjectives.updateControl(room.game);
      advanceTurn(room.game, choice.endingPlayer);
      return broadcastGame(room);
    }
    if (message.type === "action") {
      if (!room.game || !room.players[0]?.socket || !room.players[1]?.socket || !submitAction(room.game, player, message)) return send(socket, { type: "error", message: "That move is not allowed." });
      return broadcastGame(room);
    }
  });
  socket.on("close", () => disconnect(socket));
  socket.on("error", () => {});
});

if (require.main === module) {
  // Keep stats in step with the live Google Sheet.
  MythosData.refresh();
  BasicCards.refresh();
  setInterval(() => { MythosData.refresh(); BasicCards.refresh(); }, 30000).unref();
}
if (require.main === module) server.listen(process.env.PORT || 3000, "0.0.0.0", () => console.log(`Mythos listening on port ${process.env.PORT || 3000}`));
module.exports = { server, createGame, performAction, submitAction, passSpellWindow };