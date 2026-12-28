const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const data = require("../mythos-data");
data.catalog.push(...require("./fixtures/roster")());

function member(id) {
  return { mythosId: id, abilities: [] };
}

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
  assert.equal(data.validTeam([{ ...team[0], abilities: ["", ""] }, ...team.slice(1)]), true);
  const unit = data.makeUnit({ ...team[0], health: 5, move: 3, dice: ["magic"] }, 2, 0);
  assert.equal(unit.name, data.catalog[0].name);
  assert.deepEqual(unit.dice, data.catalog[0].baseStats.dice);
  assert.equal(unit.health, data.catalog[0].baseStats.health);
  assert.equal(unit.move, data.catalog[0].baseStats.move);
});

test("units use assigned abilities instead of older saved choices", () => {
  const mythos = { id: "900", name: "Assigned", image: "x.png", baseStats: { health: 3, move: 1, defenseDice: 2, dice: ["melee", "melee"] }, abilities: ["A", "B"].map((name) => ({ name, text: "", cost: "" })) };
  data.catalog.push(mythos);
  try {
    const names = (picks) => data.makeUnit({ mythosId: "900", abilities: picks }, 1, 0).abilities.map((ability) => ability.name);
    assert.deepEqual(names(undefined), ["A", "B"]);
    assert.deepEqual(names(["", ""]), ["A", "B"]);
    assert.deepEqual(names(["B"]), ["A", "B"]);
    assert.equal(data.makeBaseUnit(mythos, 1, 0).abilities.length, 2);
    const unit = data.makeUnit(member("900"), 1, 0);
    mythos.abilities[0].text = "Changed";
    assert.equal(unit.abilities[0].text, "");
    mythos.abilities = [];
    assert.deepEqual(names(["A"]), []);
  } finally {
    data.catalog.pop();
  }
});

test("random teams replace the draft and avoid previous picks", () => {
  const saved = data.catalog.splice(0);
  const pool = "abcdefghijkl".split("").map((id) => ({
    id, abilities: ["A", "B", "C"].map((name) => ({ name })),
  }));
  data.catalog.push(...pool);
  try {
    const draft = "abcdef".split("").map((mythosId) => ({ mythosId, abilities: ["C", "A"] }));
    const result = data.randomTeam(draft, () => 0);
    assert.deepEqual(draft[0].abilities, ["C", "A"]);
    assert.deepEqual(result.map((member) => member.mythosId), ["g", "h", "i", "j", "k", "l"]);
    assert.deepEqual(result[0], { mythosId: "g" });
    assert.equal(data.validTeam(result), true);
    data.catalog.splice(3);
    const limited = data.randomTeam([{ mythosId: "a", abilities: ["C"] }], () => 0);
    assert.deepEqual(limited.map((member) => member.mythosId), ["b", "c", "a", "a", "b", "c"]);
    assert.deepEqual(limited[2], { mythosId: "a" });
    assert.throws(() => data.randomTeam(null), /invalid team draft/i);
    data.catalog.length = 0;
    assert.throws(() => data.randomTeam([]), /no live mythos/i);
  } finally {
    data.catalog.splice(0, data.catalog.length, ...saved);
  }
});

test("units retain their biome and tags when the live roster changes", () => {
  const mythos = data.catalog[0];
  const previous = mythos.biome;
  const previousTags = mythos.tags;
  try {
    mythos.biome = "Ocean Mountains";
    mythos.tags = ["Beast", "Warrior"];
    const unit = data.makeUnit(member(mythos.id), 1, 0);
    mythos.biome = "Desert";
    mythos.tags.push("Changed");
    assert.equal(unit.biome, "Ocean Mountains");
    assert.deepEqual(unit.tags, ["Beast", "Warrior"]);
  } finally {
    mythos.biome = previous;
    mythos.tags = previousTags;
  }
});

test("sheet rows become catalog entries with stats, typed dice and ability names", () => {
  const mythos = data.parseCsv([
    "Mythos Name,Image,Description,Tags,Biome,Other?,HP,ATK Dice,DEF Dice,Magic,Ranged,Speed,Play Style,Ability,Ability 2,Ability 3,Melee,Live Status",
    '001.Dum Roc,,"A solid, friendly rock","Elemental  Construct\tGuardian",Mountains,None,3.0,2.0,8.0,0,0,1.0,Tank/Supp,dum down,Rock Solid,Ignored,FALSE,Live',
    '035.Boanoko,,,Beast,Woodlands,None,4.0,5.0,3.0,TRUE,TRUE,3.0,Aggro,Guard,,Ignored,FALSE,Live',
    '036.Percula,,,Beast,,None,3.0,4.0,3.0,FALSE,TRUE,2.0,Aggro,,,,TRUE,Live',
    "007.Workabee,,,Insectoid,,None,,3.0,2.0,0,0,1.0,Token,,,,Live",
    "999.Unknown Thing,,,,,None,3.0,3.0,3.0,0,0,2.0,Aggro,,,,Live",
  ].join("\r\n"));
  const abilities = data.parseCsv("Ability Name,Cost,Signature?\nDum Down- Ally may roll defense,Passive ,\nRock Solid- Immune to magic,Passive,\nGuard- block,2 Mana,");
  const { catalog, abilities: list } = data.buildCatalog(mythos, abilities);
  assert.deepEqual(catalog.map((item) => item.name), ["Dum Roc", "Boanoko", "Percula"]);
  assert.equal(catalog[0].description, "A solid, friendly rock");
  assert.deepEqual(catalog[0].tags, ["Elemental", "Construct", "Guardian"]);
  assert.deepEqual(catalog[0].baseStats, { health: 3, move: 1, defenseDice: 8, dice: ["melee", "melee"] });
  assert.deepEqual(catalog[0].abilities.map((ability) => [ability.name, ability.text, ability.cost]), [["Dum Down", "Ally may roll defense", "Passive"], ["Rock Solid", "Immune to magic", "Passive"]]);
  assert.deepEqual(catalog[1].abilities.map((ability) => ability.name), ["Guard"]);
  assert.deepEqual(catalog[2].abilities, []);
  assert.deepEqual(catalog[1].baseStats.dice, ["ranged", "ranged", "ranged", "magic", "magic"]);
  assert.deepEqual(catalog[2].baseStats.dice, ["ranged", "ranged", "melee", "melee"]);
  assert.equal(list.length, 3);
});

test("ability references use the last duplicate and report missing definitions", () => {
  const rows = data.parseCsv("Mythos Name,HP,ATK Dice,DEF Dice,Speed,Live Status,Ability,Ability 2\nDum Roc,3,3,3,2,Live,Frost Magic,Missing\nTatsu,3,3,3,2,Live,Doom Decay- old description,");
  const pool = data.parseCsv("Ability Name,Cost\nFrost Magic- first,Passive\nFrost Magic- second,2 Mana\nDoom Decay- current description,3 Mana");
  const result = data.buildCatalog(rows, pool);
  assert.deepEqual(result.catalog[0].abilities, [
    { name: "Frost Magic", text: "second", cost: "2 Mana" },
    { name: "Missing", text: "Ability definition not found in the Abilities sheet.", cost: "" },
  ]);
  assert.equal(result.catalog[1].abilities[0].text, "current description");
  assert.match(result.warnings.join("\n"), /Duplicate ability "Frost Magic"/);
  assert.match(result.warnings.join("\n"), /Dum Roc.*Missing.*not found/);
  const legacy = data.parseCsv("Mythos Name,HP,ATK Dice,DEF Dice,Speed,Live Status,Signiture Ability\nDum Roc,3,3,3,2,Live,Doom Decay- old description");
  assert.equal(data.buildCatalog(legacy, pool).catalog[0].abilities[0].text, "current description");
});

test("kind labels in front of a Mythos ability are ignored", () => {
  const rows = data.parseCsv("Mythos Name,HP,ATK Dice,DEF Dice,Speed,Live Status,Ability,Ability 2\nDum Roc,3,3,3,2,Live,(Movement) Dive - old text,(passive ability) Guard");
  const pool = data.parseCsv("Ability Name,Cost\nDive- swim,Movement\nGuard- block,Passive");
  const result = data.buildCatalog(rows, pool);
  assert.deepEqual(result.catalog[0].abilities.map((ability) => ability.name), ["Dive", "Guard"]);
  assert.deepEqual(result.warnings, []);
});

test("startup, refresh and cache expose only the last successfully loaded live roster", async () => {
  const store = new Map();
  const localStorage = { getItem: (key) => store.get(key) || null, setItem: (key, value) => store.set(key, value) };
  const load = () => {
    const context = { module: { exports: {} }, localStorage, console: { warn() {} }, setTimeout, clearTimeout };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "mythos-data.js"), "utf8"), context);
    return context.module.exports;
  };
  const header = "Mythos Name,HP,ATK Dice,DEF Dice,Speed,Live Status";
  let rows = `${header}\nDum Roc,3,3,3,2,Live\nHyemire,3,3,3,2,Hidden\nTatsu,3,3,3,2,Lively`;
  const fetcher = async (url) => ({ ok: true, text: async () => url.includes("sheet=Mythos") ? rows : "Ability Name,Cost\n" });
  const fresh = load();
  assert.equal(fresh.catalog.length, 0);
  assert.equal(fresh.source, "unavailable");
  assert.equal(await fresh.refresh({ fetcher: async () => { throw new Error("offline"); } }), false);
  assert.equal(fresh.catalog.length, 0);
  assert.equal(fresh.source, "unavailable");
  const missingDefinitions = async (url) => {
    if (url.includes("sheet=Abilities")) throw new Error("abilities unavailable");
    return fetcher(url);
  };
  assert.equal(await fresh.refresh({ fetcher: missingDefinitions }), false);
  assert.equal(fresh.source, "unavailable");
  assert.equal(await fresh.refresh({ fetcher }), true);
  assert.deepEqual(Array.from(fresh.catalog, (item) => item.name), ["Dum Roc"]);
  const cached = load();
  assert.equal(cached.source, "unavailable");
  assert.equal(cached.catalog.length, 0);
  assert.equal(await cached.refresh({ fetcher: async () => { throw new Error("offline"); } }), false);
  assert.equal(cached.source, "cache");
  assert.deepEqual(Array.from(cached.catalog, (item) => item.name), ["Dum Roc"]);
  rows = `${header}\nDum Roc,3,3,3,2,Hidden`;
  const checked = load();
  assert.equal(checked.catalog.length, 0);
  assert.equal(await checked.refresh({ fetcher }), true);
  assert.equal(checked.catalog.length, 0);
  const missingAbilities = async (url) => {
    if (url.includes("sheet=Abilities")) throw new Error("abilities unavailable");
    return fetcher(url);
  };
  assert.equal(await cached.refresh({ fetcher: missingAbilities }), true);
  assert.equal(cached.catalog.length, 0);
  assert.equal(load().catalog.length, 0);
  assert.throws(() => cached.buildCatalog([["Mythos Name"], ["Dum Roc"]], []), /Live Status/);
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
  const woodlands = row(element([text("002.Hyemire")]), element([text("Woodlands")], [], "color:#6aa84f;"));
  const oceanMixed = row(element([text("008.Crystoderm")]), element([
    element([text("Mountains")], [], "color:#cc4125;"),
    text(" "),
    element([text("Ocean")], [], "color:#6d9eeb;"),
  ]));
  const sharedColor = row(element([text("010.Shared")]), element([text("Ocean Mountains")], [], "color:#6d9eeb;"));
  const fragmented = row(element([text("011.Fragmented")]), element([element([text("Wood")]), element([text("lands/Ocean")])], [], "color:#6aa84f;"));
  class Parser {
    parseFromString() { return { querySelectorAll: () => [header, mountain, mixed, woodlands, oceanMixed, sharedColor, fragmented] }; }
  }
  const colors = data.parseBiomeColors(".s1{background-color:#000000;color:#cc4125;}.s2{color:#000000;}", Parser);
  assert.deepEqual(colors.get("dumroc"), ["#cc4125"]);
  assert.deepEqual(colors.get("tatsu"), ["#fff2cc", "#cc4125"]);
  assert.deepEqual(colors.get("hyemire"), ["#5a8f43"]);
  assert.deepEqual(colors.get("crystoderm"), ["#cc4125", "#5d86c8"]);
  assert.deepEqual(colors.get("shared"), ["#5d86c8", "#6d9eeb"]);
  assert.deepEqual(colors.get("fragmented"), ["#5a8f43"]);
  class MissingHeaderParser {
    parseFromString() { return { querySelectorAll: () => [] }; }
  }
  assert.throws(() => data.parseBiomeColors("", MissingHeaderParser), /biome column/);
});

test("biome patterns use hard splits with intermediate dividers or lighter stripes", () => {
  assert.equal(data.biomePattern([]), "");
  assert.equal(data.biomePattern(["#204060"]), "linear-gradient(135deg, #204060 0% 29%, #587088 29% 30.5%, #204060 30.5% 48.5%, #587088 48.5% 51.5%, #204060 51.5% 69.5%, #587088 69.5% 71%, #204060 71% 100%)");
  assert.equal(data.biomePattern(["#f00", "#0000ff"]), "linear-gradient(135deg, #f00 0%, #f00 49%, #800080 49%, #800080 51%, #0000ff 51%, #0000ff 100%)");
  assert.equal(data.biomePattern(["#ff0000", "#00ff00", "#0000ff"]), "linear-gradient(135deg, #ff0000 0%, #ff0000 32.333%, #808000 32.333%, #808000 34.333%, #00ff00 34.333%, #00ff00 65.667%, #008080 65.667%, #008080 67.667%, #0000ff 67.667%, #0000ff 100%)");
});

test("Desert, Glacial and Skylands use darker single-biome stripes without changing split dividers", () => {
  assert.match(data.biomePattern(["#f1c232"], "Desert"), /#b59226 29% 30\.5%/);
  assert.match(data.biomePattern(["#00ffff"], "Glacial"), /#00bfbf 29% 30\.5%/);
  assert.match(data.biomePattern(["#fff2cc"], "SKYLANDS"), /#bfb699 29% 30\.5%/);
  assert.match(data.biomePattern(["#00ffff"], "Ocean Glacial"), /#00bfbf 29% 30\.5%/);
  assert.match(data.biomePattern(["#00ffff"], "Woodlands"), /#40ffff 29% 30\.5%/);
  assert.equal(data.biomePattern(["#00ffff", "#f00"], "Glacial Mountains"), data.biomePattern(["#00ffff", "#f00"]));
});
