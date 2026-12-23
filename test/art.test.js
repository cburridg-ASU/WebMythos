const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

test("the browser icon keeps the mobile header logo in hosted and file modes", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  const icon = html.match(/<link rel="icon"[^>]*href="([^"]+)"/)[1];
  const logo = html.match(/class="commander-header-logo[^"]*" src="([^"]+)"/)[1];
  assert.equal(icon, logo);

  const script = fs.readFileSync(path.join(__dirname, "..", "art.js"), "utf8");
  for (const protocol of ["file:", "http:"]) {
    const elements = {
      'link[rel="icon"]': { href: icon },
      ".wordmark-mark": {},
      ".door-backdrop": { style: {} },
    };
    const document = { querySelector: (selector) => elements[selector], querySelectorAll: () => [] };
    vm.runInNewContext(script, { document, location: { protocol } });
    assert.equal(elements['link[rel="icon"]'].href, logo, protocol);
  }
});

test("new ocean and base artwork resolves in hosted and direct-file play", () => {
  const script = fs.readFileSync(path.join(__dirname, "..", "art.js"), "utf8");
  for (const protocol of ["file:", "http:"]) {
    const ocean = { dataset: { biome: "Ocean" }, style: {} };
    const document = { querySelector: () => ({ style: {} }), querySelectorAll: () => [ocean] };
    const context = { document, location: { protocol } };
    vm.runInNewContext(script, context);
    for (const file of ["OceanBiome.png", "Base1.png", "Base5.png", "2Base1.png", "2Base5.png"]) {
      assert.equal(context.artUrl("board", file), `assets/board/${file}`, protocol);
    }
    assert.equal(ocean.style.backgroundImage, undefined);
  }
});
