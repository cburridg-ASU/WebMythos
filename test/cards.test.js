const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { server } = require("../server");

function cardModule(document, ResizeObserver) {
  const context = { globalThis: { MythosCardLayouts: {} }, document, ResizeObserver };
  vm.runInNewContext(`${fs.readFileSync(path.join(__dirname, "..", "mythos-card.js"), "utf8")}\nglobalThis.card = MythosCard;`, context);
  return context.globalThis.card;
}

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

test("local card editor requires a password and validates exports", async () => {
  const old = process.env.MYTHOS_DEV_PASSWORD;
  process.env.MYTHOS_DEV_PASSWORD = "temporary-test-password";
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const request = (route, body, token, origin = base) => fetch(`${base}${route}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  try {
    assert.equal((await request("/api/card-editor/login", { password: "wrong" })).status, 401);
    assert.equal((await request("/api/card-editor/login", { password: "temporary-test-password" }, null, "http://example.test")).status, 403);
    assert.equal((await request("/api/card-editor/export", {})).status, 401);
    const login = await request("/api/card-editor/login", { password: "temporary-test-password" });
    assert.equal(login.status, 200);
    const { token } = await login.json();
    const layout = { "123": { background: "assets/backgrounds/orig1.png", x: 25, y: 75, zoom: 150 } };
    const exported = await request("/api/card-editor/export", layout, token);
    assert.equal(exported.status, 200);
    const context = { globalThis: {} };
    vm.runInNewContext(await exported.text(), context);
    assert.equal(context.globalThis.MythosCardLayouts["123"].x, 25);
    layout["123"].background = "https://example.test/image.png";
    assert.equal((await request("/api/card-editor/export", layout, token)).status, 400);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    if (old === undefined) delete process.env.MYTHOS_DEV_PASSWORD;
    else process.env.MYTHOS_DEV_PASSWORD = old;
  }
});
