const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const MythosData = require("../mythos-data");

function cardModule(document, ResizeObserver, logger = console, data) {
  const context = { globalThis: { MythosCardLayouts: {} }, document, ResizeObserver, console: logger, MythosData: data };
  vm.runInNewContext(`${fs.readFileSync(path.join(__dirname, "..", "mythos-card.js"), "utf8")}\nglobalThis.card = MythosCard;`, context);
  return context.globalThis.card;
}

test("every available Mythos artwork has an editable background layout", () => {
  const context = { globalThis: {} };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "card-layouts.js"), "utf8"), context);
  const configured = new Set(Object.keys(context.globalThis.MythosCardLayouts).map(MythosData.artworkId));
  const artDir = path.join(__dirname, "..", ".github", "workflows", "Assets", "2D", "Mythos");
  const artwork = fs.readdirSync(artDir).map((file) => file.match(/^(\d+)(.+)_Idle\.png$/)).filter(Boolean);
  assert.ok(artwork.length > 0);
  const missing = artwork.filter((entry) => !configured.has(entry[1])).map((entry) => entry[2]);
  assert.deepEqual(missing, []);
});

test("card frames follow biome names and preserve dual biome order", () => {
  const card = cardModule();
  assert.deepEqual(Array.from(card.frames("Ocean / Mountains")), ["Ocean", "Mountains"]);
  assert.deepEqual(Array.from(card.frames("Mountain Desert Mountain")), ["Mountains", "Desert"]);
  assert.deepEqual(Array.from(card.frames("")), []);
});

test("card preview renders dual biomes, selected abilities and mixed dice", () => {
  class Element {
    constructor() { this.children = []; this.style = {}; this.attributes = {}; }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    setAttribute(name, value) { this.attributes[name] = value; }
  }
  const document = { createElement: () => new Element(), createTextNode: (text) => text };
  const card = cardModule(document);
  const target = new Element();
  card.render(target, {
    id: "1", name: "Example", biome: "Ocean Mountains", image: "example.png",
    baseStats: { health: 3, move: 2, defenseDice: 4, dice: ["melee", "melee", "ranged", "magic"] },
    abilities: [{ name: "First", text: "One" }, { name: "Second", text: "Two" }],
  }, ["Second", "First"]);
  const abilities = target.children[0].children.find((element) => element.className === "mythos-card-abilities");
  assert.deepEqual(abilities.children.map((line) => line.children[0].textContent), ["Second", "First"]);
  const frames = target.children[0].children.filter((element) => element.className?.startsWith("mythos-card-frame"));
  assert.deepEqual(frames.map((frame) => [frame.className, frame.src]), [
    ["mythos-card-frame biome-first", "assets/Card/MythosTCG_Ocean_Biome.png"],
    ["mythos-card-frame biome-second", "assets/Card/MythosTCG_Mountains_Biome.png"],
  ]);
  const dice = target.children[0].children.find((element) => element.className === "mythos-card-dice");
  assert.deepEqual(dice.children.map((die) => [die.className, die.textContent, die.attributes["aria-label"]]), [
    ["mythos-card-die melee", 2, "2 melee attack dice"],
    ["mythos-card-die ranged", 1, "1 ranged attack dice"],
    ["mythos-card-die magic", 1, "1 magic attack dice"],
    ["mythos-card-die defense", 4, "4 defense dice"],
    ["mythos-card-speed", 2, "2 movement"],
  ]);
});

test("battle cards show unit snapshots and current health, with a fallback for older units", () => {
  class Element {
    constructor() { this.children = []; this.style = {}; this.attributes = {}; }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    setAttribute(name, value) { this.attributes[name] = value; }
  }
  const document = { createElement: () => new Element(), createTextNode: (text) => text };
  const data = { catalog: [{ id: "1", biome: "Desert" }], artworkId: () => null };
  const card = cardModule(document, undefined, console, data);
  const target = new Element();
  const unit = {
    mythosId: "1", name: "Example", image: "unit.png", biome: "Ocean Mountains",
    health: 1, maxHealth: 4, move: 2, defenseDice: 3, dice: ["magic"],
    abilities: [{ name: "Chosen", text: "Match ability" }],
  };
  card.renderUnit(target, unit);
  const rendered = target.children[0];
  assert.equal(rendered.children.find((element) => element.className === "mythos-card-title").children[1].textContent, "1 HP");
  assert.deepEqual(rendered.children.filter((element) => element.className?.startsWith("mythos-card-frame")).map((frame) => frame.src),
    ["assets/Card/MythosTCG_Ocean_Biome.png", "assets/Card/MythosTCG_Mountains_Biome.png"]);
  const abilities = rendered.children.find((element) => element.className === "mythos-card-abilities");
  assert.deepEqual(abilities.children[0].children, [abilities.children[0].children[0], " - Match ability"]);
  assert.equal(abilities.children[0].children[0].textContent, "Chosen");
  const dice = rendered.children.find((element) => element.className === "mythos-card-dice");
  assert.deepEqual(dice.children.map((die) => [die.className, die.textContent]),
    [["mythos-card-die magic", 1], ["mythos-card-die defense", 3], ["mythos-card-speed", 2]]);
  delete unit.biome;
  card.renderUnit(target, unit);
  assert.equal(target.children[0].children.find((element) => element.className === "mythos-card-frame").src,
    "assets/Card/MythosTCG_Desert_Biome.png");
});

test("ability text fits as cards resize and remains scrollable when too long", () => {
  let resize;
  class Observer {
    constructor(callback) { resize = callback; }
    observe() {}
    unobserve() {}
  }
  cardModule(undefined, Observer);
  let fontSize = 0;
  const attributes = {};
  const abilities = {
    clientHeight: 100,
    scrollTop: 0,
    factor: 30,
    style: { setProperty(name, value) { fontSize = Number.parseFloat(value); }, removeProperty() {} },
    get scrollHeight() { return Math.ceil(this.factor * fontSize); },
    getBoundingClientRect() { return { top: 0 }; },
    setAttribute(name, value) { attributes[name] = value; },
    removeAttribute(name) { delete attributes[name]; },
  };
  abilities.lastElementChild = { getBoundingClientRect: () => ({ bottom: abilities.factor * fontSize }) };
  const update = () => resize([{ target: { querySelector: () => abilities } }]);
  update();
  assert.ok(fontSize > 3.29 && fontSize <= 3.3);
  assert.ok(abilities.scrollHeight <= abilities.clientHeight);
  abilities.factor = 20;
  update();
  assert.equal(fontSize, 3.6);
  abilities.factor = 100;
  update();
  assert.equal(fontSize, 2.8);
  assert.equal(abilities.tabIndex, 0);
  assert.match(attributes["aria-label"], /scroll/i);
});

test("background settings apply by Mythos name with independent movement and dimensions", () => {
  class Element {
    constructor() { this.children = []; this.style = {}; }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    setAttribute() {}
  }
  const document = { createElement: () => new Element(), createTextNode: (text) => text };
  const errors = [];
  const card = cardModule(document, undefined, { error: (message) => errors.push(message) }, MythosData);
  const mythos = { id: "1", name: "Topaz", biome: "Desert", image: "example.png", abilities: [],
    baseStats: { health: 4, move: 1, defenseDice: 5, dice: [] } };
  const layouts = { Topaz: { background: "orig2.png", x: -10, y: 5, width: 180, height: 110 },
    Tatsu: { background: "orig3.png", x: 20, y: -15, width: 90, height: "auto" } };
  const background = (item) => {
    const target = new Element();
    card.render(target, item, [], layouts);
    return target.children[0].children[0].children[0];
  };
  const topaz = background(mythos);
  assert.equal(topaz.src, "assets/backgrounds/orig2.png");
  assert.deepEqual(topaz.style, { left: "40%", top: "55%", width: "180%", height: "110%" });
  const tatsu = background({ ...mythos, name: "Tatsu" });
  assert.equal(tatsu.src, "assets/backgrounds/orig3.png");
  assert.deepEqual(tatsu.style, { left: "70%", top: "35%", width: "90%", height: "auto" });
  const unlisted = background({ ...mythos, name: "Unlisted" });
  assert.equal(unlisted.src, "assets/backgrounds/orig1.png");
  assert.deepEqual(unlisted.style, { left: "50%", top: "50%", width: "auto", height: "100%" });
  layouts.Turberus = { background: "orig4.png" };
  assert.equal(background({ ...mythos, id: "44", name: "Turborus" }).src, "assets/backgrounds/orig4.png");
  layouts.Turborus = { background: "orig5.png" };
  assert.equal(background({ ...mythos, id: "44", name: "Turborus" }).src, "assets/backgrounds/orig5.png");
  layouts.Topaz.width = -1;
  assert.equal(background(mythos).style.width, "auto");
  assert.match(errors[0], /Invalid card background width for Topaz/);
  topaz.onerror();
  assert.match(errors[1], /Could not load card background/);
  layouts.Topaz = { widht: 120 };
  assert.equal(background(mythos).style.width, "auto");
  assert.match(errors[2], /Unknown card background setting widht for Topaz/);
  layouts.Topaz = null;
  assert.equal(background(mythos).src, "assets/backgrounds/orig1.png");
  assert.match(errors[3], /Invalid card background settings for Topaz/);
});
