const test = require("node:test");
const assert = require("node:assert/strict");
const { create } = require("../commander-showcase");

test("the showcase stays hidden until a roster exists and hides when it becomes empty", () => {
  const catalog = [];
  const elements = { container: { hidden: true }, image: {}, name: {}, view: { setAttribute() {} } };
  const showcase = create(catalog, elements, () => 0);
  showcase.next();
  assert.equal(elements.container.hidden, true);
  catalog.push({ id: "1", name: "Live", image: "live.png" });
  showcase.sync();
  assert.equal(elements.container.hidden, false);
  catalog.length = 0;
  showcase.sync();
  assert.equal(elements.container.hidden, true);
  assert.equal(showcase.currentId, null);
});

test("menu visits select a random Mythos without immediately repeating", () => {
  const catalog = [{ id: "1", name: "First", image: "first.png" }, { id: "2", name: "Second", image: "second.png" }, { id: "3", name: "Third", image: "third.png" }];
  const elements = { container: { hidden: true }, image: {}, name: {}, view: { setAttribute() {} } };
  const showcase = create(catalog, elements, () => 0.9);
  showcase.next();
  assert.equal(elements.name.textContent, "Third");
  assert.equal(elements.image.src, "third.png");
  assert.equal(elements.container.hidden, false);
  showcase.next();
  assert.equal(elements.name.textContent, "Second");
});

test("catalog updates keep the featured Mythos when possible and replace removed entries", () => {
  const catalog = [{ id: "1", name: "First", image: "first.png" }, { id: "2", name: "Second", image: "second.png" }];
  const elements = { container: { hidden: true }, image: {}, name: {}, view: { setAttribute() {} } };
  const showcase = create(catalog, elements, () => 0);
  showcase.next();
  catalog[0] = { id: "1", name: "Updated", image: "updated.png" };
  showcase.sync();
  assert.equal(elements.name.textContent, "Updated");
  assert.equal(elements.image.src, "updated.png");
  catalog.shift();
  showcase.sync();
  assert.equal(elements.name.textContent, "Second");
  showcase.next();
  assert.equal(elements.name.textContent, "Second");
});

test("arrows follow catalog order, wrap, and identify the Mythos to inspect", () => {
  const catalog = [{ id: "1", name: "First", image: "first.png" }, { id: "2", name: "Second", image: "second.png" }, { id: "3", name: "Third", image: "third.png" }];
  const view = { setAttribute(name, value) { this[name] = value; } };
  const elements = { container: { hidden: true }, image: {}, name: {}, view };
  const showcase = create(catalog, elements, () => 0);
  showcase.next();
  showcase.step(-1);
  assert.equal(showcase.currentId, "3");
  assert.equal(view["aria-label"], "View Third in team builder");
  showcase.step(1);
  assert.equal(showcase.currentId, "1");
  showcase.step(1);
  assert.equal(showcase.currentId, "2");
});

test("the featured background updates as players browse", () => {
  const catalog = [{ id: "1", name: "First" }, { id: "2", name: "Second" }];
  const painted = [];
  const elements = { container: {}, image: {}, name: {}, view: { setAttribute() {} }, paintBiome: (mythos) => painted.push(mythos.id) };
  const showcase = create(catalog, elements, () => 0);
  showcase.next();
  showcase.step(1);
  assert.deepEqual(painted, ["1", "2"]);
});
