const test = require("node:test");
const assert = require("node:assert/strict");
const MythosData = require("../mythos-data");
const BasicCards = require("../basic-cards");
const UnifiedCards = require("../unified-cards");
const { createGame, performAction, submitAction, passSpellWindow } = require("../server");

MythosData.catalog.push(...require("./fixtures/roster")());
test.before(require("./fixtures/basic-catalog"));

function makeGame() {
  const mythos = MythosData.catalog.slice(0, 6).map((item) => UnifiedCards.mythosRef(item.id));
  const basics = BasicCards.catalog.slice(0, 4).flatMap((card, index) => Array(index === 3 ? 2 : 4).fill(UnifiedCards.basicRef(card.id)));
  const game = createGame("v2-1234abcd", [[...mythos, ...basics], [...mythos, ...basics]]);
  game.mana = [20, 20];
  return game;
}

function resolve(game) {
  assert.ok(BasicCards.passReaction(game, game.reaction.priority, () => 0));
  assert.ok(BasicCards.passReaction(game, game.reaction.priority, () => 0));
}

test("nested Counter Spells spend mana, discard correctly, and preserve the original spell", () => {
  const game = makeGame();
  game.basicCards[0].hand = ["inventory", "counter-spell"];
  game.basicCards[0].deck = ["healing-potion", "mana-potion", "shernade"];
  game.basicCards[1].hand = ["counter-spell"];
  assert.equal(BasicCards.play(game, 1, 0), true);
  assert.equal(BasicCards.play(game, 2, 0, game.reaction.stack[0].id), true);
  assert.equal(BasicCards.play(game, 1, 0, game.reaction.stack[1].id), true);
  assert.equal(BasicCards.passReaction(game, 1), null);
  resolve(game);
  assert.deepEqual(game.basicCards[0].discard, ["counter-spell"]);
  assert.deepEqual(game.basicCards[1].discard, ["counter-spell"]);
  assert.equal(game.reaction.stack.length, 1);
  resolve(game);
  assert.equal(game.reaction.choice.kind, "inventory");
  assert.equal(UnifiedCards.viewForPlayer(game, 2).basicCards[0].hand, null);
  assert.equal(BasicCards.chooseSpell(game, 2, 0), false);
  assert.equal(BasicCards.chooseSpell(game, 1, 1), true);
  assert.equal(game.basicCards[0].deck[0], "mana-potion");
  assert.deepEqual(game.mana, [18, 19]);
  assert.equal(game.reaction, null);
});

test("Counter Spell discards a countered Polymorph without transforming its target", () => {
  const game = makeGame();
  const target = game.units[6];
  Object.assign(target, { x: 2, y: 3, location: "2,3" });
  game.board[3][2] = target.id;
  game.basicCards[0].hand = ["polymorph"];
  game.basicCards[1].hand = ["counter-spell"];
  const name = target.name;
  assert.equal(BasicCards.play(game, 1, 0, target.id), true);
  assert.equal(BasicCards.play(game, 2, 0, game.reaction.stack[0].id), true);
  resolve(game);
  assert.equal(game.reaction, null);
  assert.equal(target.name, name);
  assert.deepEqual(game.cardEvents.map((event) => [event.phase, event.cardId]), [
    ["play", "polymorph"], ["play", "counter-spell"], ["effect", "counter-spell"],
  ]);
  assert.deepEqual(game.basicCards[0].discard, ["polymorph"]);
  assert.deepEqual(game.basicCards[1].discard, ["counter-spell"]);
  assert.deepEqual(game.mana, [19, 19]);
});

test("Counter Sigil stops items, equips and summoners, and uncountered ones resolve after both pass", () => {
  const game = makeGame();
  const ally = game.units[0];
  Object.assign(ally, { x: 2, y: 3, location: "2,3", alive: true });
  game.board[3][2] = ally.id;
  for (const [cardId, targetId] of [["mana-potion", null], ["hunters-bow", ally.id], ["wind-ward-evoker", ally.id]]) {
    game.mana = [20, 20];
    game.basicCards[0].hand = [cardId];
    game.basicCards[1].hand = ["counter-spell"];
    game.basicCards[0].discard = [];
    assert.equal(BasicCards.play(game, 1, 0, targetId), true, cardId);
    assert.equal(BasicCards.play(game, 2, 0, game.reaction.stack[0].id), true);
    resolve(game);
    assert.equal(game.reaction, null, cardId);
    assert.ok(!ally.equipment);
    assert.deepEqual(game.basicCards[0].discard, [cardId]);
  }
  game.mana = [20, 20];
  game.summonerUsed = [false, false];
  game.basicCards[0].hand = ["wind-ward-evoker"];
  game.basicCards[1].hand = ["counter-spell"];
  BasicCards.play(game, 1, 0, ally.id);
  resolve(game);
  assert.equal(game.reaction.choice.kind, "wind-ward");

  game.reaction = null;
  game.basicCards[0].hand = ["mana-potion"];
  BasicCards.play(game, 1, 0, null);
  const before = game.mana[0];
  resolve(game);
  assert.equal(game.mana[0], before + 4);

  game.mana = [20, 0];
  game.basicCards[0].hand = ["mana-potion"];
  BasicCards.play(game, 1, 0, null);
  assert.equal(game.reaction, null, "an unaffordable counter opens no window");
});

test("Polymorph fizzles if its target leaves the battlefield before resolution", () => {
  const game = makeGame();
  const target = game.units[6];
  Object.assign(target, { x: 2, y: 3, location: "2,3" });
  game.board[3][2] = target.id;
  Object.assign(game.units[7], { x: 4, y: 3, location: "4,3" });
  game.board[3][4] = game.units[7].id;
  Object.assign(game.units[0], { x: 1, y: 3, location: "1,3" });
  game.board[3][1] = game.units[0].id;
  game.basicCards[0].hand = ["polymorph"];
  assert.equal(BasicCards.play(game, 1, 0, target.id), true);
  BasicCards.defeatUnit(game, target);
  resolve(game);
  assert.deepEqual(game.basicCards[0].discard, ["polymorph"]);
  assert.equal(target.polymorphOriginal, undefined);
});

test("Polymorph restores its original form and returns to the deck when cast on Glacial", () => {
  const game = makeGame();
  const target = game.units[6];
  Object.assign(target, { x: 2, y: 3, location: "2,3", health: 1 });
  game.board[3][2] = target.id;
  game.map.biomes[3][2] = "Glacial";
  game.basicCards[0].hand = ["polymorph"];
  const original = { name: target.name, maxHealth: target.maxHealth, dice: target.dice.slice() };
  assert.equal(BasicCards.play(game, 1, 0, target.id), true);
  resolve(game);
  assert.deepEqual([target.name, target.health, target.move, target.defenseDice], ["Fluffle", 2, 1, 1]);
  assert.deepEqual(game.cardEvents.at(-1).targets, [{ x: 2, y: 3, unitId: target.id }]);
  assert.deepEqual(target.dice, ["melee"]);
  BasicCards.discardEquipment(game, target);
  assert.equal(target.name, original.name);
  assert.equal(target.health, original.maxHealth);
  assert.deepEqual(target.dice, original.dice);
  assert.ok(game.basicCards[0].deck.includes("polymorph"));
  assert.ok(!game.basicCards[0].discard.includes("polymorph"));
});

test("a polymorphed Guish returns to its token deck on defeat", () => {
  const game = makeGame();
  const rod = game.units[0];
  Object.assign(rod, { x: 2, y: 3, location: "2,3", equipment: { cardId: "old-fishing-rod", owner: 1 } });
  game.map.biomes[3][2] = "Ocean";
  game.board[3][2] = rod.id;
  game.tokenDecks[0].guish = 1;
  BasicCards.summonFishingTokens(game, 1);
  const token = game.units.find((unit) => unit.tokenType === "guish");
  game.basicCards[1].hand = ["polymorph"];
  assert.equal(BasicCards.play(game, 2, 0, token.id), true);
  resolve(game);
  assert.equal(BasicCards.damageUnit(game, token, 2), true);
  assert.equal(game.tokenDecks[0].guish, 1);
  assert.ok(game.basicCards[1].discard.includes("polymorph"));
  assert.ok(!game.basicCards[0].discard.includes(UnifiedCards.mythosRef(token.mythosId)));
});

test("Quick Switch returns the selected friendly Mythos fully reset without consuming deployment", () => {
  const game = makeGame();
  const [target, replacement] = game.units.filter((unit) => unit.player === 1);
  Object.assign(target, { x: 2, y: 3, location: "2,3", health: 1, damageTaken: 2, stuck: true, doomDefensePlayer: 2 });
  game.board[3][2] = target.id;
  game.basicCards[0].hand = ["quick-switch", UnifiedCards.unitRef(replacement.id)];
  assert.equal(BasicCards.play(game, 1, 0, target.id), true);
  resolve(game);
  assert.equal(BasicCards.chooseSpell(game, 1, replacement.id), true);
  assert.equal(game.board[3][2], replacement.id);
  assert.equal(target.location, null);
  assert.equal(target.health, target.maxHealth);
  assert.equal(target.stuck, false);
  assert.equal(target.doomDefensePlayer, null);
  assert.ok(game.basicCards[0].hand.includes(UnifiedCards.unitRef(target.id)));
  assert.equal(game.deployedUnitId, null);
  assert.ok(game.recentDeployments.includes(replacement.id));
});

test("Quick Switch cannot target an opponent's Mythos", () => {
  const game = makeGame();
  const target = game.units[6];
  const replacement = game.units[0];
  Object.assign(target, { x: 2, y: 3, location: "2,3" });
  game.board[3][2] = target.id;
  game.basicCards[0].hand = ["quick-switch", UnifiedCards.unitRef(replacement.id)];
  assert.equal(BasicCards.play(game, 1, 0, target.id), false);
  assert.equal(game.mana[0], 20);
});

test("Rune Summon keeps deck search private, deploys to an objective, and shuffles", () => {
  const game = makeGame();
  const unit = game.units.find((item) => item.player === 1);
  const ref = UnifiedCards.unitRef(unit.id);
  game.basicCards[0].hand = ["rune-summon"];
  game.basicCards[0].deck = [ref, "healing-potion", "mana-potion"];
  assert.equal(BasicCards.play(game, 1, 0), true);
  resolve(game);
  assert.ok(UnifiedCards.viewForPlayer(game, 1).units.some((item) => item.id === unit.id));
  assert.ok(!UnifiedCards.viewForPlayer(game, 2).units.some((item) => item.id === unit.id));
  assert.equal(BasicCards.chooseSpell(game, 1, unit.id), true);
  assert.equal(UnifiedCards.viewForPlayer(game, 2).reaction.choice.unitId, undefined);
  assert.ok(!JSON.stringify(UnifiedCards.viewForPlayer(game, 2).cardEvents).includes(unit.id));
  const spot = game.objectives.find((item) => item.home === 1);
  assert.equal(BasicCards.chooseSpell(game, 1, `${spot.x},${spot.y}`, () => 0), true);
  assert.equal(unit.location, `${spot.x},${spot.y}`);
  assert.deepEqual(game.cardEvents.at(-1).targets, [{ x: spot.x, y: spot.y, unitId: unit.id }]);
  assert.deepEqual(game.basicCards[0].deck, ["mana-potion", "healing-potion"]);
  assert.equal(game.deployedUnitId, null);
  assert.ok(game.recentDeployments.includes(unit.id));
  const neighbor = require("../map-layout").neighbors(spot.x, spot.y)
    .find((cell) => require("../map-layout").isPlayable(game.seed, cell.x, cell.y));
  assert.equal(performAction(game, 1, { unitId: unit.id, x: neighbor.x, y: neighbor.y }), false);
  const enemy = game.units.find((item) => item.player === 2);
  Object.assign(enemy, { ...neighbor, location: `${neighbor.x},${neighbor.y}` });
  game.board[neighbor.y][neighbor.x] = enemy.id;
  assert.equal(performAction(game, 1, { unitId: unit.id, x: neighbor.x, y: neighbor.y }, () => 0.99), true);
});

test("Rune Summon cannot be cast without an open deployment objective", () => {
  const game = makeGame();
  for (const [index, spot] of game.objectives.filter((item) => item.home === 1).entries()) {
    const unit = game.units[index];
    Object.assign(unit, { x: spot.x, y: spot.y, location: `${spot.x},${spot.y}` });
    game.board[spot.y][spot.x] = unit.id;
  }
  game.basicCards[0].hand = ["rune-summon"];
  assert.equal(BasicCards.play(game, 1, 0), false);
  assert.equal(game.mana[0], 20);
  assert.deepEqual(game.basicCards[0].hand, ["rune-summon"]);
});

test("an ability waits for responses and fizzles if Polymorph removes it", () => {
  const game = makeGame();
  const attacker = game.units[0];
  const defender = game.units[6];
  Object.assign(attacker, { x: 1, y: 3, location: "1,3", abilities: [
    { name: "Hydro Force", cost: "3 mana", text: "range of 2 target enemy Mythos takes 2 true damage and is now silenced" },
  ] });
  Object.assign(defender, { x: 2, y: 3, location: "2,3", health: 4 });
  game.board[3][1] = attacker.id;
  game.board[3][2] = defender.id;
  game.tokenDecks[0].silenced = 4;
  game.basicCards[1].hand = ["polymorph"];
  assert.equal(submitAction(game, 1, { unitId: attacker.id, manaAbility: "Hydro Force", targetId: defender.id }), true);
  assert.equal(defender.health, 4);
  assert.equal(BasicCards.play(game, 2, 0, attacker.id), true);
  assert.equal(passSpellWindow(game, 1), true);
  assert.equal(passSpellWindow(game, 2), true);
  assert.equal(attacker.name, "Fluffle");
  assert.equal(passSpellWindow(game, 1), true);
  assert.equal(passSpellWindow(game, 2), true);
  assert.equal(defender.health, 4);
  assert.match(game.message, /no longer resolve/);
});

test("an attack fizzles when its original target is switched out in response", () => {
  const game = makeGame();
  const attacker = game.units[0];
  const [defender, replacement] = game.units.filter((unit) => unit.player === 2);
  Object.assign(attacker, { x: 1, y: 3, location: "1,3", dice: ["melee"] });
  Object.assign(defender, { x: 2, y: 3, location: "2,3", health: 4 });
  game.board[3][1] = attacker.id;
  game.board[3][2] = defender.id;
  game.basicCards[1].hand = ["quick-switch", UnifiedCards.unitRef(replacement.id)];
  assert.equal(submitAction(game, 1, { unitId: attacker.id, x: 2, y: 3 }), true);
  assert.equal(BasicCards.play(game, 2, 0, defender.id), true);
  assert.equal(passSpellWindow(game, 1), true);
  assert.equal(passSpellWindow(game, 2), true);
  assert.equal(BasicCards.chooseSpell(game, 2, replacement.id), true);
  assert.equal(passSpellWindow(game, 1), true);
  assert.equal(passSpellWindow(game, 2), true);
  assert.equal(game.board[3][2], replacement.id);
  assert.equal(game.lastDuel, null);
  assert.match(game.message, /no longer resolve/);
});

test("Sort Inventory loses if its second draw fails", () => {
  const game = makeGame();
  game.basicCards[0].hand = ["inventory"];
  game.basicCards[0].deck = ["healing-potion"];
  assert.equal(BasicCards.play(game, 1, 0), true);
  resolve(game);
  assert.equal(game.gameOver, true);
  assert.equal(game.winner, 2);
  assert.equal(game.reaction, null);
  assert.ok(game.basicCards[0].discard.includes("inventory"));
});
