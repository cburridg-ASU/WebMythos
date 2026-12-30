const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const MythosData = require("../mythos-data");
const UnifiedCards = require("../unified-cards");
MythosData.catalog.push(...require("./fixtures/roster")());
test.before(require("./fixtures/basic-catalog"));

function fixture(savedProfile) {
  const elements = new Map();
  function element() {
    return {
      children: [], listeners: {}, hidden: false, open: false, value: "", textContent: "",
      addEventListener(type, handler) { this.listeners[type] = handler; },
      setAttribute(name, value) { this[name] = value; },
      append(child) { this.children.push(child); },
      replaceChildren() { this.children = []; },
      showModal() { this.open = true; },
      close() { this.open = false; },
      focus() {},
      setCustomValidity(message) { this.validationMessage = message; },
      reportValidity() {},
      trigger(type) { this.listeners[type]({ preventDefault() {} }); },
    };
  }
  const document = {
    querySelector(selector) {
      if (!elements.has(selector)) elements.set(selector, element());
      return elements.get(selector);
    },
    createElement: element,
    addEventListener() {},
  };
  document.querySelector("#menu-profile-badge").hidden = true;
  const values = new Map();
  if (savedProfile) values.set("mythos.profile.v1", JSON.stringify(savedProfile));
  const storage = {
    fail: false,
    getItem(key) { return values.get(key) || null; },
    setItem(key, value) { if (this.fail) throw new Error("storage unavailable"); values.set(key, value); },
    removeItem(key) { values.delete(key); },
  };
  const window = { addEventListener() {} };
  const context = {
    document, window, localStorage: storage, location: { protocol: "file:" },
    BasicCards: require("../basic-cards"),
    MythosData, UnifiedCards,
    CHARACTER_FILES: ["first.png", "second.png"],
    artUrl: (category, file) => `${category}/${file}`,
    showToast() {},
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "online.js"), "utf8"), context);
  return { get: (selector) => document.querySelector(selector), storage, session: window.onlineSession };
}

test("legacy teams and basic decks migrate once and remain available alongside the saved mixed deck", () => {
  const team = MythosData.catalog.slice(0, 6).map((item) => ({ mythosId: item.id }));
  const basics = require("../basic-cards").catalog.slice(0, 10).map((card) => card.id);
  const { storage, session } = fixture({ name: "Player", avatar: 0, teams: { 1: team }, basicDecks: { 1: basics } });
  const deck = session.getDeck(1);
  assert.equal(UnifiedCards.validDeck(deck), true);
  const saved = JSON.parse(storage.getItem("mythos.profile.v1"));
  assert.deepEqual(saved.teams["1"], team);
  assert.deepEqual(saved.basicDecks["1"], basics);
  assert.deepEqual(saved.decks["1"], Array.from(deck));
  assert.deepEqual(Array.from(session.getDeck(1)), Array.from(deck));
});

test("a failed deck save leaves the existing profile unchanged", () => {
  const initial = { name: "Player", avatar: 0 };
  const { storage, session } = fixture(initial);
  storage.fail = true;
  assert.equal(session.saveDeck(1, UnifiedCards.fill([])), false);
  assert.deepEqual(JSON.parse(storage.getItem("mythos.profile.v1")), initial);
});

test("the menu badge reflects a saved profile and stays hidden without one", () => {
  const empty = fixture();
  assert.equal(empty.get("#menu-profile-badge").hidden, true);

  const saved = fixture({ name: "Player One", avatar: 1 });
  assert.equal(saved.get("#menu-profile-badge").hidden, false);
  assert.equal(saved.get("#menu-profile-name").textContent, "Player One");
  assert.equal(saved.get("#menu-profile-image").src, "characters/second.png");
  assert.equal(saved.get("#menu-profile-badge")["aria-label"], "Edit profile: Player One");
});

test("basic decks persist separately for each local player without overwriting teams", () => {
  const team = [{ mythosId: "1", abilities: [] }];
  const { storage, session } = fixture({ name: "Player", avatar: 0, teams: { 1: team } });
  const first = Array(10).fill("healing-potion");
  const second = Array(10).fill("hunters-bow");
  assert.equal(session.saveBasicDeck(1, first), true);
  assert.equal(session.saveBasicDeck(2, second), true);
  first[0] = "unknown";
  assert.equal(session.saveBasicDeck(1, ["unknown"]), false);
  const saved = JSON.parse(storage.getItem("mythos.profile.v1"));
  assert.deepEqual(saved.teams["1"], team);
  assert.deepEqual(saved.basicDecks["1"], Array(10).fill("healing-potion"));
  assert.deepEqual(saved.basicDecks["2"], second);
  const reloaded = fixture(saved);
  assert.deepEqual(Array.from(reloaded.session.getBasicDeck(1)), Array(10).fill("healing-potion"));
  assert.deepEqual(Array.from(reloaded.session.getBasicDeck(2)), second);
  storage.fail = true;
  assert.equal(session.saveBasicDeck(1, second), false);
  assert.deepEqual(Array.from(session.getBasicDeck(1)), Array(10).fill("healing-potion"));
});

test("the menu badge changes only after the profile saves successfully", () => {
  const { get, storage } = fixture({ name: "Original", avatar: 0 });
  get("#open-profile").trigger("click");
  get("#profile-name").value = "Updated";
  get("#avatar-options").children[1].trigger("click");
  assert.equal(get("#menu-profile-name").textContent, "Original");

  storage.fail = true;
  get("#profile-form").trigger("submit");
  assert.equal(get("#menu-profile-name").textContent, "Original");
  assert.equal(get("#profile-panel").open, true);

  storage.fail = false;
  get("#profile-form").trigger("submit");
  assert.equal(get("#menu-profile-name").textContent, "Updated");
  assert.equal(get("#menu-profile-image").src, "characters/second.png");
  assert.equal(get("#profile-panel").open, false);
});

test("new profile names are limited to 20 characters without discarding older profiles", () => {
  const legacyName = "x".repeat(24);
  const savedTeam = [{ mythosId: "1", abilities: [] }];
  const { get, storage } = fixture({ name: legacyName, avatar: 0, teams: { 1: savedTeam } });
  assert.equal(get("#menu-profile-name").textContent, legacyName);
  get("#menu-profile-badge").trigger("click");
  get("#profile-name").value = "x".repeat(21);
  get("#profile-form").trigger("submit");
  assert.match(get("#profile-name").validationMessage, /20 characters/);
  assert.equal(get("#menu-profile-name").textContent, legacyName);
  assert.equal(get("#profile-panel").open, true);

  const newName = "x".repeat(20);
  get("#profile-name").value = newName;
  get("#profile-form").trigger("submit");
  const saved = JSON.parse(storage.getItem("mythos.profile.v1"));
  assert.equal(saved.name, newName);
  assert.deepEqual(saved.teams["1"], savedTeam);
});

test("new profiles get the starter deck when the catalog has its cards, and four slots switch the active deck", () => {
  const base = MythosData.catalog.slice(0, 5);
  const names = ["Dum Roc", "Leawi", "Stagger", "Hyemire", "Tatsu"];
  const added = base.map((item, index) => ({ ...item, id: `starter-${index}`, name: names[index] }));
  const basic = require("../basic-cards");
  const missing = ["inventory", "healing-potion", "rune-summon", "quick-switch", "mana-potion", "hunters-bow"].filter((id) => !basic.byId.has(id));
  MythosData.catalog.push(...added);
  try {
    const { session, storage } = fixture({ name: "Player", avatar: 0 });
    if (!missing.length) assert.equal(session.getDeck(1).length, 30);
    else assert.equal(UnifiedCards.starterDeck(), null);
    const first = UnifiedCards.fill([]);
    const second = UnifiedCards.fill([]);
    assert.equal(session.saveDeck(1, first, 0), true);
    assert.equal(session.saveDeck(1, second, 2), true);
    assert.equal(session.activeSlot(1), 2);
    assert.deepEqual(Array.from(session.getDeck(1)), second);
    assert.equal(session.getSlot(1), null);
    assert.equal(session.activateSlot(1, 0), true);
    assert.deepEqual(Array.from(session.getDeck(1)), first);
    assert.equal(session.activateSlot(1, 1), false);
    assert.equal(JSON.parse(storage.getItem("mythos.profile.v1")).slots.length, 4);
  } finally {
    MythosData.catalog.splice(MythosData.catalog.length - added.length, added.length);
  }
});
