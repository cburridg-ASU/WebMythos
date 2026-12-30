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

test("curse tokens affect dice and silence passives", () => {
  const mythos = { ...unit(["melee", "melee", "ranged", "magic"], 4), alive: true,
    abilities: [{ name: "Monstrosity", cost: "Passive", text: "At the start of the game change this Mythos's attack dice count to 12 melee dice, but this Mythos cannot move and attack on the same turn" }] };
  mythos.abilities = [];
  mythos.equipment = { cardId: "token:burned", owner: 2 };
  assert.deepEqual(combat.attackDice(mythos), ["ranged", "magic"]);
  mythos.equipment = { cardId: "token:freezing", owner: 2 };
  assert.equal(combat.defenseDice(mythos), 0);
  mythos.abilities = [{ name: "Monstrosity", cost: "Passive", text: "At the start of the game change this Mythos's attack dice count to 12 melee dice, but this Mythos cannot move and attack on the same turn" }];
  mythos.equipment = { cardId: "token:silenced", owner: 2 };
  assert.equal(combat.attackDice(mythos).length, 4);
  mythos.equipment = { cardId: "token:decay", owner: 2 };
  assert.equal(combat.defenseDice(mythos), 4);
});

test("Aura Break suppresses other auras only while its unsilenced owner is on the field", () => {
  const auraBreak = { name: "Aura Break", cost: "Passive", text: "All aura abilties have no effect (except this ability)" };
  const source = { alive: true, location: "1,1", abilities: [auraBreak] };
  const game = { units: [source] };
  assert.equal(combat.isAbilityImplemented(auraBreak), true);
  assert.equal(combat.auraSuppressed(game, { name: "Hunters Aura" }), true);
  assert.equal(combat.auraSuppressed(game, auraBreak), false);
  source.equipment = { cardId: "token:silenced", owner: 2 };
  assert.equal(combat.auraSuppressed(game, { name: "Hunters Aura" }), false);
  source.equipment = null;
  source.location = null;
  assert.equal(combat.auraSuppressed(game, { name: "Hunters Aura" }), false);
});

test("random stats reach both inclusive dice limits and contain only attack types", () => {
  for (const [value, attack, defense] of [[0, 3, 2], [0.999, 6, 5]]) {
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

  for (let count = 3; count <= 6; count += 1) {
    for (let primary = 0; primary < 3; primary += 1) {
      for (const secondaryChoice of [0, 0.999]) {
        for (const countChoice of [0, 0.999]) {
          const values = [0.5, (count - 3) / 4, 0.5, primary / 3, 0, secondaryChoice, countChoice];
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

test("Destructo Disk permits only magic and ranged dice at range two, including through blocks", () => {
  const attacker = { ...unit(["melee", "magic", "ranged"]), abilities: [{ name: "Destructo Disk", text: "Fiascos magic dice can be used as if they were ranged attacks.", cost: "Passive" }] };
  const result = combat.resolve(attacker, unit([], 2), 2, rolls([0, 0, 0, 0, 0]));
  assert.equal(combat.hasRangedAttack(attacker), true);
  assert.equal(result.attacker[0].reason, "range");
  assert.equal(result.attacker[1].canceled, false);
  assert.equal(result.attacker[2].reason, "block");
  assert.equal(result.damageToDefender, 1);
  attacker.abilities[0].cost = "Movement";
  assert.equal(combat.hasRangedMagic(attacker), false);
  assert.equal(combat.resolve(attacker, unit([]), 2, rolls([0, 0, 0])).attacker[1].reason, "range");
});

test("Hunting Bow adds two ranged attack dice while equipped", () => {
  const attacker = { ...unit(["melee"]), equipment: { cardId: "hunters-bow", owner: 1 } };
  assert.equal(combat.hasRangedAttack(attacker), true);
  const result = combat.resolve(attacker, unit([]), 2, rolls([0, 0, 0]));
  assert.deepEqual(result.attacker.map((die) => die.type), ["melee", "ranged", "ranged"]);
  assert.equal(result.attacker[0].reason, "range");
  assert.equal(result.damageToDefender, 2);
  attacker.equipment = null;
  assert.equal(combat.hasRangedAttack(attacker), false);
  assert.equal(combat.resolve(attacker, unit([]), 1, rolls([0])).attacker.length, 1);
});

test("Dragon Slayer doubles damage against dragon Mythos only", () => {
  const attacker = { ...unit(["magic"]), abilities: [{ name: "Dragon Slayer", text: "This mythos does double damage when attacking dragon mythos", cost: "Passive" }] };
  assert.equal(combat.resolve(attacker, { ...unit([], 1), tags: ["Dragon"] }, 1, rolls([0, 0])).damageToDefender, 2);
  assert.equal(combat.resolve(attacker, { ...unit([], 1), tags: ["Beast"] }, 1, rolls([0, 0])).damageToDefender, 1);
  assert.equal(combat.hasRangedMagic(attacker), false);
  attacker.abilities[0].cost = "2 mana";
  assert.equal(combat.resolve(attacker, { ...unit([]), tags: ["Dragon"] }, 1, rolls([0])).damageToDefender, 1);
});

test("Dragon Strike is a mana ability and no longer ignores defense rolls", () => {
  const attacker = { ...unit(["melee", "melee"]), abilities: [{ name: "Dragon Strike", text: "target adjacent enemy Mythos, deal true damage equal to the number of dragon Mythos you control", cost: "3 mana" }] };
  assert.equal(combat.isAbilityImplemented(attacker.abilities[0]), false);
  const result = combat.resolve(attacker, { ...unit([], 2), health: 3 }, 1, rolls([0, 0, 0, 0]));
  assert.equal(result.damageToDefender, 0);
  assert.ok(result.defender.every((die) => die.reason !== "ignored"));
});

test("Glacial passives transform melee dice and add three defense dice only on Glacial", () => {
  const game = { map: { biomes: [["Glacial", "Glacial", "Desert"]] } };
  const frost = { ...unit(["melee", "ranged"]), x: 0, y: 0, location: "0,0", abilities: [
    { name: "Frost Magic", text: "while in a glacial biome, this Mythos melee attack dice become magic attack dice", cost: "Passive" },
  ] };
  const stone = { ...unit(["melee"], 1), x: 1, y: 0, location: "1,0", health: 4, abilities: [
    { name: "Stone Cold", text: "While in a glacial biome, this Mythos Defense roll is a d20", cost: "Passive" },
  ] };
  const result = combat.resolve(frost, stone, 1, rolls([0, 0, 0, 0, 0, 0]), game);
  assert.deepEqual(result.attacker.map((die) => die.type), ["magic", "ranged"]);
  assert.equal(result.defender.length, 4);
  assert.equal(result.damageToDefender, 1);
  stone.x = 2;
  assert.equal(combat.defenseDice(stone, game), 1);
  frost.x = 2;
  assert.deepEqual(combat.attackDice(frost, game), ["melee", "ranged"]);
});

test("Wardens Shield blocks the next damage, including magic, but not a miss", () => {
  const defender = { ...unit([]), equipment: { cardId: "wardens-shield", owner: 2 } };
  const hit = combat.resolve(unit(["magic"]), defender, 1, rolls([0]));
  assert.equal(hit.damageToDefender, 0);
  assert.equal(hit.shieldConsumed, true);
  const miss = combat.resolve(unit(["magic"]), defender, 1, rolls([5]));
  assert.equal(miss.damageToDefender, 0);
  assert.equal(miss.shieldConsumed, false);
});

test("Territorial adds three melee dice beside an objective, and three defense dice beside a Woodlands one", () => {
  const unitAt = (x) => ({ ...unit(["magic"], 1), id: "a", player: 1, x, y: 0, location: `${x},0`, abilities: [
    { name: "Territorial", text: "this Mythos has +3 melee attack dice when they are adjacent to an objective", cost: "Passive" },
  ] });
  const mythos = unitAt(2);
  const game = { units: [mythos], objectives: [{ x: 3, y: 0, owner: 2 }], map: { biomes: [["Mountains", "Mountains", "Mountains", "Mountains"]] } };
  assert.deepEqual(combat.attackDice(mythos, game), ["magic", "melee", "melee", "melee"]);
  assert.equal(combat.defenseDice(mythos, game), 1);
  game.map.biomes[0][3] = "Woodlands";
  assert.equal(combat.defenseDice(mythos, game), 4);
  assert.deepEqual(combat.attackDice(unitAt(0), game), ["magic"]);
});

test("Dum Down lets friendly Mythos block magic while its owner is on the field", () => {
  const ally = { ...unit([]), id: "ally", player: 2, alive: true, location: "0,0", abilities: [
    { name: "Dum Down", text: "Ally Mythos and this Mythos may roll block magic dice with defense dice", cost: "Passive" },
  ] };
  const defender = { ...unit([], 1), id: "defender", player: 2, alive: true, location: "1,0" };
  const game = { units: [ally, defender] };
  assert.equal(combat.resolve(unit(["magic"]), defender, 1, rolls([0, 0]), game).damageToDefender, 0);
  ally.location = null;
  assert.equal(combat.resolve(unit(["magic"]), defender, 1, rolls([0, 0]), game).damageToDefender, 1);
});

test("Improvised Weapon dice lent by its mana ability are added until they are cleared", () => {
  const attacker = { ...unit(["melee"]), id: "a", player: 1, x: 2, y: 3, location: "2,3", borrowedDice: ["magic", "magic"] };
  assert.deepEqual(combat.attackDice(attacker, {}), ["melee", "magic", "magic"]);
  attacker.borrowedDice = null;
  assert.deepEqual(combat.attackDice(attacker, {}), ["melee"]);
});

test("Sun Bathe heals its living owner in Desert at the start of their turn", () => {
  const unit = { name: "Kash", player: 1, alive: true, x: 0, y: 0, location: "0,0", health: 1, maxHealth: 4, abilities: [
    { name: "Sun Bathe", text: "When starting your turn in a desert biome, heal 5 hp", cost: "Passive" },
  ] };
  const game = { units: [unit], map: { biomes: [["Desert"]] } };
  assert.deepEqual(combat.startTurn(game, 2), []);
  assert.deepEqual(combat.startTurn(game, 1), ["Kash"]);
  assert.equal(unit.health, 4);
  assert.deepEqual(combat.startTurn(game, 1), []);
  unit.health = 1;
  game.map.biomes[0][0] = "Glacial";
  assert.deepEqual(combat.startTurn(game, 1), []);
});

test("biome-dependent healing does not activate on a base", () => {
  const mapModule = require("../map-layout");
  const map = mapModule.generate("v7-00000000");
  const base = mapModule.positions(map.seed).goals[2];
  const mythos = { ...base, location: `${base.x},${base.y}`, name: "Kash", player: 1, alive: true, health: 1, maxHealth: 4, abilities: [
    { name: "Sun Bathe", text: "When starting your turn in a desert biome, heal 5 hp", cost: "Passive" },
  ] };
  assert.deepEqual(combat.startTurn({ units: [mythos], map }, 1), []);
  assert.equal(mythos.health, 1);
});

test("Enraged counts actual damage through healing, but not blocked damage", () => {
  assert.equal(combat.isAbilityImplemented({ name: "Enraged", cost: "Passive" }), true);
  const mythos = { ...unit(["melee"]), health: 4, maxHealth: 4, abilities: [
    { name: "Enraged", text: "This Mythos has +1 melee attack dice for each damage it has taken", cost: "Passive" },
  ] };
  combat.takeDamage(mythos, 2);
  mythos.health = 4;
  combat.takeDamage(mythos, 0);
  assert.deepEqual(combat.attackDice(mythos), ["melee", "melee", "melee"]);
  assert.equal(mythos.damageTaken, 2);
});

test("Kings stack against all other Beast Mythos and affect melee before Frost Magic", () => {
  const king = (id, player) => ({ id, player, alive: true, location: `${id},0`, abilities: [
    { name: "King of Beasts", text: "Other Beast mythos have -2 attack dice", cost: "Passive" },
  ] });
  const first = { ...unit(["melee", "melee", "melee"]), tags: ["Beast"], ...king("a", 1) };
  const second = { ...unit(["melee", "melee", "melee"]), tags: ["Beast"], ...king("b", 2) };
  const target = { ...unit(["melee", "melee", "melee", "melee", "melee", "ranged"]), tags: ["Beast"], id: "c", player: 1, alive: true, location: "0,0", x: 0, y: 0, abilities: [
    { name: "Frost Magic", text: "while in a glacial biome, this Mythos melee attack dice become magic attack dice", cost: "Passive" },
  ] };
  const game = { units: [first, second, target], map: { biomes: [["Glacial"]] } };
  assert.deepEqual(combat.attackDice(first, game), ["melee"]);
  assert.deepEqual(combat.attackDice(target, game), ["magic", "ranged"]);
  second.alive = false;
  assert.deepEqual(combat.attackDice(target, game), ["magic", "magic", "magic", "ranged"]);
  target.tags = ["Dragon"];
  assert.deepEqual(combat.attackDice(target, game), ["magic", "magic", "magic", "magic", "magic", "ranged"]);
});

test("Thorns deals 2 true damage whenever a melee die is blocked", () => {
  const attacker = { ...unit(["melee"]), health: 4, equipment: { cardId: "wardens-shield", owner: 1 } };
  const defender = { ...unit([], 1), health: 4, abilities: [
    { name: "Thorns", text: "when this Mythos successfully block any incoming melee damage, the attacker takes 2 true damage", cost: "Passive" },
  ] };
  const blocked = combat.resolve(attacker, defender, 1, rolls([0, 0]));
  assert.equal(blocked.damageToAttacker, 2);
  combat.applyDamage(attacker, defender, blocked);
  assert.equal(attacker.health, 2);
  assert.equal(attacker.equipment.cardId, "wardens-shield");
  attacker.dice.push("melee");
  const partial = combat.resolve(attacker, defender, 1, rolls([0, 0, 0]));
  assert.equal(partial.damageToAttacker, 2);
  assert.ok(partial.damageToDefender > 0);
  assert.equal(combat.resolve(attacker, defender, 1, rolls([0, 5, 0])).damageToAttacker, 2);
  assert.equal(combat.resolve(attacker, defender, 1, rolls([5, 5, 5, 5])).damageToAttacker, 0);
});

test("Ravage sets HP to 3 without lowering it and grants an extra turn only for defeating an enemy", () => {
  const attacker = { player: 1, health: 1, maxHealth: 5, abilities: [
    { name: "Ravage", text: "after defeating an enemy Mythos, this Mythos hp is set to 3 and they take an additional turn", cost: "Passive" },
  ] };
  const defender = { player: 2, health: 2 };
  combat.applyDamage(attacker, defender, { damageToAttacker: 0, damageToDefender: 1 });
  assert.equal(attacker.health, 1);
  assert.equal(attacker.extraTurn, undefined);
  combat.applyDamage(attacker, defender, { damageToAttacker: 0, damageToDefender: 1 });
  assert.equal(attacker.health, 3);
  assert.equal(attacker.extraTurn, true);
  attacker.health = 5;
  combat.afterDefeat(attacker, { player: 2, alive: false });
  assert.equal(attacker.health, 5);
});

test("Web Shot sticks a surviving enemy whenever damage was dealt", () => {
  const attacker = { player: 1, abilities: [
    { name: "Web Shot", text: "when this Mythos deals damage, the target is now stuck", cost: "Passive" },
  ] };
  const defender = { player: 2, alive: true };
  assert.equal(combat.applyAfterAttack(attacker, defender, false), false);
  assert.equal(combat.applyAfterAttack(attacker, defender, true), true);
  assert.equal(defender.stuck, true);
  defender.alive = false;
  defender.stuck = false;
  assert.equal(combat.applyAfterAttack(attacker, defender, true), false);
});

test("Monstrosity only locks moving and attacking together unless the turn began in a Desert", () => {
  const mythos = { ...unit(["ranged"]), abilities: [
    { name: "Monstrosity", cost: "Passive", text: "this Mythos cannot move and attack on the same turn unless they start their turn in a desert biome" },
  ] };
  assert.deepEqual(combat.attackDice(mythos), ["ranged"]);
  assert.equal(combat.monstrosityLocked(mythos), true);
  const game = { units: [{ ...mythos, player: 1, alive: true, location: "0,0", x: 0, y: 0 }], map: { biomes: [["Desert"]] } };
  combat.startTurn(game, 1);
  assert.equal(combat.monstrosityLocked(game.units[0]), false);
});

test("Desert King snapshots other Desert Mythos on deployment", () => {
  const king = { ...unit(["melee"]), id: "king", player: 1, alive: true, location: "0,0", abilities: [
    { name: "Desert King", cost: "Passive", text: "When played this Mythos gains melee attack dice equal to the number of all other desert Mythos in play" },
  ] };
  const allies = [{ id: "a", alive: true, location: "1,0", biome: "Desert" },
    { id: "b", alive: true, location: "2,0", biome: "Ocean, Desert" },
    { id: "c", alive: true, location: null, biome: "Desert" }];
  const game = { units: [king, ...allies] };
  combat.onDeployment(game, king);
  assert.equal(king.desertKingBonus, 2);
  allies[0].alive = false;
  assert.deepEqual(combat.attackDice(king, game), ["melee", "melee", "melee"]);
});

test("Arid Gleam counters unblocked magic in any biome without bouncing it again", () => {
  const ability = { name: "Arid Gleam", cost: "Passive", text: "While in a desert biome, this Mythos is immune to magic damage, also counter attack when any magic damage is dealt to this Mythos" };
  const attacker = { ...unit(["magic"]), id: "a", player: 1, x: 0, y: 0, location: "0,0", health: 4, abilities: [ability] };
  const defender = { ...unit([]), id: "b", player: 2, x: 1, y: 0, location: "1,0", health: 4, abilities: [ability],
    equipment: { cardId: "wardens-shield", owner: 2 } };
  const game = { units: [attacker, defender], map: { biomes: [["Desert", "Desert"]] } };
  const result = combat.resolve(attacker, defender, 1, rolls([0]), game);
  assert.equal(result.damageToAttacker, 1);
  assert.equal(result.damageToDefender, 0);
  assert.equal(result.shieldConsumed, false);
  attacker.equipment = { cardId: "wardens-shield", owner: 1 };
  const shielded = combat.resolve(attacker, defender, 1, rolls([0]), game);
  assert.equal(shielded.damageToAttacker, 0);
  assert.equal(shielded.attackerShieldConsumed, true);
  game.map.biomes[0][1] = "Woodlands";
  assert.equal(combat.resolve(attacker, defender, 1, rolls([0]), game).damageToDefender, 0);
});

test("Arid Gleam reflects only unblocked magic, with attack multipliers and separate shields", () => {
  const arid = { name: "Arid Gleam", cost: "Passive", text: "While in a desert biome, this Mythos is immune to magic damage, also counter attack when any magic damage is dealt to this Mythos" };
  const slayer = { name: "Dragon Slayer", cost: "Passive", text: "This mythos does double damage when attacking dragon mythos" };
  const dum = { name: "Dum Down", cost: "Passive", text: "Ally Mythos and this Mythos may roll block magic dice with defense dice" };
  const attacker = { ...unit(["melee", "magic"]), id: "a", player: 1, x: 0, y: 0, location: "0,0", health: 4, abilities: [slayer] };
  const defender = { ...unit([], 1), id: "b", player: 2, x: 1, y: 0, location: "1,0", alive: true, health: 4,
    tags: ["Dragon"], abilities: [arid], equipment: { cardId: "wardens-shield", owner: 2 } };
  const game = { units: [attacker, defender], map: { biomes: [["Woodlands", "Desert"]] } };
  let result = combat.resolve(attacker, defender, 1, rolls([0, 0, 5]), game);
  assert.equal(result.damageToAttacker, 2);
  assert.equal(result.damageToDefender, 0);
  assert.equal(result.shieldConsumed, true);
  defender.abilities.push(dum);
  defender.equipment = null;
  result = combat.resolve(attacker, defender, 1, rolls([0, 0, 0]), game);
  assert.equal(result.damageToAttacker + result.damageToDefender, 2);
  result = combat.resolve(attacker, defender, 1, rolls([5, 0, 0]), game);
  assert.equal(result.damageToAttacker, 0);
  assert.equal(result.damageToDefender, 0);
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

test("Under Handed Attack adds a die per other membrane and Commanders Tactics sets allies to 10 defense in Woodlands", () => {
  const passive = (name) => [{ name, cost: "Passive", text: "x" }];
  const base = { alive: true, location: "1,1", x: 1, y: 1, id: "a", player: 1, dice: ["melee"], defenseDice: 2, tags: [] };
  const attacker = { ...base, abilities: passive("Under Handed Attack") };
  const membrane = { ...base, id: "b", x: 2, y: 1, name: "Membrane", abilities: [] };
  const commander = { ...base, id: "c", x: 3, y: 1, abilities: passive("Commanders Tactics") };
  const game = { units: [attacker, membrane, commander], map: { biomes: [["Plains", "Plains", "Plains", "Woodlands"], ["Plains", "Plains", "Plains", "Woodlands"]] } };
  assert.equal(combat.baseAttackDice(attacker, game).length, 2);
  assert.equal(combat.defenseDice(membrane, game), 10);
  game.map.biomes[1][3] = "Plains";
  assert.equal(combat.defenseDice(membrane, game), 2);
});
