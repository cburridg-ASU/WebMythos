"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

test("every listed avatar picture exists", () => {
  const folder = path.join(__dirname, "..", ".github", "workflows", "Assets", "2D", "Characters");
  const files = new Set(fs.readdirSync(folder));
  assert.deepEqual(require("../characters").filter((file) => !files.has(file)), []);
});

// Some browser scripts are never loaded by other tests, so a syntax error would otherwise go unnoticed.
test("every page script parses", () => {
  const root = path.join(__dirname, "..");
  const page = fs.readFileSync(path.join(root, "index.html"), "utf8");
  for (const [, file] of page.matchAll(/<script src="([^"]+)"/g)) {
    new vm.Script(fs.readFileSync(path.join(root, file), "utf8"), { filename: file });
  }
});
