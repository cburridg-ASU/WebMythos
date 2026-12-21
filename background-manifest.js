const fs = require("node:fs");
const path = require("node:path");

const BACKGROUND_DIR = path.join(__dirname, "assets", "backgrounds");

function listBackgrounds(directory = BACKGROUND_DIR) {
  const files = fs.readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.isFile() && /^orig\d+\.png$/.test(entry.name))
    .map((entry) => entry.name)
    .sort((first, second) => first.localeCompare(second, "en", { numeric: true }));
  if (!files.length) throw new Error(`No origX.png backgrounds found in ${directory}`);
  return files.map((file) => `assets/backgrounds/${file}`);
}

function manifestSource(directory = BACKGROUND_DIR) {
  return `globalThis.MythosBackgrounds = ${JSON.stringify(listBackgrounds(directory), null, 2)};\n`;
}

if (require.main === module) {
  fs.writeFileSync(path.join(BACKGROUND_DIR, "landscapes.js"), manifestSource());
}

module.exports = { BACKGROUND_DIR, listBackgrounds, manifestSource };
