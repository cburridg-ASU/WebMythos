const test = require("node:test");
const assert = require("node:assert/strict");

test("the saved roster is usable at startup without waiting for the sheet", () => {
  const header = ["Mythos Name", "HP", "ATK Dice", "DEF Dice", "Speed", "Live Status"];
  const mythosRows = [header, ["Fiasco", "3", "3", "3", "2", "live"]];
  globalThis.localStorage = {
    getItem: () => JSON.stringify({ mythosRows, abilityRows: [["Ability Name", "Cost"]], colors: [] }),
    setItem() {},
  };
  delete require.cache[require.resolve("../mythos-data")];
  const data = require("../mythos-data");
  assert.equal(data.source, "unavailable");
  assert.equal(data.useCached(), true);
  assert.equal(data.source, "cache");
  assert.equal(data.catalog.length, 1);
  assert.equal(data.useCached(), false);
  delete globalThis.localStorage;
  delete require.cache[require.resolve("../mythos-data")];
});
