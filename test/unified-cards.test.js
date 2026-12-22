const test = require("node:test");
const assert = require("node:assert/strict");
const MythosData = require("../mythos-data");
const BasicCards = require("../basic-cards");
const Cards = require("../unified-cards");
const { createGame, performAction } = require("../server");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

MythosData.catalog.push(...require("./fixtures/roster")());
test.before(require("./fixtures/basic-catalog"));

function deck() {
  const mythos = MythosData.catalog.slice(0, 6).map((item) => Cards.mythosRef(item.id));
  const basics = BasicCards.catalog.slice(0, 4).flatMap((card, index) => Array(index === 3 ? 2 : 4).fill(Cards.basicRef(card.id)));
  return [...mythos, ...basics];
}

test("unified decks enforce minimum Mythos and copy limits, including legendary tags", () => {
  const first = MythosData.catalog[0];
  const previous = first.tags;
  first.tags = ["Legendary"];
  try {
    const cards = deck();
    assert.equal(Cards.validDeck(cards), true);
    assert.equal(Cards.validDraft([cards[0], cards[0]]), false);
    assert.equal(Cards.validDraft(Array(4).fill(cards[1])), true);
    assert.equal(Cards.validDraft(Array(5).fill(cards[1])), false);
    assert.equal(Cards.validDraft(Array(5).fill(cards[6])), false);
    const tooFew = [...cards.slice(0, 5), ...BasicCards.catalog.slice(0, 5).flatMap((card) => Array(3).fill(Cards.basicRef(card.id)))];
    assert.equal(Cards.validDeck(tooFew), false);
    assert.equal(Cards.validDeck(Cards.fill([], () => 0)), true);
  } finally {
    first.tags = previous;
  }
});

test("migration fills a legal deck and opening hands always contain a Mythos", () => {
  const oldTeam = MythosData.catalog.slice(0, 6).map((item) => ({ mythosId: item.id }));
  const oldBasics = BasicCards.catalog.slice(0, 10).map((card) => card.id);
  const migrated = Cards.migrate(oldTeam, oldBasics, () => 0);
  assert.equal(Cards.validDeck(migrated), true);
  for (const member of oldTeam) assert.ok(migrated.includes(Cards.mythosRef(member.mythosId)));
  for (const id of oldBasics) assert.ok(migrated.includes(Cards.basicRef(id)));
  for (const random of [() => 0, () => 0.999]) {
    const created = Cards.createZones([migrated, migrated], random);
    assert.ok(created.zones.every((zone) => zone.hand.length === 3 && zone.hand.some(Cards.isUnit)));
    assert.equal(new Set(created.units.map((unit) => unit.id)).size, created.units.length);
  }
});

test("legacy decks are not migrated while basic cards are unavailable", () => {
  const context = { MythosData, BasicCards: { source: "unavailable" } };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "unified-cards.js"), "utf8"), context);
  assert.throws(() => context.UnifiedCards.migrate([], ["healing-potion"]), /catalog is unavailable/i);
});

test("server allows deployment only from the current hand and hides undeployed opponents", () => {
  const game = createGame("v2-1234abcd", [deck(), deck()]);
  const hand = game.basicCards[0].hand;
  const available = game.units.find((unit) => unit.player === 1 && hand.includes(Cards.unitRef(unit.id)));
  const hidden = game.units.find((unit) => unit.player === 1 && !hand.includes(Cards.unitRef(unit.id)));
  const view = Cards.viewForPlayer(game, 2);
  assert.equal(view.basicCards[0].hand, null);
  assert.ok(!view.units.some((unit) => unit.player === 1));
  assert.equal(performAction(game, 1, { unitId: hidden.id, x: 0, y: 1 }), false);
  assert.equal(performAction(game, 1, { unitId: available.id, x: 0, y: 1 }), true);
  assert.ok(!hand.includes(Cards.unitRef(available.id)));
  assert.equal(available.location, "0,1");
  assert.ok(Cards.viewForPlayer(game, 2).units.some((unit) => unit.id === available.id));
});

test("online matches retain the starting basic card catalog without revealing deck composition", () => {
  const game = createGame("v2-1234abcd", [deck(), deck()]);
  const card = BasicCards.byId.get("healing-potion");
  const originalCost = card.cost;
  const view = Cards.viewForPlayer(game, 2);
  try {
    card.cost = originalCost + 5;
    assert.equal(BasicCards.get(card.id, game).cost, originalCost);
    assert.equal(view.basicCardCatalog.find((item) => item.id === card.id).cost, originalCost);
    assert.deepEqual(view.basicCardCatalog.map((item) => item.id), BasicCards.catalog.map((item) => item.id));
    assert.equal(view.basicCards[0].hand, null);
    assert.equal(view.basicCards[0].deck, undefined);
  } finally {
    card.cost = originalCost;
  }
});

test("a second Mythos cannot deploy during the same turn", () => {
  const game = createGame("v2-1234abcd", [deck(), deck()]);
  const zone = game.basicCards[0];
  const first = game.units.find((unit) => unit.player === 1 && zone.hand.includes(Cards.unitRef(unit.id)));
  const second = game.units.find((unit) => unit.player === 1 && unit !== first);
  const secondRef = Cards.unitRef(second.id);
  const deckIndex = zone.deck.indexOf(secondRef);
  if (deckIndex >= 0) zone.hand.push(...zone.deck.splice(deckIndex, 1));
  const friendly = game.units.find((unit) => unit.player === 1 && unit !== first && unit !== second);
  friendly.x = 1;
  friendly.y = 3;
  friendly.location = "1,3";
  game.board[3][1] = friendly.id;
  assert.equal(performAction(game, 1, { unitId: first.id, x: 0, y: 1 }), true);
  assert.equal(game.currentPlayer, 1);
  assert.equal(performAction(game, 1, { unitId: second.id, x: 0, y: 5 }), false);
  assert.ok(zone.hand.includes(secondRef));
});

test("a failed start-of-turn draw loses, even when cards remain in hand", () => {
  const game = createGame("v2-1234abcd", [deck(), deck()]);
  game.basicCards[1].deck.length = 0;
  assert.ok(game.basicCards[1].hand.length);
  assert.equal(performAction(game, 1, { endTurn: true }), true);
  assert.equal(game.gameOver, true);
  assert.equal(game.winner, 1);
  assert.match(game.message, /could not draw/);
});
