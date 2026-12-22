const test = require("node:test");
const assert = require("node:assert/strict");
const combat = require("../combat");
const presentation = require("../combat-presentation");

function duel(overrides = {}) {
  return {
    attackerName: "Attacker", defenderName: "Defender", defenderHealth: 3,
    attackerRolls: [], defenderRolls: [], damageToDefender: 0, outcome: "Defender takes damage.",
    ...overrides,
  };
}

test("presentation pairs real blocked dice and distinguishes misses, range, hits and unused blocks", () => {
  const rolls = [0, 4, 0, 0, 0, 0, 0];
  const result = combat.resolve(
    { dice: ["melee", "melee", "magic", "ranged"] },
    { defenseDice: 3, dice: [] },
    1,
    () => rolls.shift() / 6,
  );
  const fight = duel({ attackerRolls: result.attacker, defenderRolls: result.defender, damageToDefender: result.damageToDefender });
  const snapshot = structuredClone(fight);
  const plan = presentation.plan(fight);
  assert.deepEqual(plan.projectiles.map(({ kind }) => kind), ["block", "miss", "hit", "block"]);
  assert.deepEqual(plan.waves.map(({ type, dice }) => [type, dice.map(({ index, kind }) => [index, kind])]), [
    ["melee", [[0, "block"], [1, "miss"]]],
    ["magic", [[2, "hit"]]],
    ["ranged", [[3, "block"]]],
  ]);
  assert.deepEqual(plan.projectiles.filter(({ kind }) => kind === "block").map(({ defenseIndex }) => defenseIndex), [0, 1]);
  assert.deepEqual(plan.unusedBlocks.map(({ index }) => index), [2]);
  assert.equal(plan.outcome, "hit");
  assert.deepEqual(fight, snapshot);
});

test("presentation distinguishes blocked, missed, out-of-range, zero-damage and defeated results", () => {
  const blocked = duel({ attackerRolls: [{ type: "melee", face: "1", reason: "block" }] });
  const missed = duel({ attackerRolls: [{ type: "melee", face: "miss", reason: "miss" }] });
  const outOfRange = duel({ attackerRolls: [{ type: "magic", face: "1", reason: "range" }] });
  const half = duel({ attackerRolls: [{ type: "ranged", face: "half", reason: null }] });
  const defeated = duel({ attackerRolls: [{ type: "magic", face: "1", reason: null }], damageToDefender: 2, defenderHealth: 0 });
  for (const [fight, expected] of [[blocked, "blocked"], [missed, "miss"], [outOfRange, "range"], [half, "no-damage"], [defeated, "defeated"]]) {
    assert.equal(presentation.plan(fight).outcome, expected);
  }
  assert.equal(presentation.plan({ ...defeated, objective: true }).outcome, "hit");
  assert.match(presentation.describe(blocked, "blocked"), /blocked/i);
  assert.match(presentation.describe(missed, "miss"), /missed/i);
  assert.match(presentation.describe(half, "no-damage"), /no damage/i);
});
