const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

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
    CHARACTER_FILES: ["first.png", "second.png"],
    artUrl: (category, file) => `${category}/${file}`,
    showToast() {},
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "online.js"), "utf8"), context);
  return { get: (selector) => document.querySelector(selector), storage };
}

test("the menu badge reflects a saved profile and stays hidden without one", () => {
  const empty = fixture();
  assert.equal(empty.get("#menu-profile-badge").hidden, true);

  const saved = fixture({ name: "Player One", avatar: 1 });
  assert.equal(saved.get("#menu-profile-badge").hidden, false);
  assert.equal(saved.get("#menu-profile-name").textContent, "Player One");
  assert.equal(saved.get("#menu-profile-image").src, "characters/second.png");
  assert.equal(saved.get("#menu-profile-badge")["aria-label"], "Edit profile: Player One");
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
