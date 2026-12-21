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
  const scenes = Array.from({ length: count }, () => {
    const classes = new Set();
    return { style: {}, classList: { add: (value) => classes.add(value), remove: (value) => classes.delete(value), contains: (value) => classes.has(value) } };
  });
  const active = () => scenes.flatMap((scene, index) => scene.classList.contains("is-active") ? [index] : []);
  return { scenes, intervals, timeouts, active, backdrop: create(scenes, { ...options, timers }) };
}

test("randomizes the first landscape and each transition without immediate repeats", () => {
  const values = [0.76, 0, 0.99, 0.5];
  const { scenes, intervals, timeouts, active, backdrop } = fixture(4, { random: () => values.shift() });
  backdrop.start();
  assert.deepEqual(active(), [3]);
  assert.equal([...intervals.values()][0].delay, 24000);

  [...intervals.values()][0].callback();
  assert.deepEqual(active(), [0, 3]);
  assert.equal(scenes[0].style.zIndex, "2");
  assert.equal(scenes[3].style.zIndex, "1");
  assert.equal([...timeouts.values()][0].delay, 4000);
  [...timeouts.values()][0].callback();
  assert.deepEqual(active(), [0]);

  [...intervals.values()][0].callback();
  assert.deepEqual(active(), [0, 3]);
  backdrop.stop();
  assert.deepEqual(active(), [3]);
  assert.equal(intervals.size, 0);
  assert.equal(timeouts.size, 0);
  backdrop.start();
  backdrop.start();
  assert.deepEqual(active(), [1, 3]);
  assert.equal(intervals.size, 1);
  backdrop.stop();
});

test("reduced motion keeps the randomized landscape still until motion is enabled", () => {
  let reduced = true;
  const { intervals, active, backdrop } = fixture(3, { random: () => 0.5, isMotionReduced: () => reduced });
  backdrop.start();
  assert.deepEqual(active(), [1]);
  [...intervals.values()][0].callback();
  assert.deepEqual(active(), [1]);
  reduced = false;
  [...intervals.values()][0].callback();
  assert.deepEqual(active(), [1, 2]);
  backdrop.stop();
});
