const MythosMap = (() => {
  const SIZE = 7;
  const SEED_PATTERN = /^(?:v[23456]-)?[0-9a-f]{8}$/;
  const EDGE_CUTS = [
    [0, 0, 0, 0], [1, 0, 0, 1], [2, 0, 0, 2], [0, 1, 1, 0],
    [2, 1, 1, 2], [1, 1, 1, 1], [2, 0, 1, 1], [1, 1, 1, 0],
  ];

  function cornerIndex(seed) {
    if (!seed.startsWith("v6-")) return -1;
    // The first nine arrangements use side goals; the remaining four use opposite corners.
    const choice = Math.floor(Number.parseInt(seed.slice(3), 16) / 8) % 13;
    return choice >= 9 ? choice - 9 : -1;
  }

  function layout(seed) {
    if (seed.startsWith("v6-")) {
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
    const value = seed.startsWith("v5-") || seed.startsWith("v6-") ? Number.parseInt(seed.slice(3), 16) : 0;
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

  return { SIZE, SEED_PATTERN, isPlayable, positions };
})();

if (typeof module !== "undefined") module.exports = MythosMap;
