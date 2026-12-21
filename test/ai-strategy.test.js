const test = require("node:test");
const assert = require("node:assert/strict");
const AI = require("../ai-strategy");
const objectives = require("../objectives");

function unit(id, player, x, y, dice = ["melee", "melee", "melee"]) {
  return { id, player, x, y, location: `${x},${y}`, alive: true, move: 2, health: 3, defenseDice: 2, dice };
}

function game(units, owner = 1, mana = [20, 10]) {
  return {
    units, mana,
    positions: { goals: { 1: { x: 6, y: 3 }, 2: { x: 0, y: 3 } } },
    objectives: [
      { x: 0, y: 1, home: 1, owner: 1, bonus: [0, 0] },
      { x: 0, y: 5, home: 1, owner: 1, bonus: [0, 0] },
      { x: 6, y: 1, home: 2, owner: 2, bonus: [0, 0] },
      { x: 6, y: 5, home: 2, owner: 2, bonus: [0, 0] },
      { x: 3, y: 3, home: 0, owner, bonus: [0, 0] },
    ],
  };
}

function options(entries) {
  return (selected) => new Map((entries[selected.id] || []).map((option, index) => [index, option]));
}

test("the AI contests the center during a losing mana race while keeping its goal defender", () => {
  const enemy = unit("center", 1, 3, 3);
  const rusher = unit("rusher", 1, 6, 2);
  const defender = unit("defender", 2, 6, 3);
  const mover = unit("mover", 2, 5, 3);
  const state = game([enemy, rusher, defender, mover]);
  const reachable = options({ defender: [{ x: 4, y: 3 }], mover: [{ x: 4, y: 3 }, { x: 6, y: 2, occupant: rusher, approach: { x: 5, y: 3 } }] });
  const action = AI.centerAction(state, { style: "defensive" }, [defender, mover], [], [], defender, reachable, options({}));
  assert.equal(AI.manaRace(state).threatened, true);
  assert.equal(action.type, "move");
  assert.equal(action.unit, mover);
  assert.deepEqual([action.x, action.y], [4, 3]);
  mover.x = action.x;
  mover.y = action.y;
  objectives.updateControl(state);
  assert.equal(state.objectives.find((objective) => !objective.home).owner, 1, "a tie does not retake the center");
});

test("a threatened goal defender stays put when it is the only unit available", () => {
  const defender = unit("defender", 2, 6, 3);
  const state = game([unit("center", 1, 3, 3), unit("rusher", 1, 6, 2), defender]);
  const action = AI.centerAction(state, { style: "mana" }, [defender], [], [], defender, options({ defender: [{ x: 4, y: 3 }] }), options({}));
  assert.equal(action, null);
});

test("a mana-focused AI takes an unclaimed center even before a mana deficit", () => {
  const mover = unit("mover", 2, 5, 3);
  const state = game([unit("enemy", 1, 0, 1), mover], 0, [0, 1]);
  const action = AI.centerAction(state, { style: "mana" }, [mover], [], [], null, options({ mover: [{ x: 4, y: 3 }] }), options({}));
  assert.equal(action.type, "move");
  assert.deepEqual([action.x, action.y], [4, 3]);
  assert.equal(AI.centerPriority(state, { style: "defensive" }), false);
});

test("the AI moves before attacking the center when a permanent point can reverse control", () => {
  const enemy = unit("enemy", 1, 2, 3);
  enemy.health = 1;
  const attacker = unit("attacker", 2, 4, 3, ["ranged", "ranged", "ranged"]);
  const state = game([enemy, attacker]);
  const objective = { x: 3, y: 3, objective: true };
  const rival = { x: 2, y: 3, occupant: enemy, ranged: true };
  const targets = new Map([["enemy", rival], ["center", objective]]);
  const action = AI.centerAction(state, { style: "defensive" }, [attacker], [], [], null, options({ attacker: [{ x: 4, y: 2 }] }), () => targets);
  assert.equal(action.type, "move");
  assert.deepEqual([action.x, action.y], [4, 2]);
  assert.equal(AI.bestTarget(state, attacker, targets, { style: "defensive" }), objective);
});

test("home threats are attacked by the strongest available unit without moving the blocker", () => {
  const enemy = unit("enemy", 1, 6, 2);
  enemy.defenseDice = 0;
  const blocker = unit("blocker", 2, 6, 3);
  const striker = unit("striker", 2, 5, 2, ["magic", "magic", "magic", "magic", "magic", "magic"]);
  const state = game([enemy, blocker, striker]);
  const target = { x: 6, y: 2, occupant: enemy, approach: { x: 5, y: 2 } };
  const result = AI.bestHomeAttack(state, [blocker, striker], blocker, options({ striker: [target] }), options({ blocker: [{ ...target, approach: { x: 6, y: 3 } }] }));
  assert.equal(result.unit, striker);
  assert.equal(result.target.occupant, enemy);
});

test("an unguarded goal can be defended by deploying a unit able to attack its immediate threat", () => {
  const enemy = unit("rusher", 1, 6, 2);
  const bench = unit("bench", 2, null, null, ["magic", "magic", "magic"]);
  bench.location = null;
  const state = game([enemy, bench]);
  const action = AI.bestHomeDeployment(state, [bench], [{ x: 6, y: 1 }, { x: 6, y: 5 }]);
  assert.equal(action.unit, bench);
  assert.deepEqual([action.x, action.y], [6, 1]);
});

test("the mana race ignores players who cannot earn mana", () => {
  const state = game([unit("ai", 2, 6, 3)], 1);
  assert.equal(AI.manaRace(state).threatened, false);
});

test("the player wins an equally timed mana race because their next turn comes first", () => {
  const state = game([unit("enemy", 1, 3, 3), unit("ai", 2, 6, 3)], 1, [26, 28]);
  assert.deepEqual([AI.manaRace(state).playerTurns, AI.manaRace(state).aiTurns], [2, 2]);
  assert.equal(AI.manaRace(state).threatened, true);
  state.mana[1] = 29;
  assert.equal(AI.manaRace(state).threatened, false);
});

test("permanent enemy points do not prevent advancing toward the center", () => {
  const mover = unit("mover", 2, 6, 1);
  const state = game([unit("enemy", 1, 3, 3), mover]);
  state.objectives.find((objective) => !objective.home).bonus[0] = 3;
  const action = AI.centerAction(state, { style: "defensive" }, [mover], [], [], null, options({ mover: [{ x: 5, y: 2 }] }), options({}));
  assert.equal(action.type, "move");
  assert.deepEqual([action.x, action.y], [5, 2]);
});

test("center planning handles no legal moves or reinforcements", () => {
  const defender = unit("defender", 2, 6, 3);
  const state = game([unit("enemy", 1, 3, 3), defender]);
  assert.equal(AI.centerAction(state, { style: "mana" }, [defender], [], [], defender, options({}), options({})), null);
});
