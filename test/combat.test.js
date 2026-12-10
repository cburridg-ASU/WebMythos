const test = require("node:test");
const assert = require("node:assert/strict");
const combat = require("../combat");

function rolls(indices) {
  let index = 0;
  return () => (indices[index++] ?? 5) / 6;
}

test("dice have the requested six faces", () => {
  assert.deepEqual(combat.DIE_SIDES.melee, ["melee", "melee", "melee", "melee", "defense", "miss"]);
  assert.deepEqual(combat.DIE_SIDES.ranged, ["ranged", "ranged", "ranged", "defense", "miss", "miss"]);
  assert.deepEqual(combat.DIE_SIDES.magic, ["magic", "magic", "magic", "miss", "miss", "miss"]);
  assert.deepEqual(combat.DIE_SIDES.defense, ["defense", "defense", "defense", "miss", "miss", "miss"]);
});

test("opposing counters cancel one-for-one", () => {
  for (const [stronger, weaker] of combat.CANCELLATIONS) {
    const result = combat.resolve([stronger], [weaker], 1, rolls([0, 0, 5]));
    assert.equal(result.attacker[0].reason, weaker);
    assert.equal(result.defender[0].reason, stronger);
    assert.equal(result.damageToAttacker, 0);
    assert.equal(result.damageToDefender, 0);
    const reversed = combat.resolve([weaker], [stronger], 1, rolls([0, 0, 5]));
    assert.equal(reversed.attacker[0].reason, stronger);
    assert.equal(reversed.defender[0].reason, weaker);
    assert.equal(reversed.damageToAttacker, 0);
    assert.equal(reversed.damageToDefender, 0);
  }
});

test("both sides can deal damage and defender receives an extra die", () => {
  const result = combat.resolve(["melee", "melee"], ["melee"], 1, rolls([0, 0, 0, 5]));
  assert.equal(result.damageToAttacker, 1);
  assert.equal(result.damageToDefender, 2);
  assert.equal(result.defender.length, 2);
  assert.equal(result.defender[1].bonus, true);
});

test("ranged combat suppresses melee and magic hits but keeps defense", () => {
  const result = combat.resolve(["melee", "magic", "ranged"], ["defense"], 2, rolls([0, 0, 0, 0, 5]));
  assert.equal(result.attacker[0].reason, "range");
  assert.equal(result.attacker[1].reason, "range");
  assert.equal(result.attacker[2].reason, "defense");
  assert.equal(result.damageToDefender, 0);
});

test("random stats assign 2 to 5 health and 2 to 6 dice with an attack", () => {
  for (const value of [0, 0.25, 0.5, 0.999]) {
    const stats = combat.randomStats(() => value);
    assert.ok(stats.health >= 2 && stats.health <= 5);
    assert.equal(stats.health, stats.maxHealth);
    assert.ok(stats.dice.length >= 2 && stats.dice.length <= 6);
    assert.ok(stats.dice.some((die) => die !== "defense"));
  }
});

test("hex range and simultaneous damage include mutual defeat", () => {
  assert.equal(combat.hexDistance({ x: 3, y: 3 }, { x: 4, y: 3 }), 1);
  assert.equal(combat.hexDistance({ x: 3, y: 3 }, { x: 5, y: 3 }), 2);
  const attacker = { name: "One", health: 1 };
  const defender = { name: "Two", health: 1 };
  const result = combat.applyDamage(attacker, defender, { damageToAttacker: 1, damageToDefender: 2 });
  assert.equal(attacker.health, 0);
  assert.equal(defender.health, 0);
  assert.equal(result.attackerDefeated, true);
  assert.equal(result.defenderDefeated, true);
});

test("a melee die's block face is unusable at ranged distance", () => {
  const result = combat.resolve(["melee"], ["ranged"], 2, rolls([4, 0, 5]));
  assert.equal(result.attacker[0].face, "defense");
  assert.equal(result.attacker[0].reason, "range");
  assert.equal(result.damageToAttacker, 1);
});

test("each rolled result cancels at most one result using the documented priority", () => {
  const result = combat.resolve(["magic"], ["ranged", "defense"], 1, rolls([0, 0, 0, 5]));
  assert.equal(result.attacker[0].reason, "defense");
  assert.equal(result.defender[1].reason, "magic");
  assert.equal(result.defender[0].canceled, false);
  assert.equal(result.damageToAttacker, 1);
  assert.equal(result.damageToDefender, 0);
});