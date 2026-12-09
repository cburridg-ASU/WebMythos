const test = require("node:test");
const assert = require("node:assert/strict");
const { createGame, performAction } = require("../server");

test("server validates turns and spawn positions", () => {
  const game = createGame("v2-1234abcd");
  const unit = game.units[0];
  assert.equal(performAction(game, 2, { unitId: unit.id, x: 0, y: 1 }), false);
  assert.equal(performAction(game, 1, { unitId: unit.id, x: 2, y: 1 }), false);
  assert.equal(performAction(game, 1, { unitId: unit.id, x: 0, y: 1 }), true);
  assert.equal(game.board[1][0], unit.id);
  assert.equal(game.currentPlayer, 2);
});

test("server resolves duels and prevents passing through opponents", () => {
  const game = createGame("v2-1234abcd");
  const attacker = game.units[0];
  const defender = game.units[6];
  attacker.x = 3; attacker.y = 3; attacker.location = "3,3"; attacker.move = 2; attacker.faces = [6];
  defender.x = 4; defender.y = 3; defender.location = "4,3"; defender.faces = [0];
  game.board[3][3] = attacker.id;
  game.board[3][4] = defender.id;
  assert.equal(performAction(game, 1, { unitId: attacker.id, x: 5, y: 3 }), false);
  assert.equal(performAction(game, 1, { unitId: attacker.id, x: 4, y: 3 }), true);
  assert.equal(defender.alive, false);
  assert.equal(game.board[3][4], attacker.id);
  assert.equal(game.lastDuel.attacker, 6);
  assert.equal(game.lastDuel.defender, "×");
});

test("defender wins ties and reaching the opposing goal ends the game", () => {
  const game = createGame("v2-1234abcd");
  const attacker = game.units[0];
  const defender = game.units[6];
  attacker.x = 3; attacker.y = 3; attacker.location = "3,3"; attacker.faces = [4];
  defender.x = 4; defender.y = 3; defender.location = "4,3"; defender.faces = [4];
  game.board[3][3] = attacker.id;
  game.board[3][4] = defender.id;
  assert.equal(performAction(game, 1, { unitId: attacker.id, x: 4, y: 3 }), true);
  assert.equal(attacker.alive, false);
  assert.equal(defender.alive, true);
  const goalGame = createGame("1234abcd");
  const runner = goalGame.units[0];
  runner.x = 5; runner.y = 3; runner.location = "5,3";
  goalGame.board[3][5] = runner.id;
  assert.equal(performAction(goalGame, 1, { unitId: runner.id, x: 6, y: 3 }), true);
  assert.equal(goalGame.gameOver, true);
});