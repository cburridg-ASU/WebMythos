const test = require("node:test");
const assert = require("node:assert/strict");
const { createGame, submitAction, passSpellWindow } = require("../server");
const MythosData = require("../mythos-data");
const UnifiedCards = require("../unified-cards");
const BasicCards = require("../basic-cards");
const MythosMap = require("../map-layout");
const MythosAI = require("../ai-strategy");
MythosData.catalog.push(...require("./fixtures/roster")());
test.before(require("./fixtures/basic-catalog"));

function setup(hand1 = [], hand2 = []) {
  const game = createGame("v2-1234abcd");
  for (const row of game.map.biomes) row.fill("Woodlands");
  for (const zone of game.basicCards) zone.hand = [];
  game.basicCards[0].hand = [...hand1];
  game.basicCards[1].hand = [...hand2];
  game.mana = [5, 5];
  return game;
}

function place(game, player, x, y) {
  const unit = game.units.find((item) => item.player === player && !item.location);
  Object.assign(unit, { x, y, location: `${x},${y}`, move: 2, abilities: [], stuck: false });
  game.board[y][x] = unit.id;
  for (const zone of game.basicCards) {
    zone.deck = zone.deck.filter((ref) => ref !== `unit:${unit.id}`);
    zone.hand = zone.hand.filter((ref) => ref !== `unit:${unit.id}`);
  }
  return unit;
}

const openSpot = (game, unit) => BasicCards.moveSpots(game, unit)[0];

test("only one Summoner can be played per turn and Legendary cards are limited to one copy", () => {
  const game = setup(["kazim-journeyman", "alchemist-trainee"]);
  assert.equal(BasicCards.byId.get("kazim-journeyman").cost, 0);
  assert.equal(BasicCards.play(game, 1, 0, null), true);
  assert.equal(BasicCards.play(game, 1, 0, null), false);
  assert.equal(UnifiedCards.copyLimit({ kind: "basic", data: BasicCards.byId.get("dark-leader-mardoon") }), 1);
  for (let run = 0; run < 20; run++) {
    assert.ok(BasicCards.randomDeck().filter((id) => id === "dark-leader-mardoon").length <= 1);
  }
});

test("Kazim discounts the next spell and returns it to the deck from the desert", () => {
  const game = setup(["kazim-journeyman", "inventory"]);
  const unit = place(game, 1, 3, 3);
  game.map.biomes[3][3] = "Desert";
  assert.equal(BasicCards.play(game, 1, 0, null), true);
  BasicCards.byId.get("inventory").cost = 4;
  game.basicCardCatalog = BasicCards.snapshot();
  game.mana[0] = 1;
  const deck = game.basicCards[0].deck.length;
  assert.equal(BasicCards.play(game, 1, 0, null), true);
  BasicCards.byId.get("inventory").cost = 1;
  assert.equal(game.mana[0], 0);
  assert.equal(game.spellDiscount[0], false);
  assert.equal(BasicCards.passReaction(game, 2).passed, true);
  assert.equal(BasicCards.passReaction(game, 1).resolved, true);
  assert.equal(game.basicCards[0].discard.includes("inventory"), false);
  // Two cards drawn, the spell shuffled back in.
  assert.equal(game.basicCards[0].deck.length, deck - 1);
  assert.equal(unit.alive, true);
});

test("Frost Gaurd Evoker counters an enemy move and holds a glacial Mythos through its next turn", () => {
  const game = setup([], ["frost-guard-evoker"]);
  const unit = place(game, 1, 3, 3);
  game.map.biomes[3][3] = "Glacial";
  const spot = openSpot(game, unit);
  const move = { unitId: unit.id, x: spot.x, y: spot.y };
  assert.equal(submitAction(game, 1, move), true);
  assert.equal(unit.location, "3,3");
  assert.equal(game.reaction.priority, 2);
  assert.deepEqual(MythosAI.cardAction(game, 2), { index: 0, targetId: null });
  assert.equal(BasicCards.play(game, 2, 0, null), true);
  assert.equal(game.reaction, null);
  assert.equal(unit.location, "3,3");
  assert.equal(submitAction(game, 1, move), false);
  // The countered move still used up the turn's movement.
  assert.deepEqual([game.hasMoved, game.pendingAttackUnitId], [true, unit.id]);
  BasicCards.endTurnEffects(game, 1);
  assert.equal(unit.stuck, true);
  BasicCards.endTurnEffects(game, 1);
  assert.equal(unit.stuck, false);
});

test("passing on a counter window completes the move", () => {
  const game = setup([], ["frost-guard-evoker"]);
  const unit = place(game, 1, 3, 3);
  const spot = openSpot(game, unit);
  assert.equal(submitAction(game, 1, { unitId: unit.id, x: spot.x, y: spot.y }), true);
  assert.equal(passSpellWindow(game, 2), true);
  assert.equal(unit.location, `${spot.x},${spot.y}`);
});

test("Wind Ward Evoker moves any Mythos one space", () => {
  const game = setup(["wind-ward-evoker"]);
  const enemy = place(game, 2, 3, 3);
  assert.equal(BasicCards.play(game, 1, 0, enemy.id), true);
  const [x, y] = game.reaction.choice.options[0].split(",").map(Number);
  assert.equal(BasicCards.chooseSpell(game, 1, "0,0"), false);
  assert.equal(BasicCards.chooseSpell(game, 1, `${x},${y}`), true);
  assert.equal(enemy.location, `${x},${y}`);
  assert.equal(game.reaction, null);
});

test("Dark Leader Mardoon deploys only a Demon Mythos from the deck", () => {
  const game = setup(["dark-leader-mardoon"]);
  const demon = game.units.find((unit) => unit.player === 1);
  const other = game.units.find((unit) => unit.player === 1 && unit !== demon);
  for (const unit of game.units) unit.tags = [];
  demon.tags = ["Demon"];
  game.basicCards[0].deck = [`unit:${demon.id}`, `unit:${other.id}`];
  assert.equal(BasicCards.play(game, 1, 0, null), true);
  assert.equal(BasicCards.chooseSpell(game, 1, other.id), false);
  assert.equal(BasicCards.chooseSpell(game, 1, demon.id), true);
  const spot = MythosMap.positions(game.seed).spawns[1][0];
  assert.equal(BasicCards.chooseSpell(game, 1, `${spot.x},${spot.y}`), true);
  assert.equal(demon.location, `${spot.x},${spot.y}`);
});

test("Alchemist Trainee fetches a card and may play an Alchemist card for free", () => {
  const game = setup(["alchemist-trainee"]);
  game.basicCards[0].deck = ["mana-potion", "shernade"];
  game.mana[0] = 0;
  assert.equal(BasicCards.play(game, 1, 0, null), true);
  assert.equal(MythosAI.spellChoice(game, 1), "mana-potion");
  assert.equal(BasicCards.chooseSpell(game, 1, "mana-potion"), true);
  assert.equal(game.reaction.choice.stage, "play");
  assert.equal(BasicCards.chooseSpell(game, 1, "play"), true);
  assert.equal(game.mana[0], 4);
  assert.deepEqual(game.basicCards[0].hand, []);
  assert.deepEqual(game.basicCards[0].deck, ["shernade"]);
});
