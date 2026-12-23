const test = require("node:test");
const assert = require("node:assert/strict");
const MythosMap = require("../map-layout");

test("legacy non-goal terrain remains stable and v7 uses varied fixed Ocean layouts", () => {
  const legacy = MythosMap.generate("v6-00000048");
  assert.equal(legacy.name, "Stormmere Barrens");
  assert.deepEqual(legacy.biomes[0], [null, null, "Desert", "Desert", "Desert", "Desert", "Woodlands"]);
  assert.deepEqual(legacy.biomes[4], [null, "Darklands", "Darklands", "Darklands", "Glacial", "Glacial", "Woodlands"]);
  const layouts = new Set();
  for (const value of [0, 104, 208, 312]) {
    const seed = `v7-${value.toString(16).padStart(8, "0")}`;
    const map = MythosMap.generate(seed);
    const water = [];
    for (let y = 0; y < 7; y++) for (let x = 0; x < 7; x++) {
      if (map.biomes[y][x] !== "Ocean") continue;
      assert.equal(MythosMap.isPlayable(seed, x, y), true);
      water.push(`${x},${y}`);
    }
    assert.ok(water.length >= 4);
    layouts.add(water.join(";"));
    assert.deepEqual(MythosMap.generate(seed), map);
  }
  assert.equal(layouts.size, 4);
});

test("bases are biome-free and their seeded artwork varies independently for each player", () => {
  const variants = [new Set(), new Set()];
  for (let value = 0; value < 256; value++) {
    const seed = `v7-${value.toString(16).padStart(8, "0")}`;
    const map = MythosMap.generate(seed);
    const { goals, spawns } = MythosMap.positions(seed);
    assert.deepEqual(MythosMap.generate(seed), map);
    for (const player of [1, 2]) {
      const base = goals[3 - player];
      assert.equal(map.biomes[base.y][base.x], null);
      assert.ok(map.baseVariants[player] >= 1 && map.baseVariants[player] <= 5);
      variants[player - 1].add(map.baseVariants[player]);
      for (const spawn of spawns[player]) assert.ok(map.biomes[spawn.y][spawn.x]);
    }
    for (let y = 0; y < 7; y++) for (let x = 0; x < 7; x++) {
      if (!MythosMap.isPlayable(seed, x, y) || Object.values(goals).some((goal) => goal.x === x && goal.y === y)) continue;
      assert.ok(map.biomes[y][x], `${seed}: ${x},${y}`);
    }
  }
  assert.deepEqual(variants.map((set) => set.size), [5, 5]);
  for (const seed of ["v6-00000048", "v4-1234abcd", "v2-1234abcd", "1234abcd"]) {
    const map = MythosMap.generate(seed);
    for (const goal of Object.values(MythosMap.positions(seed).goals)) assert.equal(map.biomes[goal.y][goal.x], null);
  }
});
const MythosCombat = require("../combat");

function neighbors(x, y) {
  const offset = y % 2 === 0 ? -1 : 1;
  return [[-1, 0], [1, 0], [0, -1], [offset, -1], [0, 1], [offset, 1]]
    .map(([dx, dy]) => ({ x: x + dx, y: y + dy }));
}

function distances(seed, start) {
  const visited = new Map([[`${start.x},${start.y}`, 0]]);
  const queue = [start];
  while (queue.length) {
    const current = queue.shift();
    const distance = visited.get(`${current.x},${current.y}`);
    for (const next of neighbors(current.x, current.y)) {
      const key = `${next.x},${next.y}`;
      if (MythosMap.isPlayable(seed, next.x, next.y) && !visited.has(key)) {
        visited.set(key, distance + 1);
        queue.push(next);
      }
    }
  }
  return visited;
}

test("map shapes remove the extra edge and remain mirrored and connected", () => {
  const shapes = new Set();
  let baseShape;
  const seeds = Array.from({ length: 8 }, (_, index) => `v4-${String(index).padStart(8, "0")}`);
  seeds.push("v2-1234abcd", "1234abcd");
  for (const seed of seeds) {
    const cells = [];
    for (let y = 0; y < 7; y += 1) {
      for (let x = 0; x < 7; x += 1) {
        const playable = MythosMap.isPlayable(seed, x, y);
        assert.equal(playable, MythosMap.isPlayable(seed, (y % 2 ? 6 : 7) - x, y));
        if (playable) cells.push(`${x},${y}`);
      }
    }
    for (const y of [0, 2, 4, 6]) assert.equal(MythosMap.isPlayable(seed, 0, y), false);
    for (const [x, y] of [[0, 1], [0, 3], [0, 5], [6, 1], [6, 3], [6, 5], [3, 3]]) {
      assert.equal(MythosMap.isPlayable(seed, x, y), true);
    }
    const visited = new Set(["0,1"]);
    const queue = [{ x: 0, y: 1 }];
    while (queue.length) {
      const current = queue.shift();
      for (const next of neighbors(current.x, current.y)) {
        const key = `${next.x},${next.y}`;
        if (MythosMap.isPlayable(seed, next.x, next.y) && !visited.has(key)) {
          visited.add(key);
          queue.push(next);
        }
      }
    }
    assert.equal(visited.size, cells.length, seed);
    const shape = cells.join(";");
    if (seed === "v4-00000000") baseShape = shape;
    if (seed.startsWith("v4-")) shapes.add(shape);
    else assert.equal(shape, baseShape);
  }
  assert.equal(shapes.size, 8);
});

test("v3 seeds retain their original four shapes", () => {
  const ranges = [
    [[1, 6], [1, 6], [1, 6], [1, 6]],
    [[2, 5], [1, 6], [1, 6], [2, 5]],
    [[3, 4], [1, 6], [1, 6], [3, 4]],
    [[1, 6], [2, 5], [2, 5], [1, 6]],
  ];
  for (let index = 0; index < 8; index += 1) {
    const seed = `v3-${String(index).padStart(8, "0")}`;
    for (let y = 0; y < 7; y += 2) {
      const [min, max] = ranges[index % 4][y / 2];
      for (let x = 0; x < 7; x += 1) {
        assert.equal(MythosMap.isPlayable(seed, x, y), x >= min && x <= max, `${seed}: ${x},${y}`);
      }
    }
  }
});

test("v5 positions are playable, distinct and equally reachable for both sides", () => {
  const combinations = new Set();
  for (let index = 0; index < 72; index += 1) {
    const seed = `v5-${index.toString(16).padStart(8, "0")}`;
    const { goals, spawns, center } = MythosMap.positions(seed);
    const important = [goals[1], goals[2], ...spawns[1], ...spawns[2], center];
    assert.equal(new Set(important.map(({ x, y }) => `${x},${y}`)).size, important.length);
    assert.ok(important.every(({ x, y }) => MythosMap.isPlayable(seed, x, y)));
    assert.equal(goals[1].y, goals[2].y);
    assert.equal(center.x, 3);
    assert.deepEqual(spawns[1].map((spot) => spot.y), spawns[2].map((spot) => spot.y));
    combinations.add(`${goals[1].y},${center.y},${index % 8}`);
    for (let y = 0; y < 7; y += 1) {
      for (let x = 0; x < 7; x += 1) {
        if (!MythosMap.isPlayable(seed, x, y)) continue;
        const one = { x, y };
        const two = { x: (y % 2 ? 6 : 7) - x, y };
        assert.equal(MythosCombat.hexDistance(one, center), MythosCombat.hexDistance(two, center), seed);
      }
    }

    for (let i = 0; i < 2; i += 1) {
      const left = distances(seed, spawns[1][i]);
      const right = distances(seed, spawns[2][i]);
      for (const [one, two] of [[goals[1], goals[2]], [goals[2], goals[1]], [center, center]]) {
        const leftDistance = left.get(`${one.x},${one.y}`);
        assert.notEqual(leftDistance, undefined);
        assert.equal(leftDistance, right.get(`${two.x},${two.y}`), seed);
      }
    }
  }
  assert.equal(combinations.size, 72);
});

test("corner bases and adjoining edge spawns are balanced under rotation", () => {
  const orientations = new Set();
  for (let index = 72; index < 104; index += 1) {
    const seed = `v6-${index.toString(16).padStart(8, "0")}`;
    const { goals, spawns, center } = MythosMap.positions(seed);
    const important = [goals[1], goals[2], ...spawns[1], ...spawns[2], center];
    assert.equal(new Set(important.map(({ x, y }) => `${x},${y}`)).size, important.length);
    assert.ok(important.every(({ x, y }) => MythosMap.isPlayable(seed, x, y)));
    orientations.add(`${goals[2].x},${goals[2].y}`);
    const rotate = (spot) => ({ x: (spot.y % 2 ? 6 : 7) - spot.x, y: 6 - spot.y });
    assert.deepEqual(rotate(goals[2]), goals[1]);
    assert.deepEqual(rotate(center), center);
    for (let i = 0; i < 2; i += 1) {
      assert.deepEqual(rotate(spawns[1][i]), spawns[2][i]);
      assert.equal(MythosCombat.hexDistance(spawns[1][i], goals[2]), 1);
      const one = distances(seed, spawns[1][i]);
      const two = distances(seed, spawns[2][i]);
      for (const [first, second] of [[goals[1], goals[2]], [goals[2], goals[1]], [center, center]]) {
        const distance = one.get(`${first.x},${first.y}`);
        assert.notEqual(distance, undefined);
        assert.equal(distance, two.get(`${second.x},${second.y}`), seed);
      }
    }
    for (const player of [1, 2]) {
      const home = goals[player === 1 ? 2 : 1];
      assert.equal(spawns[player].filter((spot) => spot.y === home.y).length, 1);
      assert.equal(spawns[player].filter((spot) => spot.x === 0 || spot.x === 6).length, 1);
    }
  }
  assert.equal(orientations.size, 4);
});

test("older seeds retain their original objective positions", () => {
  const expected = MythosMap.positions("v5-00000000");
  for (const seed of ["v4-1234abcd", "v3-1234abcd", "v2-1234abcd", "1234abcd"]) {
    assert.deepEqual(MythosMap.positions(seed), expected);
  }
});
