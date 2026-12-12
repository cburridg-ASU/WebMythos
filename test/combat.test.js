const test = require("node:test");
const assert = require("node:assert/strict");
const combat = require("../combat");

function rolls(indices) {
  let index = 0;
  return () => (indices[index++] ?? 5) / 6;
}

function unit(dice, defenseDice = 0) {
  return { dice, defenseDice };
}

test("dice have the requested six faces", () => {
  assert.deepEqual(combat.DIE_SIDES.melee, ["1", "1", "1", "2", "miss", "miss"]);
  assert.deepEqual(combat.DIE_SIDES.ranged, ["1", "2", "half", "half", "miss", "miss"]);
  assert.deepEqual(combat.DIE_SIDES.magic, ["1", "1", "1", "miss", "miss", "miss"]);
  assert.deepEqual(combat.DIE_SIDES.defense, ["block", "block", "block", "miss", "miss", "miss"]);
});

test("random stats reach both inclusive dice limits and contain only attack types", () => {
  for (const [value, attack, defense] of [[0, 3, 2], [0.999, 8, 7]]) {
    const stats = combat.randomStats(() => value);
    assert.equal(stats.health, stats.maxHealth);
    assert.equal(stats.dice.length, attack);
    assert.equal(stats.defenseDice, defense);
    assert.ok(stats.dice.every((die) => combat.DIE_TYPES.includes(die)));
  }
});

test("mixed attack types occur at the 5% threshold with a strict minority secondary type", () => {
  let mixed = 0;
  for (let trial = 0; trial < 1000; trial += 1) {
    let index = 0;
    const stats = combat.randomStats(() => index++ === 4 ? trial / 1000 : 0.5);
    if (new Set(stats.dice).size === 2) mixed += 1;
  }
  assert.equal(mixed, 50);

  for (let count = 3; count <= 8; count += 1) {
    for (let primary = 0; primary < 3; primary += 1) {
      for (const secondaryChoice of [0, 0.999]) {
        for (const countChoice of [0, 0.999]) {
          const values = [0.5, (count - 3) / 6, 0.5, primary / 3, 0, secondaryChoice, countChoice];
          let index = 0;
          const { dice } = combat.randomStats(() => values[index++]);
          const types = [...new Set(dice)];
          assert.equal(dice.length, count);
          assert.equal(types.length, 2);
          assert.equal(types[0], combat.DIE_TYPES[primary]);
          assert.notEqual(types[0], types[1]);
          assert.equal(dice.filter((type) => type === types[1]).length, countChoice === 0 ? 1 : Math.floor((count - 1) / 2));
        }
      }
    }
  }
});

test("defense blocks highest damage dice and magic ignores blocks", () => {
  const result = combat.resolve(unit(["melee", "melee", "magic"], 1), unit(["magic"], 2), 1, rolls([0, 3, 0, 0, 0]));
  assert.equal(result.attacker[0].reason, "block");
  assert.equal(result.attacker[1].reason, "block");
  assert.equal(result.damageToDefender, 1);
  assert.equal(result.damageToAttacker, 0);
  assert.ok(result.defender.every((die) => die.type === "defense"));
});

test("a single block selects the highest damage after type bonuses", () => {
  const result = combat.resolve(unit(["melee", "ranged"]), unit(["melee"], 1), 1, rolls([3, 1, 0]));
  assert.equal(result.attacker[1].reason, "block");
  assert.equal(result.damageToDefender, 2);
});

test("ranged halves pair after blocks and before doubling against melee", () => {
  for (const [count, blocks, expected] of [[1, 0, 0], [2, 0, 2], [3, 0, 2], [2, 1, 0], [4, 1, 2]]) {
    const result = combat.resolve(unit(Array(count).fill("ranged")), unit(["melee"], blocks), 1, rolls([...Array(count).fill(2), ...Array(blocks).fill(0)]));
    assert.equal(result.damageToDefender, expected);
  }
  const noBonus = combat.resolve(unit(["ranged", "ranged"]), unit(["magic"]), 1, rolls([2, 3, 5]));
  assert.equal(noBonus.damageToDefender, 1);
});

test("melee doubles against magic and magic has no bonus against ranged", () => {
  const result = combat.resolve(unit(["melee", "ranged"]), unit(["magic"]), 1, rolls([3, 0]));
  assert.equal(result.damageToDefender, 5);
  assert.equal(result.damageToAttacker, 0);
  const magic = combat.resolve(unit(["magic"]), unit(["ranged"], 1), 1, rolls([0, 0]));
  assert.equal(magic.damageToDefender, 1);
});

test("at distance two only ranged attack dice work and defense still rolls", () => {
  const result = combat.resolve(unit(["melee", "magic", "ranged"], 1), unit(["ranged", "melee"], 1), 2, rolls([0, 0, 0, 5]));
  assert.equal(result.attacker[0].reason, "range");
  assert.equal(result.attacker[1].reason, "range");
  assert.equal(result.defender[0].type, "defense");
  assert.equal(result.damageToDefender, 2);
  assert.equal(result.damageToAttacker, 0);
});

test("only attacker attack dice and defender defense dice are rolled", () => {
  let calls = 0;
  const result = combat.resolve(unit(["melee"], 7), unit(["magic", "magic", "ranged"], 2), 1, () => { calls += 1; return 0; });
  assert.equal(calls, 3);
  assert.deepEqual(result.attacker.map((die) => die.type), ["melee"]);
  assert.deepEqual(result.defender.map((die) => die.type), ["defense", "defense"]);
  assert.equal(result.damageToAttacker, 0);
  assert.equal(result.damageToDefender, 0);
});

test("hex range and damage application", () => {
  assert.equal(combat.hexDistance({ x: 3, y: 3 }, { x: 4, y: 3 }), 1);
  assert.equal(combat.hexDistance({ x: 3, y: 3 }, { x: 5, y: 3 }), 2);
  const attacker = { name: "One", health: 1 };
  const defender = { name: "Two", health: 1 };
  const result = combat.applyDamage(attacker, defender, { damageToAttacker: 0, damageToDefender: 2 });
  assert.equal(attacker.health, 1);
  assert.equal(defender.health, 0);
  assert.equal(result.attackerDefeated, false);
  assert.equal(result.defenderDefeated, true);
});
