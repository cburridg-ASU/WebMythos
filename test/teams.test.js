const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const data = require("../mythos-data");

function member(id) {
  return { mythosId: id, dice: ["melee", "ranged", "magic"], defenseDice: 2, health: 3, move: 2, ability: "Future ability" };
}

test("catalog contains exactly the artwork selected for use", () => {
  const files = fs.readdirSync(path.join(__dirname, "..", "assets", "monsters", "Used")).filter((file) => file.endsWith("_Idle.png")).sort();
  assert.deepEqual(data.catalog.map((item) => path.basename(item.image)).sort(), files);
  assert.equal(new Set(data.catalog.map((item) => item.id)).size, files.length);
});

test("validates complete teams, duplicates, types, limits and ability text", () => {
  const team = Array.from({ length: 6 }, () => member(data.catalog[0].id));
  assert.equal(data.validTeam(team), true);
  assert.equal(data.validTeam(team.slice(1)), false);
  for (const change of [
    { mythosId: "not-in-catalog" }, { dice: ["defense", "melee", "melee"] },
    { dice: ["melee", "melee"] }, { dice: Array(7).fill("magic") },
    { defenseDice: 6 }, { health: 4 }, { move: 1 }, { ability: "x".repeat(81) },
  ]) {
    assert.equal(data.validTeam([{ ...team[0], ...change }, ...team.slice(1)]), false);
  }
  const unit = data.makeUnit(team[0], 2, 0);
  assert.equal(unit.name, data.catalog[0].name);
  assert.deepEqual(unit.dice, team[0].dice);
  assert.equal(unit.health, 3);
  assert.equal(unit.move, 2);
  assert.equal(unit.ability, "Future ability");
});
