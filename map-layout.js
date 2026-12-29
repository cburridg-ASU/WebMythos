const MythosMap = (() => {
  const SIZE = 7;
  const SEED_PATTERN = /^(?:v[234567]-)?[0-9a-f]{8}$/;
  const BIOME_TYPES = ["Woodlands", "Desert", "Mountain", "Glacial", "Darklands"];
  const LAND_PREFIXES = ["Ash", "Briar", "Dusk", "Elder", "Frost", "Glimmer", "Hollow", "Iron", "Mist", "Moon", "Raven", "Shadow", "Silver", "Storm", "Thorn", "Wilder"];
  const LAND_SUFFIXES = ["bloom", "crest", "fall", "fen", "forge", "glen", "haven", "heart", "marsh", "mere", "reach", "ridge", "root", "spire", "vale", "watch"];
  const LAND_TYPES = ["Expanse", "Frontier", "Highlands", "Hollows", "Marches", "Reaches", "Wilds", "Vale"];
  const LAND_PREFIXES_V2 = [...LAND_PREFIXES,
    "Amber", "Ancient", "Azure", "Black", "Bramble", "Bright", "Cinder", "Cloud",
    "Dawn", "Deep", "Dragon", "Dream", "Dread", "Ember", "Ever", "Fable",
    "Fern", "Fire", "Flint", "Gloom", "Gold", "Granite", "Green", "Grim",
    "Hazel", "Hearth", "Ice", "Ivory", "Jade", "Light", "Moss", "Night",
    "Oak", "Pale", "Rune", "Scarlet", "Snow", "Star", "Stone", "Sun",
    "Swift", "Twilight", "Umber", "Verdant", "Whisper", "Wild", "Winter", "Wyrm",
  ];
  const LAND_SUFFIXES_V2 = [...LAND_SUFFIXES,
    "bark", "bay", "beck", "bough", "brook", "burn", "cairn", "chasm",
    "claw", "coast", "crown", "dale", "dawn", "deep", "dell", "drift",
    "dusk", "edge", "field", "flame", "gate", "grove", "guard", "hearth",
    "hill", "isle", "keep", "lake", "land", "light", "moor", "peak",
    "rest", "rift", "run", "scar", "shade", "shore", "song", "spring",
    "stand", "step", "stone", "stream", "thorn", "tide", "water", "wood",
  ];
  const LAND_TYPES_V2 = [...LAND_TYPES,
    "Barrens", "Basin", "Bluffs", "Coast", "Crags", "Depths", "Dominion", "Fells",
    "Foothills", "Forest", "Glades", "Grove", "Isles", "Kingdom", "Lands", "Moor",
    "Peaks", "Plains", "Plateau", "Realm", "Ruins", "Shores", "Steppes", "Tundra",
  ];
  const EDGE_CUTS = [
    [0, 0, 0, 0], [1, 0, 0, 1], [2, 0, 0, 2], [0, 1, 1, 0],
    [2, 1, 1, 2], [1, 1, 1, 1], [2, 0, 1, 1], [1, 1, 1, 0],
  ];

  function cornerIndex(seed) {
    if (!seed.startsWith("v6-") && !seed.startsWith("v7-")) return -1;
    // The first nine arrangements use side goals; the remaining four use opposite corners.
    const choice = Math.floor(Number.parseInt(seed.slice(3), 16) / 8) % 13;
    return choice >= 9 ? choice - 9 : -1;
  }

  function layout(seed) {
    if (seed.startsWith("v6-") || seed.startsWith("v7-")) {
      const value = Number.parseInt(seed.slice(3), 16);
      // Corner layouts need rotationally symmetric edges.
      return cornerIndex(seed) < 0 ? value % EDGE_CUTS.length : [0, 3][value % 2];
    }
    if (seed.startsWith("v4-") || seed.startsWith("v5-")) return Number.parseInt(seed.slice(3), 16) % EDGE_CUTS.length;
    return seed.startsWith("v3-") ? Number.parseInt(seed.slice(3), 16) % 4 : 0;
  }

  function isPlayable(seed, x, y) {
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= SIZE || y >= SIZE) return false;
    if (y % 2 !== 0) return true;
    const cut = EDGE_CUTS[layout(seed)][y / 2];
    return x > cut && x < SIZE - cut;
  }

  function positions(seed) {
    const corner = cornerIndex(seed);
    if (corner >= 0) {
      const homes = [
        { goal: { x: 1, y: 0 }, spawns: [{ x: 2, y: 0 }, { x: 0, y: 1 }] },
        { goal: { x: 6, y: 0 }, spawns: [{ x: 5, y: 0 }, { x: 6, y: 1 }] },
        { goal: { x: 1, y: 6 }, spawns: [{ x: 2, y: 6 }, { x: 0, y: 5 }] },
        { goal: { x: 6, y: 6 }, spawns: [{ x: 5, y: 6 }, { x: 6, y: 5 }] },
      ];
      const one = homes[corner];
      const two = homes[3 - corner];
      return { goals: { 1: two.goal, 2: one.goal }, spawns: { 1: one.spawns, 2: two.spawns }, center: { x: 3, y: 3 } };
    }
    const rows = [3, 1, 5];
    const value = seed.startsWith("v5-") || seed.startsWith("v6-") || seed.startsWith("v7-") ? Number.parseInt(seed.slice(3), 16) : 0;
    const goalRow = rows[Math.floor(value / 8) % rows.length];
    const centerRow = rows[Math.floor(value / 24) % rows.length];
    const spawnRows = [1, 3, 5].filter((row) => row !== goalRow);
    return {
      goals: { 1: { x: SIZE - 1, y: goalRow }, 2: { x: 0, y: goalRow } },
      spawns: {
        1: spawnRows.map((y) => ({ x: 0, y })),
        2: spawnRows.map((y) => ({ x: SIZE - 1, y })),
      },
      center: { x: Math.floor(SIZE / 2), y: centerRow },
    };
  }

  function neighbors(x, y) {
    const offset = y % 2 === 0 ? -1 : 1;
    return [[-1, 0], [1, 0], [0, -1], [offset, -1], [0, 1], [offset, 1]]
      .map(([dx, dy]) => ({ x: x + dx, y: y + dy }))
      .filter((spot) => spot.x >= 0 && spot.y >= 0 && spot.x < SIZE && spot.y < SIZE);
  }

  function generate(seed) {
    const isExpanded = seed.startsWith("v");
    let randomState = Number.parseInt(isExpanded ? seed.slice(3) : seed, 16) >>> 0;
    function random() {
      randomState = (randomState + 0x6d2b79f5) >>> 0;
      let value = randomState;
      value = Math.imul(value ^ (value >>> 15), value | 1);
      value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
      return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    }
    const pick = (items) => items[Math.floor(random() * items.length)];
    const name = `${pick(isExpanded ? LAND_PREFIXES_V2 : LAND_PREFIXES)}${pick(isExpanded ? LAND_SUFFIXES_V2 : LAND_SUFFIXES)} ${pick(isExpanded ? LAND_TYPES_V2 : LAND_TYPES)}`;
    const biomes = Array.from({ length: SIZE }, () => Array(SIZE).fill(null));
    const available = Array.from({ length: SIZE * SIZE }, (_, index) => ({ x: index % SIZE, y: Math.floor(index / SIZE) }))
      .filter((spot) => !/^v[34567]-/.test(seed) || isPlayable(seed, spot.x, spot.y));
    for (const biome of BIOME_TYPES) {
      const [spot] = available.splice(Math.floor(random() * available.length), 1);
      biomes[spot.y][spot.x] = biome;
    }
    while (available.length) {
      const frontier = available.filter((spot) => neighbors(spot.x, spot.y).some((next) => biomes[next.y][next.x]));
      const spot = pick(frontier);
      const adjacent = neighbors(spot.x, spot.y).map((next) => biomes[next.y][next.x]).filter(Boolean);
      biomes[spot.y][spot.x] = random() < 0.85 ? pick(adjacent) : pick(BIOME_TYPES);
      available.splice(available.indexOf(spot), 1);
    }
    if (seed.startsWith("v7-")) {
      const layouts = [
        [[2, 0], [5, 0], [3, 2], [4, 2], [3, 4], [4, 4], [1, 6], [6, 6]],
        [[2, 1], [4, 1], [2, 2], [5, 2], [2, 4], [5, 4], [2, 5], [4, 5]],
        [[2, 1], [3, 1], [4, 1], [1, 3], [5, 3], [2, 5], [3, 5], [4, 5]],
        [[3, 0], [2, 2], [5, 2], [0, 3], [6, 3], [2, 4], [5, 4], [4, 6]],
      ];
      const water = layouts[Math.floor(Number.parseInt(seed.slice(3), 16) / 104) % layouts.length];
      for (const [x, y] of water) if (isPlayable(seed, x, y)) biomes[y][x] = "Ocean";
    }
    const { goals } = positions(seed);
    for (const goal of Object.values(goals)) biomes[goal.y][goal.x] = null;
    const baseVariants = { 1: 1 + Math.floor(random() * 5), 2: 1 + Math.floor(random() * 5) };
    return { seed, name, biomes, baseVariants };
  }

  // Skylands Mythos fly; the sheet may spell it "Skylands" or "Sky Lands", or tag them Sky.
  const isFlier = (unit) => Boolean(unit?.nimbus) || /\bsky/i.test(`${unit?.biome || ""} ${(unit?.tags || []).join(" ")}`);

  function canContinueMovement(unit, map, spot, steps) {
    // Bubble Up and Nimbus Aura both lend the ocean tag for a while.
    if (/ocean/i.test(unit.biome || "") || unit.equipment?.cardId === "bubble" || unit.nimbus) return true;
    if (steps === 0) return true;
    // Fliers cross ocean hexes freely, but one that started in the ocean is still slowed.
    if (isFlier(unit)) return map.biomes[unit.y][unit.x] !== "Ocean";
    return map.biomes[unit.y][unit.x] !== "Ocean" && map.biomes[spot.y][spot.x] !== "Ocean";
  }

  return { isFlier, SIZE, SEED_PATTERN, isPlayable, positions, neighbors, generate, canContinueMovement };
})();

if (typeof module !== "undefined") module.exports = MythosMap;
