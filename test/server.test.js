const test = require("node:test");
const assert = require("node:assert/strict");
const { createGame: createServerGame, performAction, submitChoice } = require("../server");
const MythosData = require("../mythos-data");
const UnifiedCards = require("../unified-cards");
const BasicCards = require("../basic-cards");
const MythosCombat = require("../combat");
const MythosMap = require("../map-layout");
MythosData.catalog.push(...require("./fixtures/roster")());
test.before(require("./fixtures/basic-catalog"));

function makeDeck(offset) {
  return [
    ...MythosData.catalog.slice(offset, offset + 6).map((item) => UnifiedCards.mythosRef(item.id)),
    ...BasicCards.catalog.slice(0, 4).flatMap((card, index) => Array(index === 3 ? 2 : 4).fill(UnifiedCards.basicRef(card.id))),
  ];
}

function createGame(seed) {
  const game = createServerGame(seed, [makeDeck(0), makeDeck(6)]);
  for (const unit of game.units) unit.defenseDice = 0;
  for (const zone of game.basicCards) {
    const mythos = zone.deck.filter(UnifiedCards.isUnit);
    zone.deck = zone.deck.filter((card) => !UnifiedCards.isUnit(card));
    zone.hand.push(...mythos);
  }
  return game;
}

function rolls(indices) {
  let index = 0;
  return () => (indices[index++] ?? 5) / 6;
}

test("random matches cannot start without enough live Mythos", () => {
  const roster = MythosData.catalog.splice(0);
  try {
    assert.throws(() => createServerGame("v3-00000003"), /not enough available/i);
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

test("Ocean stops non-Ocean movement but Ocean Mythos cross normally", () => {
  for (const startsInOcean of [false, true]) {
    for (const oceanMythos of [false, true]) {
      const game = createGame("v2-1234abcd");
      const unit = game.units[0];
      Object.assign(unit, { x: 1, y: 3, location: "1,3", move: 3, biome: oceanMythos ? "Ocean Woodlands" : "Woodlands" });
      game.board[3][1] = unit.id;
      for (const row of game.map.biomes) row.fill("Ocean");
      game.map.biomes[3][1] = startsInOcean ? "Ocean" : "Woodlands";
      game.map.biomes[3][2] = startsInOcean ? "Woodlands" : "Ocean";
      game.map.biomes[3][3] = "Woodlands";
      assert.equal(performAction(game, 1, { unitId: unit.id, x: 3, y: 3 }), oceanMythos);
      if (!oceanMythos) assert.equal(performAction(game, 1, { unitId: unit.id, x: 2, y: 3 }), true);
    }
  }
});

test("server validates movement abilities and allows a subsequent attack", () => {
  const game = createGame("v2-1234abcd");
  const unit = game.units[0];
  const enemy = game.units[6];
  const sand = { name: "Sand Crawler", cost: "Movement", text: "Move to any un occupied desert biome space" };
  Object.assign(unit, { x: 1, y: 3, location: "1,3", move: 0, abilities: [sand], dice: ["melee"] });
  Object.assign(enemy, { x: 4, y: 3, location: "4,3", health: 5, dice: [] });
  game.board[3][1] = unit.id;
  game.board[3][4] = enemy.id;
  game.map.biomes[3][3] = "Desert";
  assert.equal(performAction(game, 2, { unitId: unit.id, x: 3, y: 3, ability: sand.name }), false);
  assert.equal(performAction(game, 1, { unitId: unit.id, x: 2, y: 3, ability: "Unknown" }), false);
  assert.equal(performAction(game, 1, { unitId: unit.id, x: 4, y: 3, ability: sand.name }), false);
  assert.equal(performAction(game, 1, { unitId: unit.id, x: 3, y: 3, ability: sand.name }), true);
  assert.equal(game.pendingAttackUnitId, unit.id);
  assert.equal(performAction(game, 1, { unitId: unit.id, x: 2, y: 3, ability: sand.name }), false);
  assert.equal(performAction(game, 1, { unitId: unit.id, x: 4, y: 3 }, rolls([0])), true);
  assert.equal(enemy.health, 4);
});

test("Cursed Trinket stops and discards a Mythos defeated on its route", () => {
  const game = createGame("v2-1234abcd");
  const unit = game.units[6];
  Object.assign(unit, { x: 1, y: 3, location: "1,3", move: 2, health: 2,
    equipment: { cardId: "cursed-trinket", owner: 1 } });
  game.board[3][1] = unit.id;
  game.map.biomes.forEach((row) => row.fill("Woodlands"));
  game.map.biomes[3][2] = "Darklands";
  game.currentPlayer = 2;
  assert.equal(performAction(game, 2, { unitId: unit.id, x: 3, y: 3 }), true);
  assert.equal(unit.alive, false);
  assert.equal(game.board[3][2], null);
  assert.equal(game.board[3][3], null);
  assert.deepEqual(game.lastMove, { x: 2, y: 3 });
  assert.ok(game.basicCards[0].discard.includes("cursed-trinket"));
  assert.ok(game.basicCards[1].discard.includes(UnifiedCards.mythosRef(unit.mythosId)));
});

test("Cursed Trinket triggers on each hex crossed by Horn Charge", () => {
  const game = createGame("v2-1234abcd");
  const unit = game.units[0];
  Object.assign(unit, { x: 1, y: 3, location: "1,3", health: 5,
    equipment: { cardId: "cursed-trinket", owner: 2 }, abilities: [
      { name: "Horn Charge", text: "Move up to 5 spaces in a straight line.", cost: "Movement" },
    ] });
  game.board[3][1] = unit.id;
  game.map.biomes.forEach((row) => row.fill("Woodlands"));
  game.map.biomes[3][2] = game.map.biomes[3][3] = "Darklands";
  assert.equal(performAction(game, 1, { unitId: unit.id, x: 3, y: 3, ability: "Horn Charge" }), true);
  assert.equal(unit.health, 1);
  assert.equal(unit.damageTaken, 4);
});
test("Herbal Restoration heals an ally for 2 from Ocean or Woodlands only", () => {
  for (const biome of ["Woodlands", "Desert"]) {
    const game = createGame("v2-1234abcd");
    const [caster, ally] = game.units;
    Object.assign(caster, { x: 1, y: 3, location: "1,3", abilities: [{ name: "Herbal Restoration", cost: "2 mana", text: "x" }] });
    Object.assign(ally, { x: 2, y: 3, location: "2,3", health: 1, maxHealth: 5 });
    game.board[3][1] = caster.id;
    game.board[3][2] = ally.id;
    game.map.biomes[3][1] = biome;
    game.mana[0] = 2;
    assert.equal(performAction(game, 1, { unitId: caster.id, manaAbility: "Herbal Restoration", targetId: ally.id }), biome === "Woodlands");
    assert.equal(ally.health, biome === "Woodlands" ? 3 : 1);
  }
});

test("Web Shot prevents movement but allows an attack until the affected turn ends", () => {
  const game = createGame("v2-1234abcd");
  const attacker = game.units[0];
  const defender = game.units[6];
  Object.assign(attacker, { x: 1, y: 3, location: "1,3", health: 5, dice: ["melee"], abilities: [
    { name: "Web Shot", text: "After attacking an enemy Mythos, they have a 35% chance to be stuck", cost: "Passive" },
  ] });
  Object.assign(defender, { x: 2, y: 3, location: "2,3", health: 5, defenseDice: 0, move: 3, dice: ["melee"] });
  game.board[3][1] = attacker.id;
  game.board[3][2] = defender.id;
  const values = [0, 0.34];
  assert.equal(performAction(game, 1, { unitId: attacker.id, x: 2, y: 3 }, () => values.shift() ?? 0), true);
  assert.equal(defender.stuck, true);
  assert.equal(game.currentPlayer, 2);
  assert.equal(performAction(game, 2, { unitId: defender.id, x: 4, y: 3 }), false);
  assert.equal(performAction(game, 2, { unitId: defender.id, x: 1, y: 3 }, () => 0.99), true);
  assert.equal(defender.stuck, false);
});

test("Monstrosity may attack without moving, but cannot move and attack", () => {
  const create = () => {
    const game = createGame("v2-1234abcd");
    const unit = game.units[0];
    const enemy = game.units[6];
    Object.assign(unit, { x: 1, y: 3, location: "1,3", move: 2, dice: Array(12).fill("melee"), abilities: [
      { name: "Monstrosity", cost: "Passive", text: "this Mythos cannot move and attack on the same turn unless they start their turn in a desert biome" },
    ] });
    Object.assign(enemy, { x: 3, y: 3, location: "3,3", health: 30, defenseDice: 0 });
    game.board[3][1] = unit.id;
    game.board[3][3] = enemy.id;
    game.map.biomes.forEach((row) => row.fill("Woodlands"));
    return { game, unit, enemy };
  };
  const approaching = create();
  assert.equal(performAction(approaching.game, 1, { unitId: approaching.unit.id, x: 3, y: 3 }), false);
  assert.equal(performAction(approaching.game, 1, { unitId: approaching.unit.id, x: 2, y: 3 }), true);
  assert.equal(approaching.game.pendingAttackUnitId, approaching.unit.id);
  assert.equal(approaching.game.currentPlayer, 1);
  const adjacent = create();
  adjacent.game.board[3][3] = null;
  adjacent.enemy.x = 2;
  adjacent.enemy.location = "2,3";
  adjacent.game.board[3][2] = adjacent.enemy.id;
  assert.equal(performAction(adjacent.game, 1, { unitId: adjacent.unit.id, x: 2, y: 3 }, () => 0), true);
  assert.equal(adjacent.enemy.health, 18);
});

test("Desert King snapshots friendly and enemy Desert Mythos on deployment", () => {
  const game = createGame("v2-1234abcd");
  const king = game.units[0];
  const ally = game.units[1];
  const enemy = game.units[6];
  king.abilities = [{ name: "Desert King", cost: "Passive", text: "When played this Mythos gains melee attack dice equal to the number of all other desert Mythos in play" }];
  Object.assign(ally, { x: 2, y: 3, location: "2,3", biome: "Desert" });
  Object.assign(enemy, { x: 4, y: 3, location: "4,3", biome: "Desert" });
  game.board[3][2] = ally.id;
  game.board[3][4] = enemy.id;
  assert.equal(performAction(game, 1, { unitId: king.id, x: 0, y: 1 }), true);
  assert.equal(king.desertKingBonus, 2);
});

test("Arid Gleam consumes the attacker's shield when it blocks reflected magic", () => {
  const game = createGame("v2-1234abcd");
  const attacker = game.units[0];
  const defender = game.units[6];
  Object.assign(attacker, { x: 1, y: 3, location: "1,3", health: 4, dice: ["magic"],
    equipment: { cardId: "wardens-shield", owner: 1 } });
  Object.assign(defender, { x: 2, y: 3, location: "2,3", health: 4, defenseDice: 0, dice: [], abilities: [
    { name: "Arid Gleam", cost: "Passive", text: "While in a desert biome, this Mythos is immune to magic damage, also counter attack when any magic damage is dealt to this Mythos" },
  ] });
  game.board[3][1] = attacker.id;
  game.board[3][2] = defender.id;
  game.map.biomes[3][2] = "Desert";
  assert.equal(performAction(game, 1, { unitId: attacker.id, x: 2, y: 3 }, () => 0), true);
  assert.equal(attacker.health, 4);
  assert.equal(defender.health, 4);
  assert.equal(attacker.equipment, null);
  assert.ok(game.basicCards[0].discard.includes("wardens-shield"));
});

test("Whirling Edge after moving damages adjacent allies and enemies without consuming shields", () => {
  const game = createGame("v2-1234abcd");
  const unit = game.units[0];
  const ally = game.units[1];
  const enemy = game.units[6];
  Object.assign(unit, { x: 1, y: 3, location: "1,3", move: 1, dice: [], abilities: [
    { name: "Whirling Edge", cost: "Action", text: "Deal d6 attack damage to all adjacent mythos" },
  ] });
  Object.assign(ally, { x: 2, y: 4, location: "2,4", health: 1,
    equipment: { cardId: "wardens-shield", owner: 1 } });
  Object.assign(enemy, { x: 3, y: 3, location: "3,3", health: 3,
    equipment: { cardId: "wardens-shield", owner: 2 } });
  game.board[3][1] = unit.id;
  game.board[4][2] = ally.id;
  game.board[3][3] = enemy.id;
  game.map.biomes.forEach((row) => row.fill("Woodlands"));
  assert.equal(performAction(game, 2, { unitId: unit.id, actionAbility: "Whirling Edge" }), false);
  assert.equal(performAction(game, 1, { unitId: unit.id, actionAbility: "Unknown" }), false);
  assert.equal(performAction(game, 1, { unitId: unit.id, x: 2, y: 3 }), true);
  assert.equal(game.pendingAttackUnitId, unit.id);
  assert.equal(performAction(game, 1, { unitId: unit.id, actionAbility: "Whirling Edge" }), true);
  assert.equal(ally.alive, false);
  assert.equal(game.board[4][2], null);
  assert.ok(game.basicCards[0].discard.includes("wardens-shield"));
  assert.equal(enemy.health, 2);
  assert.equal(enemy.equipment.cardId, "wardens-shield");
  assert.equal(game.currentPlayer, 2);
});

test("Gaurdians Blessing costs mana once and lasts through the opponent's turn", () => {
  const game = createGame("v2-1234abcd");
  const caster = game.units[0];
  const ally = game.units[1];
  const enemy = game.units[6];
  Object.assign(caster, { x: 1, y: 3, location: "1,3", abilities: [
    { name: "Gaurdians Blessing", cost: "2 Mana", text: "Give adjacent allies +2 def dice for 1 turn" },
  ] });
  Object.assign(ally, { x: 2, y: 3, location: "2,3", defenseDice: 3 });
  Object.assign(enemy, { x: 1, y: 4, location: "1,4", defenseDice: 3 });
  game.board[3][1] = caster.id;
  game.board[3][2] = ally.id;
  game.board[4][1] = enemy.id;
  game.mana[0] = 4;
  assert.equal(performAction(game, 2, { unitId: caster.id, manaAbility: "Gaurdians Blessing" }), false);
  assert.equal(performAction(game, 1, { unitId: caster.id, manaAbility: "Gaurdians Blessing" }), true);
  assert.equal(game.mana[0], 2);
  assert.equal(MythosCombat.defenseDice(ally, game), 5);
  assert.equal(MythosCombat.defenseDice(enemy, game), 3);
  assert.equal(MythosCombat.defenseDice(caster, game), 0);
  assert.equal(performAction(game, 1, { unitId: caster.id, manaAbility: "Gaurdians Blessing" }), false);
  assert.equal(performAction(game, 1, { endTurn: true }), true);
  assert.equal(MythosCombat.defenseDice(ally, game), 5);
  assert.equal(performAction(game, 2, { endTurn: true }), true);
  assert.equal(MythosCombat.defenseDice(ally, game), 3);
  assert.equal(performAction(game, 1, { unitId: caster.id, manaAbility: "Gaurdians Blessing" }), true);
});

test("Whirling Edge costs 3 mana and hits every adjacent Mythos and center objective with true damage", () => {
  const game = createGame("v2-1234abcd");
  const caster = game.units[0];
  const ally = game.units[1];
  const enemy = game.units[6];
  Object.assign(caster, { x: 1, y: 3, location: "1,3", abilities: [{ name: "Whirling Edge", cost: "3 mana", text: "deal 1 true damage to all adjacent Mythos and objectives" }] });
  Object.assign(ally, { x: 2, y: 3, location: "2,3", health: 3 });
  Object.assign(enemy, { x: 1, y: 4, location: "1,4", health: 3 });
  game.board[3][1] = caster.id;
  game.board[3][2] = ally.id;
  game.board[4][1] = enemy.id;
  const center = game.objectives.find((objective) => !objective.home);
  const before = center.bonus[0];
  game.mana[0] = 2;
  assert.equal(performAction(game, 1, { unitId: caster.id, manaAbility: "Whirling Edge" }), false);
  game.mana[0] = 3;
  assert.equal(performAction(game, 1, { unitId: caster.id, manaAbility: "Whirling Edge" }), true);
  assert.equal(game.mana[0], 0);
  assert.equal(ally.health, 2);
  assert.equal(enemy.health, 2);
  assert.equal(center.bonus[0], before);
});

test("Berry Gift heals a wounded ally only from a Woodlands biome", () => {
  const game = createGame("v2-1234abcd");
  const caster = game.units[0];
  const ally = game.units[1];
  Object.assign(caster, { x: 1, y: 3, location: "1,3", abilities: [{ name: "Berry Gift", cost: "1 mana", text: "must be in a woodlands biome, heal an ally Mythos for 2 hp" }] });
  Object.assign(ally, { x: 4, y: 3, location: "4,3", health: 1, maxHealth: 4 });
  game.board[3][1] = caster.id;
  game.board[3][4] = ally.id;
  game.mana[0] = 1;
  game.map.biomes[3][1] = "Desert";
  assert.equal(performAction(game, 1, { unitId: caster.id, manaAbility: "Berry Gift", targetId: ally.id }), false);
  game.map.biomes[3][1] = "Woodlands";
  assert.equal(performAction(game, 1, { unitId: caster.id, manaAbility: "Berry Gift", targetId: ally.id }), true);
  assert.equal(ally.health, 3);
});

test("Gaurdians Blessing rejects invalid timing, targets and insufficient mana", () => {
  const game = createGame("v2-1234abcd");
  const caster = game.units[0];
  const ally = game.units[1];
  Object.assign(caster, { x: 1, y: 3, location: "1,3", abilities: [
    { name: "Gaurdians Blessing", cost: "2 Mana", text: "Give adjacent allies +2 def dice for 1 turn" },
  ] });
  Object.assign(ally, { x: 2, y: 3, location: "2,3" });
  game.board[3][1] = caster.id;
  game.board[3][2] = ally.id;
  game.mana[0] = 1;
  assert.equal(performAction(game, 1, { unitId: caster.id, manaAbility: "Gaurdians Blessing" }), false);
  game.mana[0] = 2;
  ally.location = null;
  assert.equal(performAction(game, 1, { unitId: caster.id, manaAbility: "Gaurdians Blessing" }), false);
  assert.equal(game.mana[0], 2);
});

test("Hydro Force deals 2 true damage at range two and silences the target", () => {
  const game = createGame("v2-1234abcd");
  const caster = game.units[0];
  const target = game.units[6];
  Object.assign(caster, { x: 1, y: 3, location: "1,3", abilities: [
    { name: "Hydro Force", cost: "3 mana", text: "range of 2 target enemy Mythos takes 2 true damage and is now silenced" },
  ] });
  Object.assign(target, { x: 3, y: 3, location: "3,3", health: 4, defenseDice: 6 });
  game.board[3][1] = caster.id;
  game.board[3][3] = target.id;
  game.tokenDecks[0].silenced = 4;
  game.mana[0] = 5;
  assert.equal(performAction(game, 1, { unitId: caster.id, manaAbility: "Hydro Force", targetId: target.id }), true);
  assert.equal(target.health, 2);
  assert.equal(target.equipment.cardId, "token:silenced");
  assert.equal(game.mana[0], 2);
  assert.equal(performAction(game, 1, { unitId: caster.id, manaAbility: "Hydro Force", targetId: target.id }), false);
});

test("Frost Slash deals unblockable damage, always freezes and rejects invalid range", () => {
  const game = createGame("v2-1234abcd");
  const caster = game.units[0];
  const target = game.units[6];
  Object.assign(caster, { x: 1, y: 3, location: "1,3", abilities: [
    { name: "Frost Slash", cost: "3 mana", text: "deal 1 true damage to target adjacent enemy Mythos, then that Mythos is now frozen" },
  ] });
  Object.assign(target, { x: 3, y: 3, location: "3,3", health: 4, defenseDice: 4 });
  game.board[3][1] = caster.id;
  game.board[3][3] = target.id;
  game.tokenDecks[0].freezing = 4;
  game.mana[0] = 3;
  assert.equal(performAction(game, 1, { unitId: caster.id, manaAbility: "Frost Slash", targetId: target.id }), false);
  game.board[3][3] = null;
  Object.assign(target, { x: 2, location: "2,3" });
  game.board[3][2] = target.id;
  assert.equal(performAction(game, 1, { unitId: caster.id, manaAbility: "Frost Slash", targetId: target.id }), true);
  assert.equal(target.health, 3);
  assert.equal(MythosCombat.defenseDice(target, game), 0);
  assert.equal(target.equipment.cardId, "token:freezing");
});

test("Heavy Slam moves only an adjacent enemy to an open adjacent hex and can be blocked", () => {
  const game = createGame("v2-1234abcd");
  const caster = game.units[0];
  const target = game.units[6];
  Object.assign(caster, { x: 2, y: 3, location: "2,3", abilities: [
    { name: "Heavy Slam", cost: "Action", text: "move target enemy Mythos to an empty adjacent space to this Mythos, then deal 1 melee damage" },
  ] });
  Object.assign(target, { x: 3, y: 3, location: "3,3", health: 4, defenseDice: 4 });
  game.board[3][2] = caster.id;
  game.board[3][3] = target.id;
  assert.equal(performAction(game, 1, { unitId: caster.id, actionAbility: "Heavy Slam", targetId: target.id, x: 5, y: 3 }), false);
  assert.equal(performAction(game, 1, { unitId: caster.id, actionAbility: "Heavy Slam", targetId: target.id, x: 1, y: 3 }, () => 0), true);
  assert.equal(game.board[3][3], null);
  assert.equal(game.board[3][1], target.id);
  assert.equal(target.health, 4);
  assert.equal(game.currentPlayer, 2);
});

test("Old Fishing Rod summons Guish at its controller's turn end and tokens return on defeat", () => {
  const game = createGame("v2-1234abcd");
  const unit = game.units[0];
  Object.assign(unit, { x: 2, y: 3, location: "2,3", equipment: { cardId: "old-fishing-rod", owner: 1 } });
  game.board[3][2] = unit.id;
  game.map.biomes[3][2] = "Ocean";
  game.tokenDecks[0].guish = 4;
  assert.equal(performAction(game, 1, { endTurn: true }), true);
  const token = game.units.find((item) => item.tokenType === "guish");
  assert.ok(token);
  assert.deepEqual([token.health, token.dice.length, token.defenseDice, token.move], [2, 3, 4, 2]);
  assert.equal(game.tokenDecks[0].guish, 3);
  assert.equal(BasicCards.damageUnit(game, token, 2), true);
  assert.equal(game.tokenDecks[0].guish, 4);
  assert.equal(game.basicCards[0].discard.includes(UnifiedCards.mythosRef(token.mythosId)), false);
  assert.equal(UnifiedCards.viewForPlayer(game, 2).units.some((item) => item.id === token.id), false);
});

test("Old Fishing Rod does not consume a token without an open adjacent hex", () => {
  const game = createGame("v2-1234abcd");
  const unit = game.units[0];
  Object.assign(unit, { x: 2, y: 3, location: "2,3", equipment: { cardId: "old-fishing-rod", owner: 1 } });
  game.board[3][2] = unit.id;
  game.map.biomes[3][2] = "Ocean";
  game.tokenDecks[0].guish = 4;
  for (const cell of MythosMap.neighbors(unit.x, unit.y)) {
    if (MythosMap.isPlayable(game.map.seed, cell.x, cell.y)) game.board[cell.y][cell.x] = "occupied";
  }
  const result = BasicCards.summonFishingTokens(game, 1);
  assert.deepEqual(result.summoned, []);
  assert.match(result.failed[0], /no adjacent space/);
  assert.equal(game.tokenDecks[0].guish, 4);
});

test("Old Fishing Rod reports an exhausted Guish token deck", () => {
  const game = createGame("v2-1234abcd");
  const unit = game.units[0];
  Object.assign(unit, { x: 2, y: 3, location: "2,3", equipment: { cardId: "old-fishing-rod", owner: 1 } });
  game.board[3][2] = unit.id;
  game.map.biomes[3][2] = "Ocean";
  game.tokenDecks[0].guish = 0;
  const result = BasicCards.summonFishingTokens(game, 1);
  assert.deepEqual(result.summoned, []);
  assert.match(result.failed[0], /no Guish token available/);
  assert.equal(game.tokenDecks[0].guish, 0);
});

test("Doom Decay plagues only a Mythos in Darklands and the curse is removable", () => {
  for (const biome of ["Woodlands", "Darklands"]) {
    const game = createGame("v2-1234abcd");
    const caster = game.units[0];
    const target = game.units[6];
    Object.assign(caster, { x: 1, y: 3, location: "1,3", abilities: [
      { name: "Doom Decay", cost: "1 mana", text: "target a Mythos in a Darklands biome, that Mythos is now plagued" },
    ] });
    Object.assign(target, { x: 3, y: 3, location: "3,3", health: 5, maxHealth: 5 });
    game.board[3][1] = caster.id;
    game.board[3][3] = target.id;
    game.map.biomes[3][3] = biome;
    game.tokenDecks[0].decay = 4;
    game.mana[0] = 1;
    const used = performAction(game, 1, { unitId: caster.id, manaAbility: "Doom Decay", targetId: target.id });
    assert.equal(used, biome === "Darklands");
    if (used) {
      // 1 damage at the start of each of the owner's next two turns, then the curse ends.
      for (const health of [4, 4, 3, 3, 3]) {
        assert.equal(performAction(game, game.currentPlayer, { endTurn: true }), true);
        assert.equal(target.health, health);
      }
      assert.ok(!target.equipment);
      assert.equal(game.tokenDecks[0].decay, 4);
    }
  }
});

test("Fire Ball misses without a curse and reflects damage while still applying burn", () => {
  for (const hit of [false, true]) {
    const game = createGame("v2-1234abcd");
    const caster = game.units[0];
    const target = game.units[6];
    Object.assign(caster, { x: 1, y: 3, location: "1,3", health: 4, abilities: [
      { name: "Fire Ball", cost: "3 Mana", text: "accuracy 50%, range of 2, deal 1 magic damage and the target is now burned" },
    ] });
    Object.assign(target, { x: 2, y: 3, location: "2,3", health: 4, abilities: [
      { name: "Arid Gleam", cost: "Passive", text: "While in a desert biome, this Mythos is immune to magic damage, also counter attack when any magic damage is dealt to this Mythos" },
    ] });
    game.board[3][1] = caster.id;
    game.board[3][2] = target.id;
    game.map.biomes[3][2] = "Desert";
    game.tokenDecks[0].burned = 4;
    game.mana[0] = 3;
    assert.equal(performAction(game, 1, { unitId: caster.id, manaAbility: "Fire Ball", targetId: target.id }, () => hit ? 0 : 0.9), true);
    assert.equal(caster.health, hit ? 2 : 4);
    assert.equal(target.health, 4);
    assert.equal(target.equipment?.cardId || null, hit ? "token:burned" : null);
  }
});

test("Fire Ball deals damage without replacing equipment when burn tokens are exhausted", () => {
  const game = createGame("v2-1234abcd");
  const caster = game.units[0];
  const target = game.units[6];
  Object.assign(caster, { x: 1, y: 3, location: "1,3", abilities: [
    { name: "Fire Ball", cost: "3 Mana", text: "accuracy 50%, range of 2, deal 1 magic damage and the target is now burned" },
  ] });
  Object.assign(target, { x: 2, y: 3, location: "2,3", health: 4, equipment: { cardId: "hunting-bow", owner: 2 } });
  game.board[3][1] = caster.id;
  game.board[3][2] = target.id;
  game.tokenDecks[0].burned = 0;
  game.mana[0] = 3;
  assert.equal(performAction(game, 1, { unitId: caster.id, manaAbility: "Fire Ball", targetId: target.id }, () => 0), true);
  assert.equal(target.health, 2);
  assert.equal(target.equipment.cardId, "hunting-bow");
  assert.equal(game.mana[0], 0);
});
test("Thorns defeats an attacker despite its shield and discards both correctly", () => {
  const game = createGame("v2-1234abcd");
  const attacker = game.units[0];
  const defender = game.units[6];
  Object.assign(attacker, { x: 1, y: 3, location: "1,3", health: 2, dice: ["melee"],
    equipment: { cardId: "wardens-shield", owner: 1 } });
  Object.assign(defender, { x: 2, y: 3, location: "2,3", health: 4, defenseDice: 1, dice: [], abilities: [
    { name: "Thorns", text: "When this mythos is attacked by melee attack damage it deals 2 attack damage back to the attacking mythos", cost: "Passive" },
  ] });
  game.board[3][1] = attacker.id;
  game.board[3][2] = defender.id;
  assert.equal(performAction(game, 1, { unitId: attacker.id, x: 2, y: 3 }, rolls([0, 0])), true);
  assert.equal(attacker.alive, false);
  assert.equal(defender.health, 4);
  assert.ok(game.basicCards[0].discard.includes("wardens-shield"));
  assert.ok(game.basicCards[0].discard.includes(UnifiedCards.mythosRef(attacker.mythosId)));
});

test("Ravage sets the attacker to 3 HP and grants another turn after an enemy is defeated", () => {
  const game = createGame("v2-1234abcd");
  const attacker = game.units[0];
  const defender = game.units[6];
  Object.assign(attacker, { x: 1, y: 3, location: "1,3", health: 1, maxHealth: 4, dice: ["melee"], abilities: [
    { name: "Ravage", text: "after defeating an enemy Mythos, this Mythos hp is set to 3 and they take an additional turn", cost: "Passive" },
  ] });
  Object.assign(defender, { x: 2, y: 3, location: "2,3", health: 1, defenseDice: 0, dice: [] });
  game.board[3][1] = attacker.id;
  game.board[3][2] = defender.id;
  assert.equal(performAction(game, 1, { unitId: attacker.id, x: 2, y: 3 }, rolls([0])), true);
  assert.equal(attacker.health, 3);
  assert.equal(defender.alive, false);
  assert.equal(game.lastDuel.attackerHealth, 3);
  assert.equal(game.currentPlayer, 1);
});

test("a newly deployed Mythos cannot use its movement ability", () => {
  const game = createGame("v2-1234abcd");
  const unit = game.units[0];
  Object.assign(unit, { x: 1, y: 3, location: "1,3", abilities: [
    { name: "Sand Crawler", cost: "Movement", text: "Move to any un occupied desert biome space" },
  ] });
  game.board[3][1] = unit.id;
  game.map.biomes[3][3] = "Desert";
  game.deployedUnitId = unit.id;
  game.pendingAttackUnitId = unit.id;
  assert.equal(performAction(game, 1, { unitId: unit.id, x: 3, y: 3, ability: "Sand Crawler" }), false);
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
  assert.equal(game.currentPlayer, 1);
  assert.equal(game.pendingAttackUnitId, unit.id);
  assert.equal(performAction(game, 1, { unitId: unit.id, endTurn: true }), true);
  assert.equal(game.currentPlayer, 2);
  assert.equal(performAction(game, 1, { unitId: unit.id, endTurn: true }), false);
});

test("deployment keeps the turn open even when no other Mythos can act", () => {
  const game = createGame("v2-1234abcd");
  const deployed = game.units[0];
  const stuck = game.units[1];
  Object.assign(stuck, { x: 2, y: 2, location: "2,2", move: 0, dice: ["melee"] });
  game.board[2][2] = stuck.id;
  assert.equal(performAction(game, 1, { unitId: deployed.id, x: 0, y: 1 }), true);
  assert.equal(game.currentPlayer, 1);
  assert.equal(game.pendingAttackUnitId, deployed.id);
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

test("saved decks produce playable units with the catalog's locked stats", () => {
  const game = createGame("v2-1234abcd");
  const unit = game.units[0];
  const stats = MythosData.catalog[0].baseStats;
  unit.defenseDice = stats.defenseDice;
  assert.equal(performAction(game, 1, { unitId: unit.id, x: 0, y: 1 }), true);
  assert.equal(performAction(game, 1, { unitId: unit.id, endTurn: true }), true);
  assert.equal(performAction(game, 2, { unitId: game.units[6].id, x: 6, y: 5 }), true);
  assert.equal(performAction(game, 2, { unitId: game.units[6].id, endTurn: true }), true);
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
  const spare = game.units[7];
  Object.assign(spare, { x: 8, y: 3, location: "8,3" });
  game.board[3][8] = spare.id;
  assert.equal(performAction(game, 1, { unitId: attacker.id, x: 6, y: 3 }, rolls([0, 5, 5])), true);
  assert.equal(game.board[3][5], attacker.id);
  assert.equal(game.board[3][6], null);
  assert.equal(game.gameOver, false);
});

test("defeating an equipped Mythos discards the attachment to its owner's pile", () => {
  const game = createGame("v2-1234abcd");
  const attacker = game.units[0];
  const defender = game.units[6];
  attacker.x = 1; attacker.y = 3; attacker.location = "1,3"; attacker.move = 3; attacker.dice = ["melee"];
  defender.x = 3; defender.y = 3; defender.location = "3,3"; defender.health = 1;
  defender.equipment = { cardId: "cursed-trinket", owner: 1 };
  game.board[3][1] = attacker.id;
  game.board[3][3] = defender.id;
  assert.equal(performAction(game, 1, { unitId: attacker.id, x: 3, y: 3 }, rolls([0])), true);
  assert.equal(defender.alive, false);
  assert.equal(defender.equipment, null);
  assert.deepEqual(game.basicCards[0].discard, ["cursed-trinket"]);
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

test("Destructo Disk attacks a Mythos or the center objective at range two", () => {
  for (const objectiveAttack of [false, true]) {
    const game = createGame("v2-1234abcd");
    const attacker = game.units[0];
    Object.assign(attacker, {
      x: 1, y: 3, location: "1,3", dice: ["magic"],
      abilities: [{ name: "Destructo Disk", text: "Fiascos magic dice can be used as if they were ranged attacks.", cost: "Passive" }],
    });

    game.board[3][1] = attacker.id;
    if (objectiveAttack) {
      const objective = game.objectives.find((item) => !item.home);
      assert.deepEqual([objective.x, objective.y], [3, 3]);
      game.pendingAttackUnitId = attacker.id;
      assert.equal(performAction(game, 1, { unitId: attacker.id, x: 3, y: 3 }, rolls([0, 0, 0, 0])), true);
      assert.equal(game.lastDuel.damageToDefender, 1);
      assert.equal(objective.bonus[0], 1);
    } else {
      const defender = game.units[6];
      Object.assign(defender, { x: 3, y: 3, location: "3,3", health: 3, defenseDice: 1 });
      game.board[3][3] = defender.id;
      assert.equal(performAction(game, 1, { unitId: attacker.id, x: 3, y: 3, attackMode: "ranged" }, rolls([0, 0])), true);
      assert.equal(defender.health, 2);
      assert.equal(game.lastDuel.attackerRolls[0].canceled, false);
    }
  }
});

test("Aurcottas boosts movement on the server and expires after the turn", () => {
  for (const [biome, distance] of [["Desert", 3], ["Woodlands", 2]]) {
    const game = createGame("v2-1234abcd");
    const unit = game.units[0];
    Object.assign(unit, { x: 1, y: 3, location: "1,3", move: 1, biome: "Woodlands" });
    game.board[3][1] = unit.id;
    game.map.biomes[3][1] = biome;
    game.basicCards[0].hand = ["aurcottas"];
    game.basicCards[1].hand = [];
    game.mana[0] = 2;
    assert.equal(BasicCards.play(game, 1, 0, null), true);
    assert.equal(performAction(game, 1, { unitId: unit.id, x: 1 + distance, y: 3 }), true);
    if (game.pendingAttackUnitId) assert.equal(performAction(game, 1, { unitId: unit.id, endTurn: true }), true);
    assert.equal(game.movementBoosts[0], 0);
  }
});

test("Wardens Shield is discarded to its owner when it blocks damage", () => {
  const game = createGame("v2-1234abcd");
  const attacker = game.units[0];
  const defender = game.units[6];
  Object.assign(attacker, { x: 1, y: 3, location: "1,3", dice: ["magic"] });
  Object.assign(defender, { x: 3, y: 3, location: "3,3", health: 3, defenseDice: 0, equipment: { cardId: "wardens-shield", owner: 2 } });
  game.board[3][1] = attacker.id;
  game.board[3][3] = defender.id;
  assert.equal(performAction(game, 1, { unitId: attacker.id, x: 3, y: 3 }, rolls([0])), true);
  assert.equal(defender.health, 3);
  assert.equal(defender.equipment, null);
  assert.ok(game.basicCards[1].discard.includes("wardens-shield"));
  assert.match(game.lastDuel.outcome, /shield blocks/i);
});

test("defeating a player's last Mythos on the board ends the match", () => {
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
  assert.ok(game.basicCards[1].discard.includes(UnifiedCards.mythosRef(defender.mythosId)));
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
  assert.equal(performAction(game, 1, { unitId: game.units[0].id, endTurn: true }), true);
  assert.deepEqual(game.mana, [0, 1]);
  assert.equal(performAction(game, 2, { unitId: game.units[6].id, x: 6, y: 1 }), true);
  assert.equal(performAction(game, 2, { unitId: game.units[6].id, endTurn: true }), true);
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

test("Blizzard sticks every enemy Mythos standing in a Glacial biome", () => {
  const game = createGame("v2-1234abcd");
  const caster = game.units[0];
  const [glacial, dry] = [game.units[6], game.units[7]];
  Object.assign(caster, { x: 1, y: 3, location: "1,3", abilities: [{ name: "Blizzard", cost: "2 mana", text: "x" }] });
  Object.assign(glacial, { x: 5, y: 3, location: "5,3" });
  Object.assign(dry, { x: 6, y: 3, location: "6,3" });
  for (const [unit, x] of [[caster, 1], [glacial, 5], [dry, 6]]) game.board[3][x] = unit.id;
  game.map.biomes[3][5] = "Glacial";
  game.map.biomes[3][6] = "Desert";
  game.mana[0] = 2;
  assert.equal(performAction(game, 1, { unitId: caster.id, manaAbility: "Blizzard" }), true);
  assert.equal(glacial.stuck, true);
  assert.notEqual(dry.stuck, true);
  assert.equal(game.mana[0], 0);
});

test("Heat Wave hits every Mythos in the chosen biome, one extra in Mountains", () => {
  const game = createGame("v2-1234abcd");
  const caster = game.units[0];
  const [first, second] = [game.units[6], game.units[7]];
  Object.assign(caster, { x: 1, y: 3, location: "1,3", abilities: [{ name: "Heat Wave", cost: "3 mana", text: "x" }] });
  Object.assign(first, { x: 5, y: 3, location: "5,3", health: 5, maxHealth: 5 });
  Object.assign(second, { x: 6, y: 3, location: "6,3", health: 5, maxHealth: 5 });
  for (const [unit, x] of [[caster, 1], [first, 5], [second, 6]]) game.board[3][x] = unit.id;
  game.map.biomes[3][5] = game.map.biomes[3][6] = "Mountains";
  game.mana[0] = 3;
  assert.equal(performAction(game, 1, { unitId: caster.id, manaAbility: "Heat Wave", targetId: first.id }), true);
  assert.equal(first.health, 3);
  assert.equal(second.health, 3);
});

test("Twin Blades makes an immediate attack on an adjacent enemy", () => {
  const game = createGame("v2-1234abcd");
  const caster = game.units[0];
  const target = game.units[6];
  Object.assign(caster, { x: 1, y: 3, location: "1,3", dice: ["melee", "melee"], abilities: [{ name: "Twin Blades", cost: "2 mana", text: "x" }] });
  Object.assign(target, { x: 2, y: 3, location: "2,3", health: 9, maxHealth: 9, defenseDice: 0 });
  game.board[3][1] = caster.id;
  game.board[3][2] = target.id;
  game.mana[0] = 2;
  assert.equal(performAction(game, 1, { unitId: caster.id, manaAbility: "Twin Blades", targetId: target.id }, () => 0), true);
  assert.ok(target.health < 9);
  assert.equal(game.mana[0], 0);
});

test("Illusive Retreat returns to the home objective and grants evasion in Glacial or Ocean", () => {
  const game = createGame("v2-1234abcd");
  const unit = game.units[0];
  const attacker = game.units[6];
  const home = game.objectives.find((objective) => objective.home === 1);
  Object.assign(unit, { x: 3, y: 3, location: "3,3", abilities: [{ name: "Illusive Retreat", cost: "Movement", text: "x" }] });
  game.board[3][3] = unit.id;
  game.map.biomes[home.y][home.x] = "Ocean";
  assert.equal(performAction(game, 1, { unitId: unit.id, x: 4, y: 3, ability: "Illusive Retreat" }), false);
  assert.equal(performAction(game, 1, { unitId: unit.id, x: home.x, y: home.y, ability: "Illusive Retreat" }), true);
  assert.deepEqual([unit.x, unit.y], [home.x, home.y]);
  assert.equal(unit.evasion, true);
  unit.health = 5;
  attacker.dice = ["melee", "melee"];
  const result = MythosCombat.resolve(attacker, unit, 1, () => 0, game);
  assert.equal(result.damageToDefender, 0);
  assert.equal(MythosCombat.applyDamage(attacker, unit, result).outcome, `${unit.name} evades the attack.`);
  assert.equal(unit.evasion, false);
});

test("Triple Strike and Evocate trigger when the Mythos is deployed", () => {
  const game = createGame("v2-1234abcd");
  const unit = game.units[0];
  const enemy = game.units[6];
  const spells = BasicCards.catalog.filter((card) => card.type === "Spell").slice(0, 2);
  Object.assign(unit, { x: 3, y: 3, location: "3,3", abilities: [
    { name: "Triple Strike", cost: "Passive", text: "x" }, { name: "Evocate", cost: "Passive", text: "x" }] });
  Object.assign(enemy, { x: 4, y: 3, location: "4,3", health: 5, maxHealth: 5 });
  const zone = game.basicCards[0];
  zone.deck = [...spells.map((card) => UnifiedCards.basicRef(card.id)), ...zone.deck];
  const handBefore = zone.hand.length;
  BasicCards.recordDeployment(game, unit);
  assert.equal(enemy.health, 2);
  assert.equal(zone.hand.length, handBefore + spells.length);
});

test("Spear of Wrath must be charged on an earlier turn, then deals 1 true damage (3 to Skylands)", () => {
  const game = createGame("v2-1234abcd");
  const caster = game.units[0];
  const target = game.units[6];
  Object.assign(caster, { x: 1, y: 3, location: "1,3", abilities: [{ name: "Spear of Wrath", cost: "Charge", text: "x" }] });
  Object.assign(target, { x: 5, y: 3, location: "5,3", health: 9, maxHealth: 9, biome: "Skylands" });
  game.board[3][1] = caster.id;
  game.board[3][5] = target.id;
  assert.equal(performAction(game, 1, { unitId: caster.id, manaAbility: "Spear of Wrath", targetId: target.id }, () => 0), false);
  assert.equal(performAction(game, 1, { unitId: caster.id, chargeAbility: "Spear of Wrath" }, () => 0), true);
  assert.equal(game.currentPlayer, 2);
  game.currentPlayer = 1;
  assert.equal(performAction(game, 1, { unitId: caster.id, manaAbility: "Spear of Wrath", targetId: target.id }, () => 0), true);
  assert.equal(target.health, 6);
  assert.equal(caster.charges.length, 0);
});

test("Light Speed makes the next mana card free", () => {
  const BasicCards = require("../basic-cards");
  const game = createGame("v2-1234abcd");
  game.lightSpeed = [true, false];
  assert.equal(BasicCards.cardCost(game, 1, { cost: 3 }), 0);
  assert.equal(BasicCards.cardCost(game, 2, { cost: 3 }), 3);
});

test("Mobilized Mycelium summons a shroom token in an open Woodlands space", () => {
  const game = createGame("v2-1234abcd");
  const caster = game.units[0];
  Object.assign(caster, { x: 1, y: 3, location: "1,3", abilities: [{ name: "Mobilized Mycelium", cost: "2 mana", text: "x" }] });
  game.board[3][1] = caster.id;
  game.mana[0] = 2;
  game.map.biomes[3][2] = "Woodlands";
  const spot = require("../abilities").manaTiles(game, caster, caster.abilities[0])[0];
  assert.ok(spot);
  assert.equal(performAction(game, 1, { unitId: caster.id, manaAbility: "Mobilized Mycelium", x: spot.x, y: spot.y }, () => 0), true);
  assert.ok(game.units.some((item) => item.tokenType === "shroom" && item.x === spot.x && item.y === spot.y));
  assert.equal(game.mana[0], 0);
});

test("Snotosis queues a summon that its owner resolves from a chosen source and space, using the same name only", () => {
  const BasicCards = require("../basic-cards");
  const game = createGame("v2-1234abcd");
  const host = game.units[0];
  const copy = game.units.find((unit) => unit !== host && unit.player === 1);
  const other = game.units.find((unit) => unit !== host && unit !== copy && unit.player === 1);
  Object.assign(host, { x: 3, y: 3, location: "3,3", abilities: [{ name: "Snotosis", cost: "Passive", text: "x" }] });
  Object.assign(copy, { mythosId: host.mythosId, name: host.name });
  other.tags = [...(host.tags || [])];
  game.board[3][3] = host.id;
  const zone = game.basicCards[0];
  zone.deck = [UnifiedCards.unitRef(copy.id), UnifiedCards.unitRef(other.id)];
  zone.discard = [];
  BasicCards.afterDamage(game, host, host.health + 1);
  assert.equal(BasicCards.beginSummons(game, 1), true);
  assert.deepEqual(game.summonChoice.deck, [copy.id]);
  assert.equal(game.summonChoice.from, "deck");
  const spot = game.summonChoice.spots[0];
  assert.equal(performAction(game, 1, { endTurn: true }), false);
  assert.equal(BasicCards.resolveSummon(game, 1, "deck", spot.x, spot.y), true);
  assert.equal(copy.location, `${spot.x},${spot.y}`);
  assert.equal(other.location, null);
  assert.equal(BasicCards.beginSummons(game, 1), false);
});

test("moving keeps the turn open and turns charging off, while an attack ends the turn", () => {
  const MythosAbilities = require("../abilities");
  const game = createGame("v2-1234abcd");
  const unit = game.units[0];
  const enemy = game.units[6];
  Object.assign(unit, { x: 1, y: 3, location: "1,3", move: 2, dice: ["melee"] });
  Object.assign(enemy, { x: 3, y: 3, location: "3,3", health: 30 });
  game.board[3][1] = unit.id;
  game.board[3][3] = enemy.id;
  const spear = { name: "Spear of Wrath", cost: "Charge", text: "Deal 1 true damage" };
  unit.abilities = [spear];
  game.hasMoved = false;
  assert.equal(MythosAbilities.canCharge(game, unit, spear), true);
  assert.equal(performAction(game, 1, { unitId: unit.id, x: 2, y: 3 }), true);
  assert.equal(game.currentPlayer, 1);
  assert.equal(game.hasMoved, true);
  assert.equal(MythosAbilities.canCharge(game, unit, spear), false);
  assert.equal(performAction(game, 1, { unitId: unit.id, x: 2, y: 2 }), false);
  assert.equal(performAction(game, 1, { unitId: unit.id, x: 3, y: 3 }, () => 0), true);
  assert.equal(game.currentPlayer, 2);
});

test("Skylands Mythos fly over blockers and the ocean, and take double ranged damage", () => {
  const MythosAbilities = require("../abilities");
  const game = createGame("v2-1234abcd");
  const flyer = game.units[0];
  const blocker = game.units[6];
  game.map.biomes.forEach((row) => row.fill("Woodlands"));
  Object.assign(flyer, { x: 1, y: 3, location: "1,3", move: 2, biome: "Skylands" });
  Object.assign(blocker, { x: 2, y: 3, location: "2,3" });
  game.board[3][1] = flyer.id;
  game.board[3][2] = blocker.id;
  game.board[3][4] = null;
  const options = MythosAbilities.movementOptions(game, flyer, 2);
  assert.ok(options.has("3,3") && !options.get("3,3").occupant);
  assert.equal(options.get("2,3").occupant, blocker);
  flyer.biome = "Woodlands";
  assert.equal(MythosAbilities.movementOptions(game, flyer, 2).has("3,3"), false);

  const rolls = () => 0.0;
  const attacker = { ...game.units[1], dice: ["ranged"], x: 0, y: 0 };
  const hit = (biome) => MythosCombat.resolve(attacker, { ...blocker, biome, defenseDice: 0, dice: [] }, 2, rolls, game).damageToDefender;
  assert.equal(hit("Skylands"), hit("Woodlands") * 2);
});

test("Skylands Mythos cross the ocean but are slowed when they start in it", () => {
  const MythosAbilities = require("../abilities");
  const game = createGame("v2-1234abcd");
  const flyer = game.units[0];
  game.map.biomes.forEach((row) => row.fill("Woodlands"));
  game.map.biomes[3][2] = "Ocean";
  Object.assign(flyer, { x: 1, y: 3, location: "1,3", move: 3, biome: "Skylands" });
  game.board[3][1] = flyer.id;
  assert.ok(MythosAbilities.movementOptions(game, flyer, 3).has("4,3"));
  flyer.x = 2; flyer.y = 3;
  assert.equal(MythosAbilities.movementOptions(game, flyer, 3).has("4,3"), false);
  flyer.biome = "Skylands Ocean";
  assert.ok(MythosAbilities.movementOptions(game, flyer, 3).has("4,3"));
});

// Places units on an all-Woodlands board: each entry is [unit index, x, overrides].
function arena(...entries) {
  const game = createGame("v2-1234abcd");
  game.map.biomes.forEach((row) => row.fill("Woodlands"));
  const units = entries.map(([index, x, extra]) => {
    const unit = game.units[index];
    Object.assign(unit, { x, y: 3, location: `${x},3`, health: 9, maxHealth: 9, abilities: [], ...extra });
    game.board[3][x] = unit.id;
    return unit;
  });
  return { game, units };
}
const passive = (name) => ({ abilities: [{ name, cost: "Passive", text: "x" }] });

test("a Blizzard stuck effect lasts for only one of that Mythos's turns", () => {
  const { game, units: [caster, target] } = arena([0, 1, { abilities: [{ name: "Blizzard", cost: "2 mana", text: "x" }] }], [6, 5]);
  game.map.biomes[3][5] = "Glacial";
  game.mana[0] = 2;
  assert.equal(performAction(game, 1, { unitId: caster.id, manaAbility: "Blizzard" }), true);
  assert.equal(performAction(game, 1, { endTurn: true }), true);
  assert.equal(target.stuck, true);
  assert.equal(performAction(game, 2, { endTurn: true }), true);
  assert.equal(target.stuck, false);
});

test("Bubble Up takes the equip slot and pops at the end of that Mythos's turn", () => {
  const { game, units: [caster] } = arena([0, 1, { abilities: [{ name: "Bubble Up", cost: "1 mana", text: "x" }] }]);
  caster.equipment = { cardId: "hunters-bow", owner: 1 };
  game.mana[0] = 1;
  assert.equal(performAction(game, 1, { unitId: caster.id, manaAbility: "Bubble Up", targetId: caster.id }), true);
  assert.deepEqual(caster.equipment, { cardId: "bubble", owner: 1 });
  assert.ok(game.basicCards[0].discard.includes("hunters-bow"));
  assert.equal(performAction(game, 1, { endTurn: true }), true);
  assert.equal(caster.equipment, null);
  assert.ok(!game.basicCards[0].discard.includes("bubble"));
});

test("Triple Strike asks which adjacent enemy to hit when there are several", () => {
  const { game, units: [unit, weak, strong] } = arena([0, 3, { abilities: [{ name: "Triple Strike", cost: "Passive", text: "x" }] }],
    [6, 4, { health: 5 }], [7, 2]);
  BasicCards.recordDeployment(game, unit);
  assert.equal(weak.health, 5);
  assert.equal(game.reaction.choice.effect, "triple-strike");
  assert.equal(submitChoice(game, 1, strong.id), true);
  assert.deepEqual([weak.health, strong.health], [5, 6]);
  assert.equal(game.reaction, null);
});

test("Nemato Shock waits for its owner, and a defeated mover ends the turn", () => {
  const shock = { abilities: [{ name: "Nemato Shock", cost: "Passive", text: "x" }], dice: ["melee", "melee", "melee"] };
  for (const answer of ["skip", "strike"]) {
    const { game, units: [mover, striker] } = arena([0, 1, { health: 1, defenseDice: 0 }], [6, 3, shock], [1, 6]);
    assert.equal(performAction(game, 1, { unitId: mover.id, x: 2, y: 3 }), true);
    assert.equal(mover.health, 1);
    assert.equal(game.reaction.choice.player, striker.player);
    assert.equal(submitChoice(game, 1, answer), false);
    assert.equal(submitChoice(game, 2, answer, () => 0), true);
    assert.equal(Boolean(mover.location), answer === "skip");
    assert.equal(game.currentPlayer, answer === "skip" ? 1 : 2);
  }
});

test("Harmonize makes the next Harmonize free that turn", () => {
  const harmonize = { dice: [], abilities: [{ name: "Harmonize", cost: "2 mana", text: "x" }] };
  const { game, units: [first, second, enemy] } = arena([0, 1, harmonize], [1, 3, harmonize], [6, 2]);
  game.mana[0] = 2;
  for (const caster of [first, second]) {
    assert.equal(performAction(game, 1, { unitId: caster.id, manaAbility: "Harmonize", targetId: enemy.id }), true);
    assert.equal(game.mana[0], 0);
  }
});

test("Heavy Shove moves an adjacent enemy and takes its space", () => {
  const { game, units: [caster, target] } = arena([0, 2, { abilities: [{ name: "Heavy Shove", cost: "Movement", text: "x" }] }], [6, 3]);
  assert.equal(performAction(game, 1, { unitId: caster.id, manaAbility: "Heavy Shove", targetId: target.id, x: 4, y: 3 }), true);
  assert.deepEqual([target.x, caster.x], [4, 3]);
});

test("Slab Claw spends 1 mana to counter an enemy card", () => {
  const { game, units: [, claw] } = arena([0, 1], [6, 5, { abilities: [{ name: "Slab Claw", cost: "1 mana", text: "x" }] }]);
  game.mana = [5, 1];
  game.basicCards[0].hand = ["mana-potion"];
  game.basicCards[1].hand = [];
  assert.equal(BasicCards.play(game, 1, 0, null), true);
  const [entry] = game.reaction.stack;
  assert.equal(BasicCards.counterWithClaw(game, 2, claw.id, entry.id), true);
  assert.equal(game.reaction, null);
  assert.equal(game.mana[1], 0);
  assert.equal(game.basicCards[0].discard.at(-1), "mana-potion");
});

test("Explosion damages neighbours and a charged Pheonix Flame returns to the deck", () => {
  const { game, units: [bomb, neighbour] } = arena([0, 2, passive("Explosion")], [6, 3, { charges: ["Pheonix Flame"] }]);
  BasicCards.damageUnit(game, bomb, 9);
  assert.equal(neighbour.health, 7);
  assert.equal(BasicCards.damageUnit(game, neighbour, 9), true);
  assert.equal(neighbour.location, null);
  assert.ok(game.basicCards[1].deck.includes(UnifiedCards.unitRef(neighbour.id)));
  assert.equal(game.basicCards[1].discard.includes(UnifiedCards.mythosRef(neighbour.mythosId)), false);
});

test("Pick Pocket steals mana and Beatdown attacks a survivor again", () => {
  const { game, units: [attacker, defender] } = arena([0, 2, { dice: ["magic"], abilities: [{ name: "Pick Pocket", cost: "Passive", text: "x" }, { name: "Beatdown", cost: "Passive", text: "x" }] }],
    [6, 3, { dice: [], defenseDice: 0 }]);
  game.mana = [0, 3];
  BasicCards.performDuel(game, attacker, defender, 1, () => 0);
  assert.equal(defender.health, 7);
  assert.deepEqual(game.mana, [2, 1]);
});

test("new When Played abilities ask their owner and the AI can answer each one", () => {
  const MythosAI = require("../ai-strategy");
  for (const name of ["Loot Box", "Necromancy", "Grave Robber", "Reaping"]) {
    const { game, units: [source] } = arena([0, 2, passive(name)], [1, 4]);
    const zone = game.basicCards[0];
    game.positions = MythosMap.positions(game.map.seed);
    const fallen = game.units[2];
    fallen.alive = false;
    zone.discard = [UnifiedCards.mythosRef(fallen.mythosId)];
    const summoner = BasicCards.catalog.find((card) => card.type === "Summoner");
    zone.hand = summoner ? [summoner.id] : [];
    zone.deck = ["mana-potion", "healing-potion"];
    BasicCards.recordDeployment(game, source, { fromHand: true });
    if (name === "Reaping" && !summoner) continue;
    assert.equal(game.reaction?.choice.player, 1, name);
    assert.equal(BasicCards.viewForPlayer(game, 2).reaction.choice.options, undefined);
    while (game.reaction) assert.equal(BasicCards.chooseSpell(game, 1, MythosAI.spellChoice(game, 1)), true, name);
  }
});
