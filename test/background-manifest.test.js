const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { listBackgrounds, manifestSource } = require("../background-manifest");

test("discovers numbered PNGs with gaps and ignores unrelated files", (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "mythos-backgrounds-"));
  const files = ["orig1.png", "orig12.png", "orig501.png", "orig2.png", "orig3.jpg", "orig.png"];
  for (const file of files) fs.writeFileSync(path.join(directory, file), "");
  fs.mkdirSync(path.join(directory, "orig7.png"));
  t.after(() => {
    for (const file of files) fs.unlinkSync(path.join(directory, file));
    fs.rmdirSync(path.join(directory, "orig7.png"));
    fs.rmdirSync(directory);
  });
  const expected = ["orig1.png", "orig2.png", "orig12.png", "orig501.png"].map((file) => `assets/backgrounds/${file}`);
  assert.deepEqual(listBackgrounds(directory), expected);
  assert.equal(manifestSource(directory), `globalThis.MythosBackgrounds = ${JSON.stringify(expected, null, 2)};\n`);
});

test("reports a missing landscape set", (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "mythos-backgrounds-"));
  t.after(() => fs.rmdirSync(directory));
  assert.throws(() => listBackgrounds(directory), /No origX\.png backgrounds found/);
});
