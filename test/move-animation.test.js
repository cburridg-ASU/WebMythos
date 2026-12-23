const test = require("node:test");
const assert = require("node:assert/strict");
const MoveAnimation = require("../move-animation.js");

test("teleporting abilities snap, lunges dash, everything else glides", () => {
  assert.equal(MoveAnimation.styleFor("Sand Crawler"), "snap");
  assert.equal(MoveAnimation.styleFor(" Dive "), "snap");
  assert.equal(MoveAnimation.styleFor("Feral Lunge"), "dash");
  assert.equal(MoveAnimation.styleFor("Horn Charge"), "dash");
  assert.equal(MoveAnimation.styleFor(undefined), "glide");
});
