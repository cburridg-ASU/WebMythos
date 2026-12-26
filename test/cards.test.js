const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const MythosData = require("../mythos-data");

function cardModule(document, ResizeObserver, logger = console, data) {
  const context = { globalThis: { MythosCardLayouts: {} }, document, ResizeObserver, console: logger, MythosData: data, MythosCombat: require("../combat"), MythosAbilities: require("../abilities") };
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
    id: "1", name: "Example", biome: "Ocean Mountains", image: "example.png", tags: ["Beast", "Fire"],
    baseStats: { health: 3, move: 2, defenseDice: 4, dice: ["melee", "melee", "ranged", "magic"] },
    abilities: [{ name: "First", text: "One" }, { name: "Second", text: "Two" }],
  }, ["Second", "First"]);
  const details = target.children[0].children.find((element) => element.className === "mythos-card-details");
  assert.equal(details.children[0].className, "mythos-card-tags");
  assert.deepEqual(details.children[0].children.map((tag) => tag.textContent), ["Beast", "Fire"]);
  const abilities = details.children[1];
  assert.equal(abilities.className, "mythos-card-abilities");
  assert.deepEqual(abilities.children.map((line) => line.children[0].textContent), ["Second", "First"]);
  const frames = target.children[0].children.filter((element) => element.className?.startsWith("mythos-card-frame"));
  assert.deepEqual(frames.map((frame) => [frame.className, frame.src]), [
    ["mythos-card-frame biome-first", "assets/Card/MythosTCG_Ocean_Biome.png"],
    ["mythos-card-frame biome-second", "assets/Card/MythosTCG_Mountains_Biome.png"],
  ]);
  const layers = target.children[0].children;
  assert.equal(layers[1].className, "mythos-card-item-panel");
  assert.equal(layers[1].src, "assets/Card/MythosTCG_Basic_Item.png");
  assert.equal(layers[2], frames[0]);
  assert.equal(layers[3], frames[1]);
  assert.match(target.children[0].className, /has-item-panel/);
  assert.match(target.children[0].className, /has-tags/);
  const dice = target.children[0].children.find((element) => element.className === "mythos-card-dice");
  assert.deepEqual(dice.children.map((die) => [die.className, die.textContent, die.attributes["aria-label"]]), [
    ["mythos-card-die melee", 2, "2 melee attack dice"],
    ["mythos-card-die ranged", 1, "1 ranged attack dice"],
    ["mythos-card-die magic", 1, "1 magic attack dice"],
    ["mythos-card-die defense", 4, "4 defense dice"],
    ["mythos-card-speed", 2, "2 movement"],
  ]);
});

test("the item panel can be omitted for an individual full-art Mythos", () => {
  class Element {
    constructor() { this.children = []; this.style = {}; }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    setAttribute() {}
  }
  const document = { createElement: () => new Element(), createTextNode: (text) => text };
  const errors = [];
  const card = cardModule(document, undefined, { error: (message) => errors.push(message) });
  const mythos = { name: "Example", biome: "Desert", image: "example.png", abilities: [],
    baseStats: { health: 3, move: 2, defenseDice: 3, dice: [] } };
  const target = new Element();
  card.render(target, mythos, [], { Example: { itemPanel: false } });
  assert.equal(target.children[0].className, "mythos-trading-card");
  assert.equal(target.children[0].children.some((element) => element.className === "mythos-card-item-panel"), false);
  assert.equal(target.children[0].children[1].src, "assets/Card/MythosTCG_Desert_Biome.png");

  card.render(target, mythos, [], { Example: { itemPanel: "no" } });
  assert.match(errors[0], /Invalid card background itemPanel for Example/);
  assert.equal(target.children[0].children[1].className, "mythos-card-item-panel");
});

test("battle cards show unit snapshots and current health, with a fallback for older units", () => {
  class Element {
    constructor() { this.children = []; this.style = {}; this.attributes = {}; }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    setAttribute(name, value) { this.attributes[name] = value; }
  }
  const document = { createElement: () => new Element(), createTextNode: (text) => text };
  const data = { catalog: [{ id: "1", biome: "Desert", tags: ["Catalog"] }], artworkId: () => null };
  const card = cardModule(document, undefined, console, data);
  const target = new Element();
  const unit = {
    mythosId: "1", name: "Example", image: "unit.png", biome: "Ocean Mountains", tags: ["Snapshot", "Beast"],
    health: 1, maxHealth: 4, move: 2, defenseDice: 3, dice: ["magic"],
    abilities: [{ name: "Chosen", text: "Match ability" }],
  };
  card.renderUnit(target, unit);
  const rendered = target.children[0];
  assert.equal(rendered.children.find((element) => element.className === "mythos-card-title").children[1].textContent, "1 HP");
  assert.deepEqual(rendered.children.filter((element) => element.className?.startsWith("mythos-card-frame")).map((frame) => frame.src),
    ["assets/Card/MythosTCG_Ocean_Biome.png", "assets/Card/MythosTCG_Mountains_Biome.png"]);
  const details = rendered.children.find((element) => element.className === "mythos-card-details");
  assert.deepEqual(details.children[0].children.map((tag) => tag.textContent), ["Snapshot", "Beast"]);
  const abilities = details.children[1];
  assert.deepEqual(abilities.children[0].children, [abilities.children[0].children[0], " (not active yet) - Match ability"]);
  assert.equal(abilities.children[0].children[0].textContent, "Chosen");
  const dice = rendered.children.find((element) => element.className === "mythos-card-dice");
  assert.deepEqual(dice.children.map((die) => [die.className, die.textContent]),
    [["mythos-card-die magic", 1], ["mythos-card-die defense", 3], ["mythos-card-speed", 2]]);
  delete unit.biome;
  delete unit.tags;
  card.renderUnit(target, unit);
  assert.equal(target.children[0].children.find((element) => element.className === "mythos-card-frame").src,
    "assets/Card/MythosTCG_Desert_Biome.png");
  assert.equal(target.children[0].children.find((element) => element.className === "mythos-card-details").children[0].children[0].textContent, "Catalog");
  unit.tags = [];
  card.renderUnit(target, unit);
  assert.doesNotMatch(target.children[0].className, /has-tags/);
  assert.equal(target.children[0].children.find((element) => element.className === "mythos-card-details").children[0].className, "mythos-card-abilities");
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

test("Mythos artwork can be scaled and shifted independently with validated defaults", () => {
  class Element {
    constructor() { this.children = []; this.style = {}; }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    setAttribute() {}
  }
  const document = { createElement: () => new Element(), createTextNode: (text) => text };
  const errors = [];
  const card = cardModule(document, undefined, { error: (message) => errors.push(message) });
  const mythos = { name: "Example", biome: "Desert", image: "example.png", abilities: [],
    baseStats: { health: 3, move: 2, defenseDice: 3, dice: [] } };
  const render = (settings) => {
    const target = new Element();
    card.render(target, mythos, [], { Example: settings });
    return target.children[0].children[0].children;
  };
  const [background, creature] = render({ x: 30, y: -20, mythosScale: 1.2, mythosX: -5, mythosY: 3 });
  assert.deepEqual(background.style, { left: "80%", top: "30%", width: "auto", height: "100%" });
  assert.deepEqual(creature.style, { left: "7%", top: "17%", transform: "scale(1.2)" });
  assert.deepEqual(render({})[1].style, { left: "12%", top: "14%", transform: "scale(1)" });
  assert.deepEqual(render({ mythosScale: 0, mythosX: Infinity, mythosY: "3" })[1].style,
    { left: "12%", top: "14%", transform: "scale(1)" });
  assert.equal(errors.length, 3);
  assert.match(errors[0], /mythosScale/);
  assert.match(errors[1], /mythosX/);
  assert.match(errors[2], /mythosY/);
});

test("Mythos artwork can be flipped horizontally without changing its size or position", () => {
  class Element {
    constructor() { this.children = []; this.style = {}; }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    setAttribute() {}
  }
  const document = { createElement: () => new Element(), createTextNode: (text) => text };
  const errors = [];
  const card = cardModule(document, undefined, { error: (message) => errors.push(message) });
  const mythos = { name: "Example", biome: "Desert", image: "example.png", abilities: [],
    baseStats: { health: 3, move: 2, defenseDice: 3, dice: [] } };
  const render = (settings) => {
    const target = new Element();
    card.render(target, mythos, [], { Example: settings });
    return target.children[0].children[0].children;
  };
  const [background, creature] = render({ mythosFlip: true, mythosScale: 1.2, mythosX: -5, mythosY: 3 });
  assert.deepEqual(creature.style, { left: "7%", top: "17%", transform: "scale(1.2) scaleX(-1)" });
  assert.deepEqual(background.style, { left: "50%", top: "50%", width: "auto", height: "100%" });
  assert.equal(render({})[1].style.transform, "scale(1)");
  assert.equal(render({ mythosFlip: false })[1].style.transform, "scale(1)");
  assert.equal(render({ mythosFlip: "true" })[1].style.transform, "scale(1)");
  assert.match(errors[0], /Invalid card background mythosFlip for Example/);
  const [unmovedBackground, rotated] = render({ mythosFlip: true, mythosScale: 1.2, mythosX: -5, mythosY: 3, mythosRotation: 15 });
  assert.deepEqual(rotated.style, { left: "7%", top: "17%", transform: "scale(1.2) rotate(15deg) scaleX(-1)" });
  assert.deepEqual(unmovedBackground.style, background.style);
  assert.equal(render({ mythosRotation: -20 })[1].style.transform, "scale(1) rotate(-20deg)");
  assert.equal(render({ mythosRotation: 0 })[1].style.transform, "scale(1)");
  assert.equal(render({ mythosRotation: Infinity })[1].style.transform, "scale(1)");
  assert.match(errors[1], /Invalid card background mythosRotation for Example/);
});

test("placeholder orig1 backgrounds borrow a similar biome's art, except Hydrake", () => {
  class Element {
    constructor() { this.children = []; this.style = {}; this.attributes = {}; }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    setAttribute(name, value) { this.attributes[name] = value; }
  }
  const document = { createElement: () => new Element(), createTextNode: (text) => text };
  const layouts = {
    New: { background: "orig1.png" }, Hydrake: { background: "orig1.png" },
    Reef: { background: "orig5.png", height: 90 }, Dune: { background: "orig6.png" },
  };
  const data = { catalog: [
    { name: "New", biome: "Desert" }, { name: "Hydrake", biome: "Desert" },
    { name: "Reef", biome: "Ocean" }, { name: "Dune", biome: "Desert" },
  ] };
  const card = cardModule(document, undefined, console, data);
  const background = (name) => {
    const target = new Element();
    card.render(target, { name, biome: "Desert", image: "x.png", baseStats: { health: 1, move: 1, defenseDice: 1, dice: [] }, abilities: [] }, [], layouts);
    return target.children[0].children[0].children[0].src;
  };
  assert.equal(background("New"), "assets/backgrounds/orig6.png");
  assert.equal(background("Hydrake"), "assets/backgrounds/orig1.png");
});
