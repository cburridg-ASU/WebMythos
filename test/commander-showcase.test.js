const test = require("node:test");
const assert = require("node:assert/strict");
const { create } = require("../commander-showcase");

test("menu visits select a random Mythos without immediately repeating", () => {
  const catalog = [{ id: "1", name: "First", image: "first.png" }, { id: "2", name: "Second", image: "second.png" }, { id: "3", name: "Third", image: "third.png" }];
  const elements = { container: { hidden: true }, image: {}, name: {} };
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
  const elements = { container: { hidden: true }, image: {}, name: {} };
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
