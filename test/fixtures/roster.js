const fs = require("node:fs");
const path = require("node:path");

module.exports = () => fs.readdirSync(path.join(__dirname, "..", "..", "assets", "monsters", "Used"))
  .filter((file) => /^\d+.+_Idle\.png$/.test(file))
  .map((file) => {
    const [, id, name] = file.match(/^(\d+)(.+)_Idle\.png$/);
    return {
      id, name, image: `assets/monsters/Used/${file}`, fromSheet: true, abilities: [],
      baseStats: { health: 3, move: 2, defenseDice: 3, dice: ["melee", "melee", "melee"] },
    };
  });
