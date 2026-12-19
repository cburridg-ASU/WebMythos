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
  assert.equal(data.validDraft([]), true);
  assert.equal(data.validDraft(team.slice(1)), true);
  assert.equal(data.validTeam([]), false);
  assert.equal(data.validDraft([...team, team[0]]), false);
  const min = { ...team[0], dice: Array(2).fill("melee"), defenseDice: 2, health: 2, move: 1 };
  const max = { ...team[0], dice: Array(8).fill("magic"), defenseDice: 8, health: 5, move: 3 };
  assert.equal(data.validTeam([min, max, ...team.slice(2)]), true);
  for (const change of [
    { mythosId: "not-in-catalog" }, { dice: ["defense", "melee", "melee"] },
    { dice: ["melee"] }, { dice: Array(9).fill("magic") },
    { defenseDice: 1 }, { defenseDice: 9 }, { health: 1 }, { health: 6 }, { move: 0 }, { move: 4 }, { ability: "x".repeat(81) },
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

test("sheet rows become catalog entries with stats, typed dice and ability names", () => {
  const mythos = data.parseCsv([
    "Mythos Name,Image,Description,Tags,Biome,Other?,HP,ATK Dice,DEF Dice,Magic,Ranged,Speed,Play Style,Signiture Ability,Ability 2",
    '001.Dum Roc,,"A solid, friendly rock",Elemental,Mountains,None,3.0,2.0,8.0,0,0,1.0,Tank/Supp,"Dum Down- Ally may roll defense",Rock Solid- Immune to magic',
    '035.Boanoko,,,Beast,Woodlands,None,4.0,5.0,3.0,1,2,3.0,Aggro,Guard- block,',
    "007.Workabee,,,Insectoid,,None,,3.0,2.0,0,0,1.0,Token,,",
    "999.Unknown Thing,,,,,None,3.0,3.0,3.0,0,0,2.0,Aggro,,",
  ].join("\r\n"));
  const abilities = data.parseCsv("Ability Name,Cost,Signature?\nDum Down- Ally may roll defense,Passive ,\nGuard- block,2 Mana,");
  const { catalog, abilities: list } = data.buildCatalog(mythos, abilities);
  assert.deepEqual(catalog.map((item) => item.name), ["Dum Roc", "Boanoko"]);
  assert.equal(catalog[0].description, "A solid, friendly rock");
  assert.deepEqual(catalog[0].baseStats, { health: 3, move: 1, defenseDice: 8, dice: ["melee", "melee"] });
  assert.deepEqual(catalog[0].abilities.map((ability) => [ability.name, ability.cost]), [["Dum Down", "Passive"], ["Rock Solid", ""]]);
  assert.deepEqual(catalog[1].baseStats.dice, ["ranged", "ranged", "magic", "melee", "melee"]);
  assert.equal(list.length, 2);
});

test("a failed sheet download keeps the current catalog", async () => {
  const before = data.catalog.length;
  assert.equal(await data.refresh({ fetcher: async () => { throw new Error("offline"); } }), false);
  assert.equal(data.catalog.length, before);
  assert.equal(data.source, "built-in");
});
