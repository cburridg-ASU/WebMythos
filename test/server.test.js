const test = require("node:test");
const assert = require("node:assert/strict");
const { createGame: createServerGame, performAction } = require("../server");
const MythosData = require("../mythos-data");
MythosData.catalog.push(...require("./fixtures/roster")());

function createGame(seed) {
  const game = createServerGame(seed);
  for (const unit of game.units) unit.defenseDice = 0;
  return game;
}

function rolls(indices) {
  let index = 0;
  return () => (indices[index++] ?? 5) / 6;
}

test("random matches cannot start without enough live Mythos", () => {
  const roster = MythosData.catalog.splice(0);
  try {
    assert.throws(() => createServerGame("v3-00000003"), /12 live Mythos/);
  } finally {
    MythosData.catalog.push(...roster);
  }
});

test("server rejects removed spaces and paths through gaps", () => {
  const game = createGame("v3-00000003");
  const unit = game.units[0];
  Object.assign(unit, { x: 0, y: 1, location: "0,1", move: 3 });
  game.board[1][0] = unit.id;
  assert.equal(performAction(game, 1, { unitId: unit.id, x: 0, y: 2 }), false);
  assert.equal(performAction(game, 1, { unitId: unit.id, x: 1, y: 2 }), false);
  assert.equal(performAction(game, 1, { unitId: unit.id, x: 0, y: 3 }), false);
  assert.equal(performAction(game, 1, { unitId: unit.id, x: 1, y: 1 }), true);
});

test("server enforces the new map shapes", () => {
  const game = createGame("v4-00000004");
  const unit = game.units[0];
  Object.assign(unit, { x: 0, y: 1, location: "0,1", move: 1 });
  game.board[1][0] = unit.id;
  assert.equal(performAction(game, 1, { unitId: unit.id, x: 1, y: 0 }), false);
  assert.equal(performAction(game, 1, { unitId: unit.id, x: 1, y: 2 }), false);
  assert.equal(performAction(game, 1, { unitId: unit.id, x: 1, y: 1 }), true);
});

test("varied deployment and goal positions are enforced for both players", () => {
  const seed = "v5-00000020";
  const deployed = createGame(seed);
  const unit = deployed.units[0];
  assert.equal(performAction(deployed, 1, { unitId: unit.id, x: 0, y: 1 }), false);
  assert.equal(performAction(deployed, 1, { unitId: unit.id, x: 0, y: 3 }), true);
  for (const player of [1, 2]) {
    const game = createGame(seed);
    const runner = game.units[(player - 1) * 6];
    const x = player === 1 ? 5 : 1;
    Object.assign(runner, { x, y: 1, location: `${x},1`, move: 1 });
    game.board[1][x] = runner.id;
    game.currentPlayer = player;
    assert.equal(performAction(game, player, { unitId: runner.id, x: player === 1 ? 6 : 0, y: 1 }), true);
    assert.equal(game.gameOver, true);
    assert.equal(game.winner, player);
  }
  const oldGoal = createGame(seed);
  const runner = oldGoal.units[0];
  Object.assign(runner, { x: 5, y: 3, location: "5,3", move: 1 });
  oldGoal.board[3][5] = runner.id;
  assert.equal(performAction(oldGoal, 1, { unitId: runner.id, x: 6, y: 3 }), true);
  assert.equal(oldGoal.gameOver, false);
});

test("the relocated center objective can be attacked after moving", () => {
  const game = createGame("v5-00000020");
  const unit = game.units[0];
  Object.assign(unit, { x: 3, y: 3, location: "3,3", move: 1, dice: ["magic"] });
  game.board[3][3] = unit.id;
  assert.equal(performAction(game, 1, { unitId: unit.id, x: 3, y: 2 }), true);
  assert.equal(game.pendingAttackUnitId, unit.id);
  assert.equal(performAction(game, 1, { unitId: unit.id, x: 3, y: 1 }, rolls([0, 5, 5, 5])), true);
  assert.equal(game.objectives.find((objective) => objective.home === 0).bonus[0], 1);
  assert.equal(game.lastDuel.objective, true);
  assert.deepEqual(game.lastDuel.defenderPosition, { x: 3, y: 1 });
  assert.equal(game.lastDuel.defenderRolls.length, 3);
});

test("corner maps deploy on both adjoining edges and win at the opposite base", () => {
  const seed = "v6-00000048";
  for (const [player, spawns, approach, goal] of [
    [1, [[2, 0], [0, 1]], [5, 6], [6, 6]],
    [2, [[5, 6], [6, 5]], [2, 0], [1, 0]],
  ]) {
    for (const [x, y] of spawns) {
      const game = createGame(seed);
      game.currentPlayer = player;
      const unit = game.units[(player - 1) * 6];
      assert.equal(performAction(game, player, { unitId: unit.id, x, y }), true);
      assert.equal(unit.location, `${x},${y}`);
    }
    const game = createGame(seed);
    game.currentPlayer = player;
    const unit = game.units[(player - 1) * 6];
    Object.assign(unit, { x: approach[0], y: approach[1], location: approach.join(","), move: 1 });
    game.board[unit.y][unit.x] = unit.id;
    assert.equal(performAction(game, player, { unitId: unit.id, x: goal[0], y: goal[1] }), true);
    assert.equal(game.gameOver, true);
  }
});

test("server validates turns and spawn positions", () => {
  const game = createGame("v2-1234abcd");
  const unit = game.units[0];
  unit.move = 2;
  assert.equal(performAction(game, 2, { unitId: unit.id, x: 0, y: 1 }), false);
  assert.equal(performAction(game, 1, { unitId: unit.id, x: 2, y: 1 }), false);
  assert.equal(performAction(game, 1, { unitId: unit.id, x: 0, y: 1 }), true);
  assert.equal(game.board[1][0], unit.id);
  assert.equal(game.currentPlayer, 2);
  assert.equal(game.pendingAttackUnitId, null);
  assert.equal(performAction(game, 1, { unitId: unit.id, endTurn: true }), false);
});

test("deployment ends automatically when another friendly Mythos has no legal action", () => {
  const game = createGame("v2-1234abcd");
  const deployed = game.units[0];
  const stuck = game.units[1];
  Object.assign(stuck, { x: 2, y: 2, location: "2,2", move: 0, dice: ["melee"] });
  game.board[2][2] = stuck.id;
  assert.equal(performAction(game, 1, { unitId: deployed.id, x: 0, y: 1 }), true);
  assert.equal(game.currentPlayer, 2);
  assert.equal(game.pendingAttackUnitId, null);
});

test("deployment keeps the turn when an existing immobile Mythos can attack at range", () => {
  const game = createGame("v2-1234abcd");
  const deployed = game.units[0];
  const archer = game.units[1];
  const defender = game.units[6];
  Object.assign(archer, { x: 2, y: 3, location: "2,3", move: 0, dice: ["ranged"] });
  Object.assign(defender, { x: 4, y: 3, location: "4,3", health: 5, dice: [] });
  game.board[3][2] = archer.id;
  game.board[3][4] = defender.id;
  assert.equal(performAction(game, 1, { unitId: deployed.id, x: 0, y: 1 }), true);
  assert.equal(game.currentPlayer, 1);
  assert.equal(game.pendingAttackUnitId, deployed.id);
  assert.equal(performAction(game, 1, { unitId: archer.id, x: 4, y: 3, attackMode: "ranged" }, rolls([0])), true);
  assert.equal(defender.health, 4);
  assert.equal(game.currentPlayer, 2);
});

test("deployment allows one existing unit to move and attack, but not another deployment or moving the newcomer", () => {
  const game = createGame("v2-1234abcd");
  const deployed = game.units[0];
  const existing = game.units[1];
  const defender = game.units[6];
  Object.assign(existing, { x: 1, y: 3, location: "1,3", move: 1, dice: ["melee"] });
  Object.assign(defender, { x: 3, y: 3, location: "3,3", health: 5, dice: [] });
  game.board[3][1] = existing.id;
  game.board[3][3] = defender.id;
  assert.equal(performAction(game, 1, { unitId: deployed.id, x: 0, y: 1 }), true);
  assert.equal(game.deployedUnitId, deployed.id);
  assert.equal(performAction(game, 1, { unitId: deployed.id, x: 1, y: 1 }), false);
  assert.equal(performAction(game, 1, { unitId: game.units[2].id, x: 0, y: 5 }), false);
  assert.equal(performAction(game, 1, { unitId: existing.id, x: 2, y: 3 }), true);
  assert.equal(game.pendingAttackUnitId, existing.id);
  assert.equal(performAction(game, 1, { unitId: deployed.id, x: 1, y: 1 }), false);
  assert.equal(performAction(game, 1, { unitId: existing.id, x: 3, y: 3 }, rolls([0])), true);
  assert.equal(defender.health, 4);
  assert.equal(game.currentPlayer, 2);
  assert.equal(game.deployedUnitId, null);
});

test("deployment stays on an open eligible objective regardless of speed", () => {
  for (const speed of [1, 2, 3]) {
    const game = createGame("v2-1234abcd");
    const unit = game.units[0];
    unit.move = speed;
    assert.equal(performAction(game, 1, { unitId: unit.id, x: 1, y: 1 }), false);
    assert.equal(performAction(game, 1, { unitId: unit.id, x: 0, y: 1 }), true);
    assert.equal(unit.location, "0,1");
  }
});

test("occupied objectives cannot be used for deployment", () => {
  const game = createGame("v2-1234abcd");
  const unit = game.units[0];
  unit.move = 3;
  for (const [blocker, y] of [[game.units[6], 1], [game.units[1], 5]]) {
    Object.assign(blocker, { x: 0, y, location: `0,${y}` });
    game.board[y][0] = blocker.id;
  }
  assert.equal(performAction(game, 1, { unitId: unit.id, x: 0, y: 1 }), false);
  assert.equal(performAction(game, 1, { unitId: unit.id, x: 0, y: 5 }), false);
  assert.equal(unit.location, null);
});

test("deployment can use a controlled objective and attack from the landing space", () => {
  for (const skip of [false, true]) {
    const game = createGame("v2-1234abcd");
    const attacker = game.units[0];
    const defender = game.units[6];
    Object.assign(attacker, { move: 2, dice: ["ranged"] });
    Object.assign(defender, { x: 5, y: 3, location: "5,3", health: 5, dice: [] });
    game.board[3][5] = defender.id;
    game.objectives.find((objective) => objective.x === 3 && objective.y === 3).owner = 1;
    assert.equal(performAction(game, 1, { unitId: attacker.id, x: 3, y: 3 }), true);
    assert.equal(game.pendingAttackUnitId, attacker.id);
    assert.equal(performAction(game, 1, { unitId: attacker.id, x: 4, y: 3 }), false);
    const action = skip ? { unitId: attacker.id, endTurn: true } : { unitId: attacker.id, x: 5, y: 3, attackMode: "ranged" };
    assert.equal(performAction(game, 1, action, rolls([0])), true);
    assert.equal(attacker.location, "3,3");
    assert.equal(defender.health, skip ? 5 : 4);
    assert.equal(game.currentPlayer, 2);
  }
});

test("speed-one deployment may attack an adjacent enemy", () => {
  const game = createGame("v2-1234abcd");
  const attacker = game.units[0];
  const defender = game.units[6];
  Object.assign(attacker, { move: 1, dice: ["magic"] });
  Object.assign(defender, { x: 1, y: 1, location: "1,1", health: 5, dice: [] });
  game.board[1][1] = defender.id;
  assert.equal(performAction(game, 1, { unitId: attacker.id, x: 0, y: 1 }), true);
  assert.equal(game.pendingAttackUnitId, attacker.id);
  assert.equal(performAction(game, 1, { unitId: attacker.id, x: 1, y: 1 }, rolls([0])), true);
  assert.equal(defender.health, 4);
  assert.equal(game.currentPlayer, 2);
});

test("saved teams produce playable units with the catalog's locked stats", () => {
  const member = (id) => ({ mythosId: id, abilities: [] });
  const teams = [0, 1].map((index) => Array.from({ length: 6 }, () => member(MythosData.catalog[index].id)));
  const game = createServerGame("v2-1234abcd", teams);
  const unit = game.units[0];
  const stats = MythosData.catalog[0].baseStats;
  assert.equal(performAction(game, 1, { unitId: unit.id, x: 0, y: 1 }), true);
  assert.equal(performAction(game, 2, { unitId: game.units[6].id, x: 6, y: 5 }), true);
  assert.equal(performAction(game, 1, { unitId: unit.id, x: 1, y: 1 }), true);
  assert.equal(unit.location, "1,1");
  assert.equal(unit.health, stats.health);
  assert.deepEqual(unit.dice, stats.dice);
  assert.equal(unit.defenseDice, stats.defenseDice);
  assert.equal(unit.move, stats.move);
});

test("server attacks from an adjacent hex and prevents passing through opponents", () => {
  const game = createGame("v2-1234abcd");
  const attacker = game.units[0];
  const defender = game.units[6];
  attacker.x = 3; attacker.y = 3; attacker.location = "3,3"; attacker.move = 2; attacker.dice = ["melee"];
  defender.x = 4; defender.y = 3; defender.location = "4,3"; defender.dice = []; defender.health = 1;
  game.board[3][3] = attacker.id;
  game.board[3][4] = defender.id;
  assert.equal(performAction(game, 1, { unitId: attacker.id, x: 5, y: 3 }), false);
  assert.equal(performAction(game, 1, { unitId: attacker.id, x: 4, y: 3 }, rolls([0, 5, 5])), true);
  assert.equal(defender.alive, false);
  assert.equal(game.board[3][3], attacker.id);
  assert.equal(game.board[3][4], null);
  assert.equal(game.lastDuel.damageToDefender, 1);
  assert.equal(game.lastDuel.defenderHealthBefore, 1);
  assert.deepEqual(game.lastDuel.defenderPosition, { x: 4, y: 3 });
  assert.equal(game.lastDuel.defenderRolls.length, 0);
});

test("server rolls only attack dice for the attacker and defense dice for the defender", () => {
  const game = createGame("v2-1234abcd");
  const attacker = game.units[0];
  const defender = game.units[6];
  attacker.x = 3; attacker.y = 3; attacker.location = "3,3"; attacker.dice = ["melee"]; attacker.defenseDice = 1; attacker.health = 5;
  defender.x = 4; defender.y = 3; defender.location = "4,3"; defender.dice = ["magic"]; defender.defenseDice = 1; defender.health = 5;
  game.board[3][3] = attacker.id;
  game.board[3][4] = defender.id;
  assert.equal(performAction(game, 1, { unitId: attacker.id, x: 4, y: 3 }, rolls([0, 0, 0, 0])), true);
  assert.equal(attacker.health, 5);
  assert.equal(defender.health, 5);
  assert.deepEqual(game.lastDuel.attackerRolls.map((roll) => roll.type), ["melee"]);
  assert.deepEqual(game.lastDuel.defenderRolls.map((roll) => roll.type), ["defense"]);
  assert.equal(game.lastDuel.defenderRolls[0].reason, "blocked attack");
  assert.equal(game.lastDuel.attackerRolls[0].reason, "block");
  assert.equal(game.lastDuel.damageToAttacker, 0);
});

test("misses keep both units alive and reaching the opposing goal ends the game", () => {
  const game = createGame("v2-1234abcd");
  const attacker = game.units[0];
  const defender = game.units[6];
  attacker.x = 3; attacker.y = 3; attacker.location = "3,3"; attacker.dice = ["melee"];
  defender.x = 4; defender.y = 3; defender.location = "4,3"; defender.dice = ["melee"];
  game.board[3][3] = attacker.id;
  game.board[3][4] = defender.id;
  assert.equal(performAction(game, 1, { unitId: attacker.id, x: 4, y: 3 }, rolls([5, 5, 5])), true);
  assert.equal(attacker.alive, true);
  assert.equal(defender.alive, true);
  assert.equal(game.board[3][3], attacker.id);
  assert.equal(game.board[3][4], defender.id);
  assert.equal(game.lastDuel.damageToAttacker, 0);
  assert.equal(game.lastDuel.damageToDefender, 0);
  const goalGame = createGame("1234abcd");
  const runner = goalGame.units[0];
  runner.x = 5; runner.y = 3; runner.location = "5,3";
  goalGame.board[3][5] = runner.id;
  assert.equal(performAction(goalGame, 1, { unitId: runner.id, x: 6, y: 3 }), true);
  assert.equal(goalGame.gameOver, true);
});

test("approaching attacker stays adjacent after the attack", () => {
  for (const [indices, defenderAlive] of [[[0], false], [[5], true]]) {
    const game = createGame("v2-1234abcd");
    const attacker = game.units[0];
    const defender = game.units[6];
    attacker.x = 1; attacker.y = 3; attacker.location = "1,3"; attacker.move = 3; attacker.dice = ["melee"]; attacker.health = 1;
    defender.x = 3; defender.y = 3; defender.location = "3,3"; defender.dice = ["melee"]; defender.health = 1;
    game.board[3][1] = attacker.id;
    game.board[3][3] = defender.id;
    assert.equal(performAction(game, 1, { unitId: attacker.id, x: 3, y: 3 }, rolls(indices)), true);
    assert.equal(attacker.alive, true);
    assert.equal(defender.alive, defenderAlive);
    assert.equal(game.board[3][2], attacker.id);
    assert.deepEqual(game.lastDuel.attackerPosition, { x: 2, y: 3 });
    assert.equal(game.board[3][3], defenderAlive ? defender.id : null);
    assert.equal(game.board[3][1], null);
  }
});

test("defeating a defender on the goal does not move the attacker onto it", () => {
  const game = createGame("v2-1234abcd");
  const attacker = game.units[0];
  const defender = game.units[6];
  attacker.x = 5; attacker.y = 3; attacker.location = "5,3"; attacker.dice = ["melee"];
  defender.x = 6; defender.y = 3; defender.location = "6,3"; defender.dice = []; defender.health = 1;
  game.board[3][5] = attacker.id;
  game.board[3][6] = defender.id;
  assert.equal(performAction(game, 1, { unitId: attacker.id, x: 6, y: 3 }, rolls([0, 5, 5])), true);
  assert.equal(game.board[3][5], attacker.id);
  assert.equal(game.board[3][6], null);
  assert.equal(game.gameOver, false);
});

test("ranged combat from two hexes keeps position and disables close-range hits", () => {
  const game = createGame("v2-1234abcd");
  const attacker = game.units[0];
  const defender = game.units[6];
  attacker.x = 1; attacker.y = 3; attacker.location = "1,3"; attacker.dice = ["ranged", "melee", "magic"];
  defender.x = 3; defender.y = 3; defender.location = "3,3"; defender.dice = ["melee"]; defender.health = 5;
  game.board[3][1] = attacker.id;
  game.board[3][3] = defender.id;
  assert.equal(performAction(game, 1, { unitId: attacker.id, x: 3, y: 3, attackMode: "invalid" }), false);
  attacker.dice = ["melee", "magic"];
  assert.equal(performAction(game, 1, { unitId: attacker.id, x: 3, y: 3, attackMode: "ranged" }), false);
  attacker.dice = ["ranged", "melee", "magic"];
  assert.equal(performAction(game, 1, { unitId: attacker.id, x: 3, y: 3, attackMode: "ranged" }, rolls([0, 0, 0, 0, 5])), true);
  assert.equal(attacker.location, "1,3");
  assert.deepEqual(game.lastDuel.attackerPosition, { x: 1, y: 3 });
  assert.equal(defender.health, 3);
  assert.equal(game.lastDuel.damageToAttacker, 0);
  assert.equal(game.lastDuel.range, 2);
});

test("defeating the final defender wins without a counterattack", () => {
  const game = createGame("v2-1234abcd");
  const attacker = game.units[0];
  const defender = game.units[6];
  for (const unit of game.units) if (unit !== attacker && unit !== defender) unit.alive = false;
  attacker.x = 3; attacker.y = 3; attacker.location = "3,3"; attacker.dice = ["melee"]; attacker.health = 1;
  defender.x = 4; defender.y = 3; defender.location = "4,3"; defender.dice = ["melee"]; defender.health = 1;
  game.board[3][3] = attacker.id;
  game.board[3][4] = defender.id;
  assert.equal(performAction(game, 1, { unitId: attacker.id, x: 4, y: 3 }, rolls([0, 0, 5])), true);
  assert.equal(game.gameOver, true);
  assert.equal(game.winner, 1);
  assert.match(game.message, /Player 1 wins/);
  assert.equal(attacker.alive, true);
  assert.equal(defender.alive, false);
});

test("the server reports the player who wins by mana", () => {
  const game = createGame("v2-1234abcd");
  const first = game.units[0];
  const second = game.units[6];
  Object.assign(second, { x: 6, y: 1, location: "6,1" });
  game.board[1][6] = second.id;
  game.mana = [0, 29];
  game.pendingAttackUnitId = first.id;
  assert.equal(performAction(game, 1, { unitId: first.id, endTurn: true }), true);
  assert.equal(game.gameOver, true);
  assert.equal(game.winner, 2);
});

test("moving next to an enemy allows one attack or ending the turn", () => {
  const game = createGame("v2-1234abcd");
  const attacker = game.units[0];
  const defender = game.units[6];
  attacker.x = 0; attacker.y = 3; attacker.location = "0,3"; attacker.move = 2; attacker.dice = ["melee"]; attacker.health = 5;
  defender.x = 3; defender.y = 3; defender.location = "3,3"; defender.dice = ["melee"]; defender.health = 5;
  game.board[3][0] = attacker.id;
  game.board[3][3] = defender.id;
  assert.equal(performAction(game, 1, { unitId: attacker.id, x: 2, y: 3 }), true);
  assert.equal(game.currentPlayer, 1);
  assert.equal(game.pendingAttackUnitId, attacker.id);
  assert.equal(performAction(game, 1, { unitId: attacker.id, x: 1, y: 3 }), false);
  assert.equal(performAction(game, 1, { unitId: game.units[1].id, x: 0, y: 1 }), false);
  assert.equal(performAction(game, 1, { unitId: attacker.id, x: 3, y: 3 }, rolls([0, 0, 5])), true);
  assert.equal(attacker.location, "2,3");
  assert.equal(game.pendingAttackUnitId, null);
  assert.equal(game.currentPlayer, 2);
  assert.equal(attacker.health, 5);
  assert.equal(defender.health, 4);
});

test("post-move ranged attacks use the final position and may be skipped", () => {
  for (const skip of [false, true]) {
    const game = createGame("v2-1234abcd");
    const attacker = game.units[0];
    const defender = game.units[6];
    attacker.x = 0; attacker.y = 3; attacker.location = "0,3"; attacker.move = 2; attacker.dice = ["ranged"]; attacker.health = 5;
    defender.x = 4; defender.y = 3; defender.location = "4,3"; defender.dice = []; defender.health = 5;
    game.board[3][0] = attacker.id;
    game.board[3][4] = defender.id;
    assert.equal(performAction(game, 1, { unitId: attacker.id, x: 2, y: 3 }), true);
    assert.equal(game.pendingAttackUnitId, attacker.id);
    assert.equal(performAction(game, 1, { unitId: attacker.id, x: 4, y: 3 }), false);
    const action = skip ? { unitId: attacker.id, endTurn: true } : { unitId: attacker.id, x: 4, y: 3, attackMode: "ranged" };
    assert.equal(performAction(game, 1, action, rolls([0, 5, 5])), true);
    assert.equal(attacker.location, "2,3");
    assert.equal(defender.health, skip ? 5 : 4);
    assert.equal(game.currentPlayer, 2);
    assert.equal(game.pendingAttackUnitId, null);
  }
});
test("objectives: home tiles are always deployable, center needs control, mana accrues per turn", () => {
  const MythosObjectives = require("../objectives");
  const game = createGame("v2-1234abcd");
  assert.deepEqual(game.mana, [0, 1]);
  assert.equal(performAction(game, 1, { unitId: game.units[0].id, x: 3, y: 3 }), false);
  assert.equal(performAction(game, 1, { unitId: game.units[0].id, x: 6, y: 1 }), false);
  assert.equal(performAction(game, 1, { unitId: game.units[0].id, x: 0, y: 1 }), true);
  assert.deepEqual(game.mana, [0, 1]);
  assert.equal(performAction(game, 2, { unitId: game.units[6].id, x: 6, y: 1 }), true);
  assert.deepEqual(game.mana, [1, 1]);
  assert.equal(MythosObjectives.objectiveAt(game, 3, 3).owner, 0);
});

test("objectives: adjacent Mythos take control and can deploy there; leaving gives it up", () => {
  const MythosObjectives = require("../objectives");
  const game = createGame("v2-1234abcd");
  const center = MythosObjectives.objectiveAt(game, 3, 3);
  const one = game.units[0];
  Object.assign(one, { x: 3, y: 2, location: "3,2" });
  game.board[2][3] = one.id;
  MythosObjectives.updateControl(game);
  assert.equal(center.owner, 1);
  assert.equal(MythosObjectives.canDeployAt(game, 1, 3, 3), true);
  assert.equal(MythosObjectives.canDeployAt(game, 2, 3, 3), false);
  game.board[2][3] = null;
  Object.assign(one, { x: null, y: null, location: null });
  MythosObjectives.updateControl(game);
  assert.equal(center.owner, 1);
  const two = game.units[6];
  Object.assign(two, { x: 4, y: 3, location: "4,3" });
  MythosObjectives.updateControl(game);
  assert.equal(center.owner, 2);
});

test("objectives: damaging one adds a permanent point and 25 mana wins", () => {
  const MythosObjectives = require("../objectives");
  const MythosCombat = require("../combat");
  const game = createGame("v2-1234abcd");
  const unit = game.units[0];
  Object.assign(unit, { x: 3, y: 2, location: "3,2", dice: ["melee", "melee", "melee"] });
  const center = MythosObjectives.objectiveAt(game, 3, 3);
  const result = MythosObjectives.attack(game, MythosCombat, unit, center, rolls([3, 3, 3, 5, 5, 5]));
  assert.equal(result.hit, true);
  assert.equal(center.bonus[0], 1);
  unit.x = 0; unit.y = 0;
  assert.equal(MythosObjectives.points(game, center, 1), 1);
  game.mana = [24, 0];
  assert.equal(MythosObjectives.startTurn(game, 1), 1);
});

test("objectives: blocked home objectives stop base mana; center control adds one", () => {
  const MythosObjectives = require("../objectives");
  const game = createGame("v2-1234abcd");
  const place = (unit, x, y) => Object.assign(unit, { x, y, location: `${x},${y}` });
  place(game.units[0], 3, 5);
  assert.equal(MythosObjectives.manaGain(game, 1), 1);
  place(game.units[6], 0, 1);
  assert.equal(MythosObjectives.manaGain(game, 1), 1);
  place(game.units[7], 0, 5);
  assert.equal(MythosObjectives.manaGain(game, 1), 0);
  place(game.units[0], 3, 2);
  MythosObjectives.updateControl(game);
  assert.equal(MythosObjectives.manaGain(game, 1), 1);
});

test("objectives: home objectives cannot be attacked", () => {
  const MythosObjectives = require("../objectives");
  const game = createGame("v2-1234abcd");
  const unit = game.units[0];
  Object.assign(unit, { x: 1, y: 1, location: "1,1", dice: ["melee", "melee", "melee"] });
  assert.deepEqual(MythosObjectives.attackableObjectives(game, unit), []);
});
