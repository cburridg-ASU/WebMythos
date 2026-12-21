const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const data = require("../mythos-data");

function member(id) {
  return { mythosId: id, abilities: [] };
}

test("catalog contains exactly the artwork selected for use", () => {
  const files = fs.readdirSync(path.join(__dirname, "..", "assets", "monsters", "Used")).filter((file) => file.endsWith("_Idle.png")).sort();
  assert.deepEqual(data.catalog.map((item) => path.basename(item.image)).sort(), files);
  assert.equal(new Set(data.catalog.map((item) => item.id)).size, files.length);
});

test("validates complete teams and ability text; stats come from the catalog", () => {
  const team = Array.from({ length: 6 }, () => member(data.catalog[0].id));
  assert.equal(data.validTeam(team), true);
  assert.equal(data.validTeam(team.slice(1)), false);
  assert.equal(data.validDraft([]), true);
  assert.equal(data.validDraft(team.slice(1)), true);
  assert.equal(data.validTeam([]), false);
  assert.equal(data.validDraft([...team, team[0]]), false);
  for (const change of [{ mythosId: "not-in-catalog" }, { abilities: ["x".repeat(81)] }, { abilities: [5] }, { abilities: ["a", "b", "c"] }, { abilities: ["a", "a"] }]) {
    assert.equal(data.validTeam([{ ...team[0], ...change }, ...team.slice(1)]), false);
  }
  const unit = data.makeUnit({ ...team[0], health: 5, move: 3, dice: ["magic"] }, 2, 0);
  assert.equal(unit.name, data.catalog[0].name);
  assert.deepEqual(unit.dice, data.catalog[0].baseStats.dice);
  assert.equal(unit.health, data.catalog[0].baseStats.health);
  assert.equal(unit.move, data.catalog[0].baseStats.move);
});

test("units take two abilities from their Mythos' pool", () => {
  const mythos = { id: "900", name: "Pooled", image: "x.png", baseStats: { health: 3, move: 1, defenseDice: 2, dice: ["melee", "melee"] }, abilities: ["A", "B", "C", "D"].map((name) => ({ name, text: "", cost: "" })) };
  data.catalog.push(mythos);
  try {
    const names = (picks) => data.makeUnit({ mythosId: "900", abilities: picks }, 1, 0).abilities.map((ability) => ability.name);
    assert.deepEqual(names(["C", "B"]), ["C", "B"]);
    assert.deepEqual(names(["D"]), ["D", "A"]);
    assert.deepEqual(names(["Z", "C", "C"]), ["C", "A"]);
    assert.deepEqual(names(undefined), ["A", "B"]);
    assert.equal(data.makeBaseUnit(mythos, 1, 0).abilities.length, 2);
  } finally {
    data.catalog.pop();
  }
});

test("sheet rows become catalog entries with stats, typed dice and ability names", () => {
  const mythos = data.parseCsv([
    "Mythos Name,Image,Description,Tags,Biome,Other?,HP,ATK Dice,DEF Dice,Magic,Ranged,Speed,Play Style,Signiture Ability,Ability 2,Melee",
    '001.Dum Roc,,"A solid, friendly rock",Elemental,Mountains,None,3.0,2.0,8.0,0,0,1.0,Tank/Supp,"Dum Down- Ally may roll defense",Rock Solid- Immune to magic,FALSE',
    '035.Boanoko,,,Beast,Woodlands,None,4.0,5.0,3.0,TRUE,TRUE,3.0,Aggro,Guard- block,,FALSE',
    '036.Percula,,,Beast,,None,3.0,4.0,3.0,FALSE,TRUE,2.0,Aggro,Bite- chomp,,TRUE',
    "007.Workabee,,,Insectoid,,None,,3.0,2.0,0,0,1.0,Token,,",
    "999.Unknown Thing,,,,,None,3.0,3.0,3.0,0,0,2.0,Aggro,,",
  ].join("\r\n"));
  const abilities = data.parseCsv("Ability Name,Cost,Signature?\nDum Down- Ally may roll defense,Passive ,\nGuard- block,2 Mana,");
  const { catalog, abilities: list } = data.buildCatalog(mythos, abilities);
  assert.deepEqual(catalog.map((item) => item.name), ["Dum Roc", "Boanoko", "Percula"]);
  assert.equal(catalog[0].description, "A solid, friendly rock");
  assert.deepEqual(catalog[0].baseStats, { health: 3, move: 1, defenseDice: 8, dice: ["melee", "melee"] });
  assert.deepEqual(catalog[0].abilities.map((ability) => [ability.name, ability.cost]), [["Dum Down", "Passive"], ["Rock Solid", ""]]);
  assert.deepEqual(catalog[1].baseStats.dice, ["ranged", "ranged", "ranged", "magic", "magic"]);
  assert.deepEqual(catalog[2].baseStats.dice, ["ranged", "ranged", "melee", "melee"]);
  assert.equal(list.length, 2);
});

test("a failed sheet download keeps the current catalog", async () => {
  const before = data.catalog.length;
  assert.equal(await data.refresh({ fetcher: async () => { throw new Error("offline"); } }), false);
  assert.equal(data.catalog.length, before);
  assert.equal(data.source, "built-in");
});

test("formatted biome cells preserve both inherited and multi-biome text colors", () => {
  const text = (value) => ({ nodeType: 3, textContent: value });
  const element = (children, classes = [], style = "") => {
    classes.contains = (name) => classes.includes(name);
    return {
      nodeType: 1, childNodes: children, classList: classes,
      getAttribute: (name) => name === "style" ? style : null,
      get textContent() { return children.map((child) => child.textContent).join(""); },
    };
  };
  const row = (...cells) => ({ querySelectorAll: () => cells });
  const header = row(element([text("Mythos Name")]), element([text("Biome")]));
  const mountain = row(element([text("001.Dum Roc")]), element([text("Mountains")], ["s1"]));
  const mixed = row(element([text("003.Tatsu")]), element([
    element([text("Skylands")], [], "color:#fff2cc;"),
    element([text(" ")], [], "color:#123456;"),
    element([text("Mountains")], [], "color:#cc4125;"),
  ], ["s2"]));
  class Parser {
    parseFromString() { return { querySelectorAll: () => [header, mountain, mixed] }; }
  }
  const colors = data.parseBiomeColors(".s1{background-color:#000000;color:#cc4125;}.s2{color:#000000;}", Parser);
  assert.deepEqual(colors.get("dumroc"), ["#cc4125"]);
  assert.deepEqual(colors.get("tatsu"), ["#fff2cc", "#cc4125"]);
  class MissingHeaderParser {
    parseFromString() { return { querySelectorAll: () => [] }; }
  }
  assert.throws(() => data.parseBiomeColors("", MissingHeaderParser), /biome column/);
});
