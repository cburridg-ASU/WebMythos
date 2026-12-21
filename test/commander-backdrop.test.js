const test = require("node:test");
const assert = require("node:assert/strict");
const { create } = require("../commander-backdrop");

function fixture(count, options = {}) {
  const intervals = new Map();
  const timeouts = new Map();
  let nextId = 0;
  const timers = {
    setInterval: (callback, delay) => { const id = ++nextId; intervals.set(id, { callback, delay }); return id; },
    clearInterval: (id) => intervals.delete(id),
    setTimeout: (callback, delay) => { const id = ++nextId; timeouts.set(id, { callback, delay }); return id; },
    clearTimeout: (id) => timeouts.delete(id),
  };
  const scenes = Array.from({ length: 2 }, () => {
    const classes = new Set();
    const style = { setProperty: (name, value) => { style[name] = value; } };
    return { style, classList: { add: (value) => classes.add(value), remove: (value) => classes.delete(value), contains: (value) => classes.has(value) } };
  });
  const images = Array.from({ length: count }, (_, index) => `orig${index + 1}.png`);
  const active = () => scenes.flatMap((scene, index) => scene.classList.contains("is-active") ? [index] : []);
  return { scenes, intervals, timeouts, active, backdrop: create(scenes, images, { loadImage: () => Promise.resolve(), ...options, timers }) };
}

const flush = () => new Promise(setImmediate);

test("randomizes the first landscape and each transition without immediate repeats", async () => {
  const values = [0.76, 0, 0.99, 0.5];
  const { scenes, intervals, timeouts, active, backdrop } = fixture(4, { random: () => values.shift() });
  backdrop.start();
  await flush();
  assert.deepEqual(active(), [0]);
  assert.equal(scenes[0].style["--landscape"], 'url("orig4.png")');
  assert.equal([...intervals.values()][0].delay, 24000);

  [...intervals.values()][0].callback();
  await flush();
  assert.deepEqual(active(), [0, 1]);
  assert.equal(scenes[1].style["--landscape"], 'url("orig1.png")');
  assert.equal(scenes[1].style.zIndex, "2");
  assert.equal(scenes[0].style.zIndex, "1");
  assert.equal([...timeouts.values()][0].delay, 4000);
  [...timeouts.values()][0].callback();
  assert.deepEqual(active(), [1]);

  [...intervals.values()][0].callback();
  await flush();
  assert.deepEqual(active(), [0, 1]);
  assert.equal(scenes[0].style["--landscape"], 'url("orig4.png")');
  backdrop.stop();
  assert.deepEqual(active(), [0]);
  assert.equal(intervals.size, 0);
  assert.equal(timeouts.size, 0);
  backdrop.start();
  backdrop.start();
  await flush();
  assert.deepEqual(active(), [0, 1]);
  assert.equal(scenes[1].style["--landscape"], 'url("orig2.png")');
  assert.equal(intervals.size, 1);
  backdrop.stop();
});

test("reduced motion keeps the randomized landscape still until motion is enabled", async () => {
  let reduced = true;
  const { scenes, intervals, active, backdrop } = fixture(3, { random: () => 0.5, isMotionReduced: () => reduced });
  backdrop.start();
  await flush();
  assert.deepEqual(active(), [0]);
  assert.equal(scenes[0].style["--landscape"], 'url("orig2.png")');
  [...intervals.values()][0].callback();
  assert.deepEqual(active(), [0]);
  reduced = false;
  [...intervals.values()][0].callback();
  await flush();
  assert.deepEqual(active(), [0, 1]);
  assert.equal(scenes[1].style["--landscape"], 'url("orig3.png")');
  backdrop.stop();
});

test("chooses a new still landscape when returning with reduced motion enabled", async () => {
  const { scenes, backdrop } = fixture(2, { random: () => 0, isMotionReduced: () => true });
  backdrop.start();
  await flush();
  backdrop.stop();
  backdrop.start();
  await flush();
  assert.equal(scenes[1].style["--landscape"], 'url("orig2.png")');
  backdrop.stop();
});

test("can choose the last discovered background without creating extra layers", async () => {
  const { scenes, backdrop } = fixture(52, { random: () => 0.999 });
  backdrop.start();
  await flush();
  assert.equal(scenes.length, 2);
  assert.equal(scenes[0].style["--landscape"], 'url("orig52.png")');
  backdrop.stop();
});

test("keeps the only background moving without restarting its transition", async () => {
  const { scenes, intervals, active, backdrop } = fixture(1, { random: () => 0.5 });
  backdrop.start();
  await flush();
  [...intervals.values()][0].callback();
  await flush();
  assert.deepEqual(active(), [0]);
  assert.equal(scenes[0].style["--landscape"], 'url("orig1.png")');
  backdrop.stop();
});

test("keeps the current scene visible until the next image loads", async () => {
  const pending = [];
  const { scenes, intervals, active, backdrop } = fixture(2, {
    random: () => 0,
    loadImage: () => new Promise((resolve) => pending.push(resolve)),
  });
  backdrop.start();
  await flush();
  pending[0]();
  await flush();
  [...intervals.values()][0].callback();
  await flush();
  assert.deepEqual(active(), [0]);
  pending[1]();
  await flush();
  assert.deepEqual(active(), [0, 1]);
  assert.equal(scenes[1].style["--landscape"], 'url("orig2.png")');
  backdrop.stop();
});

test("waits for images to load and ignores an earlier visit's late load", async () => {
  const pending = [];
  const { scenes, active, backdrop } = fixture(2, {
    random: () => 0,
    loadImage: () => new Promise((resolve) => pending.push(resolve)),
  });
  backdrop.start();
  await flush();
  assert.deepEqual(active(), []);
  backdrop.stop();
  backdrop.start();
  await flush();
  pending[0]();
  await flush();
  assert.deepEqual(active(), []);
  pending[1]();
  await flush();
  assert.deepEqual(active(), [0]);
  assert.equal(scenes[0].style["--landscape"], 'url("orig1.png")');
  backdrop.stop();
});
