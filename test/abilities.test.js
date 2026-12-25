const test = require("node:test");
const assert = require("node:assert/strict");
const Abilities = require("../abilities");
const MapLayout = require("../map-layout");

const sand = { name: "Sand Crawler", cost: "Movement", text: "Move to any un occupied desert biome space" };
const dive = { name: "Dive", cost: "Movement", text: "Must be in an ocean biome, you may move to any other ocean biome" };
const horn = { name: "Horn Charge", cost: "Movement", text: "this Mythos moves up to 3 spaces in a straight line" };
const feral = { name: "Feral Lunge", cost: "1 mana", text: "range of 2 target an enemy mythos, then move adjacent to target Mythos" };
const whirling = { name: "Whirling Edge", cost: "Action", text: "Deal d6 attack damage to all adjacent mythos" };
const whirlingMana = { name: "Whirling Edge", cost: "3 mana", text: "deal 1 true damage to all adjacent Mythos and objectives" };

test("abilities are recognized by name and sheet type, not effect text", () => {
  assert.equal(Abilities.isAction(whirling), true);
  assert.equal(Abilities.isAction({ ...whirling, cost: "Passive" }), false);
  assert.equal(Abilities.isMana(whirlingMana), true);
  assert.equal(Abilities.isMana({ ...whirlingMana, cost: "2 mana" }), false);
  assert.equal(Abilities.isMana({ name: "Gaurdians Blessing", cost: "2 mana", text: "anything" }), true);
  const abilities = [
    { name: "Fire Ball", cost: "3 mana" }, { name: "Frost Slash", cost: "2 mana" }, { name: "Hydro Force", cost: "3 mana" },
    { name: "Doom Decay", cost: "1 mana" }, { name: "Dragon Strike", cost: "3 mana" }, { name: "Improvised Weapon", cost: "1 mana" }, { name: "Berry Gift", cost: "1 mana" },
  ];
  for (const ability of abilities) {
    assert.ok(Abilities.targetedManaInfo({ ...ability, text: "edited on the sheet" }), ability.name);
    assert.equal(Abilities.targetedManaInfo({ ...ability, cost: "Passive" }), null);
  }
});

function field() {
  const map = MapLayout.generate("v2-1234abcd");
  map.biomes.forEach((row) => row.fill("Woodlands"));
  const unit = { alive: true, location: "1,3", x: 1, y: 3, biome: "Woodlands" };
  return { map, unit, units: [unit] };
}

test("movement abilities require their sheet type, and Feral Lunge costs 1 mana", () => {
  for (const ability of [sand, dive, horn, feral]) {
    assert.equal(Abilities.isMovement(ability), true);
    assert.equal(Abilities.isMovement({ ...ability, cost: "Passive" }), false);
  }
  const game = field();
  game.unit.player = 1;
  game.units.push({ player: 2, alive: true, location: "3,3", x: 3, y: 3 });
  game.mana = [0, 0];
  assert.equal(Abilities.validMovement(game, game.unit, feral, 3, 4), false);
  game.mana = [1, 0];
  assert.equal(Abilities.validMovement(game, game.unit, feral, 3, 4), true);
  assert.equal(Abilities.isMovement(undefined), false);
});

test("Feral Lunge moves next to an enemy within range two, not an ally or distant enemy", () => {
  const game = field();
  game.unit.player = 1;
  const enemy = { player: 2, alive: true, location: "3,3", x: 3, y: 3 };
  game.units.push(enemy);
  assert.equal(Abilities.validMovement(game, game.unit, feral, 3, 4), true);
  assert.equal(Abilities.validMovement(game, game.unit, feral, 3, 3), false);
  assert.equal(Abilities.validMovement(game, game.unit, feral, 5, 3), false);
  enemy.player = 1;
  assert.equal(Abilities.validMovement(game, game.unit, feral, 3, 4), false);
  Object.assign(enemy, { player: 2, x: 4, location: "4,3" });
  assert.equal(Abilities.validMovement(game, game.unit, feral, 3, 4), false);
});

test("Sand Crawler and Dive require their biome conditions and unoccupied destinations", () => {
  const game = field();
  game.map.biomes[1][5] = "Desert";
  game.map.biomes[5][4] = "Ocean";
  assert.equal(Abilities.validMovement(game, game.unit, sand, 5, 1), true);
  assert.equal(Abilities.validMovement(game, game.unit, sand, 4, 5), false);
  assert.equal(Abilities.validMovement(game, game.unit, dive, 4, 5), false);
  game.map.biomes[3][1] = "Ocean";
  assert.equal(Abilities.validMovement(game, game.unit, dive, 4, 5), true);
  assert.equal(Abilities.validMovement(game, game.unit, dive, 1, 3), false);
  game.units.push({ alive: true, location: "4,5", x: 4, y: 5 });
  assert.equal(Abilities.validMovement(game, game.unit, dive, 4, 5), false);
  assert.equal(Abilities.validMovement(game, game.unit, sand, 0, 0), false);
});

test("Horn Charge follows straight hexes, avoids blockers and respects Ocean movement", () => {
  const game = field();
  assert.equal(Abilities.validMovement(game, game.unit, horn, 4, 3), true);
  assert.equal(Abilities.validMovement(game, game.unit, horn, 5, 3), false);
  assert.equal(Abilities.validMovement(game, game.unit, horn, 2, 5), true);
  assert.equal(Abilities.validMovement(game, game.unit, horn, 4, 5), false);
  game.units.push({ alive: true, location: "3,3", x: 3, y: 3 });
  assert.equal(Abilities.validMovement(game, game.unit, horn, 4, 3), false);
  game.units.pop();
  game.map.biomes[3][2] = "Ocean";
  assert.equal(Abilities.validMovement(game, game.unit, horn, 2, 3), true);
  assert.equal(Abilities.validMovement(game, game.unit, horn, 3, 3), false);
  game.unit.biome = "Ocean";
  assert.equal(Abilities.validMovement(game, game.unit, horn, 3, 3), true);
});

test("movement chooses the least dangerous of equally short paths", () => {
  const game = field();
  game.unit.player = 1;
  game.unit.equipment = { cardId: "cursed-trinket", owner: 2 };
  game.map.biomes[3][2] = "Darklands";
  const option = Abilities.movementOptions(game, game.unit, 2).get("3,4");
  assert.equal(option.steps, 2);
  assert.deepEqual(option.path, [{ x: 2, y: 4 }, { x: 3, y: 4 }]);
  game.map.biomes[4][2] = "Darklands";
  assert.equal(Abilities.movementOptions(game, game.unit, 2).get("3,4").danger, 1);
});
