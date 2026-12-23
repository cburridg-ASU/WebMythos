const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const cards = require("../basic-cards");
const vm = require("node:vm");
test.before(require("./fixtures/basic-catalog"));

test("the fixture resolves known artwork and legacy IDs", () => {
  const files = fs.readdirSync(path.join(__dirname, "..", "assets", "Card", "BasicArts")).sort();
  assert.deepEqual(cards.catalog.map((card) => path.basename(card.image)).sort(), files);
  assert.equal(cards.byId.get("counter-spell").tags.includes("Cultist"), true);
  assert.equal(cards.byId.get("hunters-bow").name, "Hunting Bow");
  assert.equal(cards.byId.get("inventory").name, "Sort Inventory");
});

test("status tokens replace equipment and return to their owner's deck", () => {
  const unit = { alive: true, location: "1,1", equipment: { cardId: "wardens-shield", owner: 2 } };
  const game = { tokenDecks: [{ burned: 1 }, {}], basicCards: [{ discard: [] }, { discard: [] }] };
  assert.equal(cards.applyStatus(game, unit, "burned", 1), true);
  assert.deepEqual(game.basicCards[1].discard, ["wardens-shield"]);
  assert.equal(game.tokenDecks[0].burned, 0);
  assert.equal(cards.applyStatus(game, unit, "burned", 1), true);
  const other = { alive: true, location: "2,2" };
  assert.equal(cards.applyStatus(game, other, "burned", 1), false);
  cards.discardEquipment(game, unit);
  assert.equal(game.tokenDecks[0].burned, 1);
  assert.equal(cards.applyStatus(game, other, "burned", 1), true);
  assert.equal("tokenDecks" in cards.viewForPlayer({ ...game, basicCards: [{ deck: [], hand: [], discard: [] }, { deck: [], hand: [], discard: [] }] }, 2), false);
});

test("Old Fishing Rod can be equipped using its reviewed sheet text", () => {
  const game = {
    currentPlayer: 1, gameOver: false, mana: [1, 0],
    basicCardCatalog: cards.snapshot().map((card) => card.id === "old-fishing-rod"
      ? { ...card, text: "When the equipped Mythos ends it turn in an ocean biome. Search your deck for a Guish Token and deploy it adjacent to this Mythos" } : card),
    basicCards: [{ hand: ["old-fishing-rod"], discard: [] }, { hand: [], discard: [] }],
    units: [{ id: "ally", player: 1, alive: true, location: "1,1" }],
  };
  assert.equal(cards.play(game, 1, 0, "ally"), true);
  assert.equal(game.units[0].equipment.cardId, "old-fishing-rod");
});

test("sheet fields, status and invalid rows control the catalog", () => {
  const rows = require("../mythos-data").parseCsv([
    "Image,Name,Cost,Ability,Tag,Type,Live Status",
    ",Black Smith Tools,3,Search discard,Blacksmith Tool,Item,Live",
    ",Counter Spell,2,Counter a spell,Cultist,Spell,Hidden",
    ",Old Fishing Rod,0,Fish,Tool,Equip,Live",
    ",Healing Potion,-1,Heal,Potion,Item,Live",
    ",Missing Art,2,Do something,,Spell,Live",
    ",Hunting Bow,3,Attack,Weapon,Weapon,Live",
  ].join("\n"));
  const built = cards.buildCatalog(rows);
  assert.deepEqual(built.catalog.map(({ id, name, cost, text, tags, type, target }) => ({ id, name, cost, text, tags, type, target })), [
    { id: "blacksmith-tools", name: "Black Smith Tools", cost: 3, text: "Search discard", tags: ["Blacksmith", "Tool"], type: "Item", target: "discard" },
    { id: "old-fishing-rod", name: "Old Fishing Rod", cost: 0, text: "Fish", tags: ["Tool"], type: "Equip", target: "ally" },
  ]);
  assert.equal(built.skipped.length, 3);
  assert.throws(() => cards.buildCatalog([["Name", "Cost"]]), /missing a required/i);
});

test("refresh retains the last catalog on failure and honors hidden cards", async () => {
  const code = fs.readFileSync(path.join(__dirname, "..", "basic-cards.js"), "utf8");
  const store = new Map();
  const localStorage = { getItem: (key) => store.get(key) || null, setItem: (key, value) => store.set(key, value) };
  const load = () => {
    const context = { MythosData: require("../mythos-data"), MythosMap: require("../map-layout"), MythosCombat: require("../combat"), MythosAbilities: require("../abilities"), MythosObjectives: require("../objectives"), localStorage, console: { warn() {} }, setTimeout, clearTimeout };
    vm.runInNewContext(code, context);
    return context.BasicCards;
  };
  const header = "Image,Name,Cost,Ability,Tag,Type,Live Status";
  const live = `${header}\n,Aurcottas,2,Move,Food,Item,Live`;
  const hidden = `${header}\n,Aurcottas,2,Move,Food,Item,Hidden`;
  const ok = (text) => async () => ({ ok: true, text: async () => text });
  const offline = async () => { throw new Error("offline"); };
  const first = load();
  assert.equal(await first.refresh({ fetcher: ok(live) }), true);
  assert.equal(first.byId.get("aurcottas").cost, 2);
  assert.equal(await first.refresh({ fetcher: offline }), false);
  assert.equal(first.byId.get("aurcottas").cost, 2);
  const cached = load();
  assert.equal(await cached.refresh({ fetcher: offline }), false);
  assert.equal(cached.source, "cache");
  assert.equal(cached.byId.get("aurcottas").cost, 2);
  assert.equal(await first.refresh({ fetcher: ok(hidden) }), true);
  assert.equal(first.catalog.length, 0);
  assert.equal(first.byId.has("aurcottas"), false);
});

test("a match uses its original basic card definition after a catalog change", () => {
  const card = cards.byId.get("healing-potion");
  const game = {
    currentPlayer: 1, gameOver: false, mana: [2, 0], basicCardCatalog: cards.snapshot(),
    basicCards: [{ hand: [card.id], discard: [] }, { hand: [], discard: [] }],
    units: [{ id: "target", player: 1, alive: true, location: "0,0", health: 1, maxHealth: 3 }],
  };
  const previous = card.cost;
  try {
    card.cost = 9;
    assert.equal(cards.play(game, 1, 0, "target"), true);
    assert.equal(game.mana[0], 1);
    assert.equal(game.units[0].health, 3);
    assert.deepEqual(game.basicCards[0].discard, [card.id]);
  } finally {
    card.cost = previous;
  }
});

test("playing a card emits ordered public play and target effect events, but invalid plays emit none", () => {
  const game = {
    currentPlayer: 1, gameOver: false, mana: [2, 0], basicCardCatalog: cards.snapshot(),
    basicCards: [{ hand: ["hunters-bow"], discard: [] }, { hand: [], discard: [] }],
    units: [{ id: "ally", player: 1, alive: true, location: "1,3", x: 1, y: 3 }],
  };
  assert.equal(cards.play(game, 1, 0, "missing"), false);
  assert.equal(game.cardEvents, undefined);
  assert.equal(cards.play(game, 1, 0, "ally"), true);
  assert.deepEqual(game.cardEvents.map(({ id, phase, player, cardId, targets }) => ({ id, phase, player, cardId, targets })), [
    { id: 1, phase: "play", player: 1, cardId: "hunters-bow", targets: [{ x: 1, y: 3, unitId: "ally" }] },
    { id: 2, phase: "effect", player: 1, cardId: "hunters-bow", targets: [{ x: 1, y: 3, unitId: "ally" }] },
  ]);
});

test("deployment presentation preserves the revealed Mythos card after its state changes", () => {
  const game = {};
  const unit = { id: "ally", player: 1, x: 1, y: 3, name: "Example", mythosId: "example",
    health: 3, move: 2, defenseDice: 1, dice: ["melee"], abilities: [{ name: "Ability" }], tags: ["Beast"] };
  cards.recordDeployment(game, unit);
  unit.name = "Changed";
  unit.dice.push("ranged");
  unit.abilities[0].name = "Changed";
  assert.deepEqual(game.cardEvents.map((event) => event.phase), ["play", "effect"]);
  assert.equal(game.cardEvents[0].unit.name, "Example");
  assert.deepEqual(game.cardEvents[0].unit.dice, ["melee"]);
  assert.equal(game.cardEvents[0].unit.abilities[0].name, "Ability");
  assert.deepEqual(game.cardEvents[1].targets, [{ x: 1, y: 3, unitId: "ally" }]);
});

test("biomeless bases cannot be targeted as a biome region", () => {
  const map = require("../map-layout").generate("v7-00000000");
  const goals = require("../map-layout").positions(map.seed).goals;
  for (const base of Object.values(goals)) assert.equal(cards.validRegionTarget({ map }, base.x, base.y), false);
});

test("random decks cap copies and turns draw until the deck is empty", () => {
  const deck = cards.randomDeck(() => 0);
  assert.equal(cards.validDeck(deck), true);
  assert.ok([...new Set(deck)].every((id) => deck.filter((card) => card === id).length <= 4));
  assert.equal(cards.validDeck([...deck, deck[0]]), false);
  assert.equal(cards.validDeck([...deck.slice(1), "unknown"]), false);
  const [zone] = cards.createZones([deck, deck], () => 0);
  assert.equal(zone.hand.length, 3);
  for (let i = 0; i < 7; i++) assert.equal(cards.draw(zone), true);
  assert.equal(cards.draw(zone), false);
  assert.equal(zone.hand.length, 10);
});

test("healing validates targets and unsupported cards cannot be played", () => {
  const deck = cards.randomDeck(() => 0);
  const game = {
    currentPlayer: 1, gameOver: false, mana: [5, 5],
    basicCardCatalog: cards.snapshot().map((card) => card.id === "polymorph" ? { ...card, text: "Changed and not reviewed" } : card),
    basicCards: cards.createZones([deck, deck]),
    units: [{ id: "ally", player: 1, alive: true, location: "0,0", health: 3, maxHealth: 4 }, { id: "enemy", player: 2, alive: true, location: "1,0", health: 1, maxHealth: 4 }],
  };
  game.basicCards[0].hand = ["polymorph", "healing-potion"];
  game.basicCards[1].hand = ["cursed-trinket"];
  assert.equal(cards.validTarget(cards.byId.get("hunters-bow"), 1, game.units[0]), true);
  assert.equal(cards.validTarget(cards.byId.get("hunters-bow"), 1, game.units[1]), false);
  assert.equal(cards.validTarget(cards.byId.get("cursed-trinket"), 1, game.units[1]), true);
  assert.equal(cards.validTarget(cards.byId.get("cursed-trinket"), 1, { ...game.units[1], location: null }), false);
  assert.equal(cards.play(game, 1, 0, "enemy"), false);
  game.mana[0] = 0;
  assert.equal(cards.play(game, 1, 0, "ally"), false);
  assert.equal(game.basicCards[0].hand.length, 2);
  game.mana[0] = 5;
  assert.equal(cards.play(game, 1, 0, "ally"), false);
  assert.equal(game.mana[0], 5);
  assert.equal(cards.play(game, 1, 1, null), false);
  assert.equal(cards.play(game, 1, 1, "enemy"), true);
  assert.equal(game.units[1].health, 3);
  assert.deepEqual(game.basicCards[0].discard, ["healing-potion"]);
  assert.equal(game.mana[0], 4);
  game.basicCards[0].hand.push("healing-potion");
  assert.equal(cards.play(game, 1, 1, "ally"), true);
  assert.equal(game.units[0].health, 4);
  game.basicCards[0].hand.push("healing-potion");
  assert.equal(cards.play(game, 1, 1, "ally"), false);
  assert.equal(cards.play(game, 1, 1, "missing"), false);
  assert.equal(game.basicCards[0].hand[1], "healing-potion");
});

test("Hunting Bow equips an ally and replaces the previous owner's attachment", () => {
  const game = {
    currentPlayer: 1, mana: [5, 0],
    basicCards: [{ hand: ["hunters-bow"], discard: [] }, { hand: [], discard: [] }],
    units: [{ id: "ally", player: 1, alive: true, location: "0,0", equipment: { cardId: "cursed-trinket", owner: 2 } }],
  };
  assert.equal(cards.play(game, 1, 0, "ally"), true);
  assert.deepEqual(game.units[0].equipment, { cardId: "hunters-bow", owner: 1 });
  assert.deepEqual(game.basicCards[1].discard, ["cursed-trinket"]);
  cards.discardEquipment(game, game.units[0]);
  assert.deepEqual(game.basicCards[0].discard, ["hunters-bow"]);
});

test("mana potion spends its cost before gaining mana and changed effects are unavailable", () => {
  const game = {
    currentPlayer: 1, mana: [2, 0], basicCardCatalog: cards.snapshot(),
    basicCards: [{ hand: ["mana-potion"], discard: [] }, { hand: [], discard: [] }], units: [],
  };
  assert.equal(cards.play(game, 1, 0, null), true);
  assert.equal(game.mana[0], 5);
  assert.deepEqual(game.basicCards[0].discard, ["mana-potion"]);
  game.basicCards[0].hand.push("mana-potion");
  game.basicCardCatalog.find((card) => card.id === "mana-potion").text = "Gain 5 mana";
  assert.equal(cards.play(game, 1, 0, null), false);
  assert.equal(game.mana[0], 5);
});

test("basic cards can be played after deployment but not after moving", () => {
  const game = {
    currentPlayer: 1, mana: [2, 0], deployedUnitId: "deployed", pendingAttackUnitId: "deployed",
    basicCards: [{ hand: ["mana-potion"], discard: [] }, { hand: [], discard: [] }], units: [],
  };
  game.pendingAttackUnitId = "moved";
  assert.equal(cards.play(game, 1, 0, null), false);
  assert.equal(game.mana[0], 2);
  game.pendingAttackUnitId = "deployed";
  assert.equal(cards.play(game, 1, 0, null), true);
});

test("Aurcottas grants a larger movement bonus from Desert and stacks per card", () => {
  const game = {
    currentPlayer: 1, mana: [5, 0], movementBoosts: [0, 0],
    basicCards: [{ hand: ["aurcottas", "aurcottas"], discard: [] }, { hand: [], discard: [] }],
    units: [], map: { biomes: [["Desert", "Woodlands"]] },
  };
  const unit = { player: 1, move: 2, x: 0, y: 0, location: "0,0" };
  assert.equal(cards.play(game, 1, 0, null), true);
  assert.equal(cards.movementAllowance(game, unit), 4);
  assert.equal(cards.play(game, 1, 0, null), true);
  assert.equal(cards.movementAllowance(game, unit), 6);
  unit.x = 1;
  assert.equal(cards.movementAllowance(game, unit), 4);
});

test("Shernade damages one connected region, defeats units, and consumes shields", () => {
  const map = require("../map-layout").generate("v2-1234abcd");
  map.biomes.forEach((row) => row.fill("Desert"));
  for (const x of [1, 2, 5]) map.biomes[3][x] = "Woodlands";
  const units = [
    { id: "one", mythosId: "a", player: 1, alive: true, location: "1,3", x: 1, y: 3, health: 2, equipment: { cardId: "hunters-bow", owner: 1 } },
    { id: "two", mythosId: "b", player: 2, alive: true, location: "2,3", x: 2, y: 3, health: 2, equipment: { cardId: "wardens-shield", owner: 2 } },
    { id: "three", mythosId: "c", player: 2, alive: true, location: "5,3", x: 5, y: 3, health: 2 },
  ];
  const board = Array.from({ length: 7 }, () => Array(7).fill(null));
  for (const unit of units) board[unit.y][unit.x] = unit.id;
  const game = { map, board, units, currentPlayer: 1, mana: [5, 0],
    basicCards: [{ hand: ["shernade"], discard: [] }, { hand: [], discard: [] }] };
  assert.equal(cards.play(game, 1, 0, "hex:0,0"), false);
  assert.equal(cards.play(game, 1, 0, "hex:1,3"), true);
  assert.equal(units[0].alive, false);
  assert.equal(board[3][1], null);
  assert.deepEqual(game.basicCards[0].discard, ["hunters-bow", "mythos:a", "shernade"]);
  assert.equal(units[1].health, 2);
  assert.deepEqual(game.basicCards[1].discard, ["wardens-shield"]);
  assert.equal(units[2].health, 2);
});

test("Black Smith Tools returns the selected basic or defeated Mythos without exposing or reviving other copies", () => {
  for (const mythos of [false, true]) {
    const unit = { id: "unit-a", mythosId: "a", player: 1, alive: false, location: null, health: 0, maxHealth: 4, damageTaken: 4 };
    const ref = mythos ? "mythos:a" : "mana-potion";
    const game = { currentPlayer: 1, mana: [5, 0], units: [unit],
      basicCards: [{ deck: [], hand: ["blacksmith-tools"], discard: [ref] }, { deck: [], hand: [], discard: [] }] };
    assert.equal(cards.play(game, 1, 0, "discard:0:wrong"), false);
    assert.equal(game.mana[0], 5);
    assert.equal(cards.play(game, 1, 0, `discard:0:${ref}`), true);
    assert.deepEqual(game.basicCards[0].hand, [mythos ? "unit:unit-a" : ref]);
    assert.deepEqual(game.basicCards[0].discard, ["blacksmith-tools"]);
    assert.equal(unit.alive, mythos);
    assert.equal(unit.health, mythos ? 4 : 0);
    assert.equal(unit.damageTaken, mythos ? 0 : 4);
    if (mythos) {
      const view = require("../unified-cards").viewForPlayer(game, 2);
      assert.equal(view.units.includes(unit), false);
    }
  }
});

test("Herbal Restoration draws per friendly Mythos in Woodlands and reports an empty deck", () => {
  const ability = { name: "Herbal Restoration", text: "When this mythos turn starts in a woodlands biome, draw a card.", cost: "Passive" };
  const unit = { name: "Herbal", player: 1, alive: true, location: "0,0", x: 0, y: 0, abilities: [ability] };
  const game = { units: [unit], map: { biomes: [["Woodlands"]] }, basicCards: [{ deck: ["mana-potion"], hand: [] }] };
  assert.deepEqual(cards.drawTurnAbilities(game, 1), { drawn: ["Herbal"], failed: false });
  assert.deepEqual(cards.drawTurnAbilities(game, 1), { drawn: [], failed: true });
  game.map.biomes[0][0] = "Desert";
  assert.deepEqual(cards.drawTurnAbilities(game, 1), { drawn: [], failed: false });
});

test("Cursed Trinket replaces enemy equipment and sends it to the original owner", () => {
  const game = { currentPlayer: 1, mana: [5, 0],
    basicCards: [{ hand: ["cursed-trinket"], discard: [] }, { hand: [], discard: [] }],
    units: [{ id: "enemy", player: 2, alive: true, location: "1,3", equipment: { cardId: "wardens-shield", owner: 2 } }] };
  assert.equal(cards.play(game, 1, 0, "enemy"), true);
  assert.deepEqual(game.units[0].equipment, { cardId: "cursed-trinket", owner: 1 });
  assert.deepEqual(game.basicCards[1].discard, ["wardens-shield"]);
});
test("players only receive their own hand, never deck order or the opposing hand", () => {
  const deck = cards.randomDeck(() => 0);
  const basicCards = cards.createZones([deck, deck]);
  const game = { basicCards };
  const view = cards.viewForPlayer(game, 1);
  assert.deepEqual(view.basicCards[0].hand, basicCards[0].hand);
  assert.equal(view.basicCards[1].hand, null);
  assert.equal(view.basicCards[0].deck, undefined);
  assert.equal(view.basicCards[1].deck, undefined);
  assert.equal(view.basicCards[1].handCount, 3);
});
