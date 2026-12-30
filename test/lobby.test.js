const test = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const fs = require("node:fs");
const path = require("node:path");
const WebSocket = require("ws");
const { server } = require("../server");
const CHARACTER_FILES = require("../characters");
const MythosData = require("../mythos-data");
const UnifiedCards = require("../unified-cards");
const { manifestSource } = require("../background-manifest");
MythosData.catalog.push(...require("./fixtures/roster")());
test.before(require("./fixtures/basic-catalog"));

function client(port) {
  const socket = new WebSocket(`ws://127.0.0.1:${port}`);
  const messages = [];
  const waiters = [];
  socket.on("message", (data) => {
    const message = JSON.parse(data);
    const index = waiters.findIndex((waiter) => waiter.type === message.type);
    if (index >= 0) {
      const [waiter] = waiters.splice(index, 1);
      clearTimeout(waiter.timer);
      waiter.resolve(message);
    } else messages.push(message);
  });
  return {
    socket,
    send(message) { socket.send(JSON.stringify(message)); },
    next(type) {
      const index = messages.findIndex((message) => message.type === type);
      if (index >= 0) return Promise.resolve(messages.splice(index, 1)[0]);
      return new Promise((resolve, reject) => {
        const waiter = { type, resolve, timer: null };
        waiter.timer = setTimeout(() => { waiters.splice(waiters.indexOf(waiter), 1); reject(new Error(`Timed out waiting for ${type}`)); }, 3000);
        waiters.push(waiter);
      });
    },
  };
}

function assertSamePublicGame(first, second) {
  const publicView = (game) => ({ ...game, units: game.units.filter((unit) => unit.location || !unit.alive), basicCards: game.basicCards.map((zone) => ({ ...zone, hand: null })) });
  assert.deepEqual(publicView(first), publicView(second));
}

test("hosted game serves Commander theme and artwork", async () => {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
    const scripts = [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map((match) => match[1]);
    assert.ok(scripts.length > 0);
    for (const script of scripts) {
      const response = await fetch(`${base}/${script}`);
      assert.equal(response.status, 200, script);
      assert.match(response.headers.get("content-type"), /(?:java|ecma)script/i, script);
    }
    for (const file of ["commander-theme.css", "commander-backdrop.js", "commander-showcase.js", "ai-strategy.js", "card-layouts.js", "mythos-card.js", "mythos-card.css", "combat-presentation.js", "abilities.js", "basic-cards.js", "unified-cards.js", "basic-card.js", "basic-card.css"]) {
      const response = await fetch(`${base}/${file}`);
      assert.equal(response.status, 200, file);
      assert.equal(await response.text(), fs.readFileSync(path.join(__dirname, "..", file), "utf8"));
    }
    for (const file of ["cameron-burridge-mythoslogosmall.png", ...Array.from({ length: 8 }, (_, index) => `orig${index + 1}.png`)]) {
      const response = await fetch(`${base}/assets/backgrounds/${file}`);
      assert.equal(response.status, 200, file);
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), fs.readFileSync(path.join(__dirname, "..", "assets", "backgrounds", file)));
    }
    for (const file of ["OceanBiome.png", ...Array.from({ length: 5 }, (_, index) => `Base${index + 1}.png`), ...Array.from({ length: 5 }, (_, index) => `2Base${index + 1}.png`)]) {
      const response = await fetch(`${base}/assets/board/${file}`);
      assert.equal(response.status, 200, file);
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), fs.readFileSync(path.join(__dirname, "..", "assets", "board", file)));
    }
    const manifest = await fetch(`${base}/assets/backgrounds/landscapes.js`);
    assert.equal(manifest.status, 200);
    assert.equal(manifest.headers.get("cache-control"), "no-cache");
    assert.equal(await manifest.text(), manifestSource());
    assert.equal((await fetch(`${base}/api/card-editor/login`, { method: "POST" })).status, 404);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test("online players can respond to and counter spells without revealing their hands", async () => {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const host = client(server.address().port);
  const guest = client(server.address().port);
  try {
    await Promise.all([once(host.socket, "open"), once(guest.socket, "open")]);
    const makeDeck = (offset, basics) => [
      ...MythosData.catalog.slice(offset, offset + 6).map((item) => UnifiedCards.mythosRef(item.id)),
      ...basics.flatMap(([id, count]) => Array(count).fill(UnifiedCards.basicRef(id))),
    ];
    const hostDeck = makeDeck(0, [["inventory", 4], ["rune-summon", 4], ["polymorph", 4], ["quick-switch", 2], ["healing-potion", 4], ["mana-potion", 4], ["cursed-trinket", 2]]);
    const guestDeck = makeDeck(6, [["counter-spell", 4], ["inventory", 4], ["rune-summon", 4], ["polymorph", 2], ["healing-potion", 4], ["mana-potion", 4], ["cursed-trinket", 2]]);
    host.send({ type: "create", profile: { name: "Host", avatar: 0 }, mode: "custom", deck: hostDeck });
    await host.next("joined");
    const room = await host.next("room");
    guest.send({ type: "join", code: room.code, profile: { name: "Guest", avatar: 1 }, deck: guestDeck });
    await guest.next("joined");
    await Promise.all([host.next("room"), guest.next("room")]);
    host.send({ type: "start", seed: "v2-1234abcd" });
    await Promise.all([host.next("room"), guest.next("room")]);
    let [hostView, guestView] = await Promise.all([host.next("game"), guest.next("game")]);
    async function update(side, message) {
      side.send(message);
      [hostView, guestView] = await Promise.all([host.next("game"), guest.next("game")]);
    }
    for (const [side, player] of [[host, 1], [guest, 2]]) {
      const current = player === 1 ? hostView.game : guestView.game;
      const unit = current.units.find((item) => current.basicCards[player - 1].hand.includes(UnifiedCards.unitRef(item.id)));
      const spot = current.objectives.find((item) => item.home === player);
      await update(side, { type: "action", unitId: unit.id, x: spot.x, y: spot.y });
      await update(side, { type: "action", unitId: unit.id, endTurn: true });
    }
    for (let turn = 0; turn < 30; turn++) {
      const casterReady = hostView.game.basicCards[0].hand.some((id) => ["inventory", "rune-summon"].includes(id));
      const counterReady = guestView.game.basicCards[1].hand.includes("counter-spell");
      if (casterReady && counterReady && hostView.game.mana[0] >= 1 && guestView.game.mana[1] >= 1) break;
      assert.equal(hostView.game.gameOver, false);
      const side = hostView.game.currentPlayer === 1 ? host : guest;
      await update(side, { type: "action", endTurn: true });
    }
    const index = hostView.game.basicCards[0].hand.findIndex((id) => ["inventory", "rune-summon"].includes(id));
    const counterIndex = guestView.game.basicCards[1].hand.indexOf("counter-spell");
    assert.ok(index >= 0);
    assert.ok(counterIndex >= 0);
    const spell = hostView.game.basicCards[0].hand[index];
    await update(host, { type: "basic-card", handIndex: index });
    assert.equal(hostView.game.reaction.priority, 2);
    assert.deepEqual(hostView.game.cardEvents, guestView.game.cardEvents);
    assert.equal(guestView.game.cardEvents.at(-1).cardId, spell);
    assert.equal(guestView.game.cardEvents.at(-1).phase, "play");
    assert.equal(guestView.game.basicCards[0].hand, null);
    assert.equal(hostView.game.basicCards[1].hand, null);
    host.send({ type: "spell-pass" });
    assert.match((await host.next("error")).message, /cannot pass/i);
    await update(guest, { type: "basic-card", handIndex: counterIndex, targetId: guestView.game.reaction.stack[0].id });
    await update(host, { type: "spell-pass" });
    await update(guest, { type: "spell-pass" });
    assert.equal(hostView.game.reaction, null);
    assert.deepEqual(hostView.game.cardEvents, guestView.game.cardEvents);
    assert.equal(guestView.game.cardEvents.at(-1).phase, "effect");
    assert.equal(guestView.game.cardEvents.at(-1).cardId, "counter-spell");
    assert.ok(hostView.game.basicCards[0].discard.includes(spell));
    assert.ok(guestView.game.basicCards[1].discard.includes("counter-spell"));
  } finally {
    host.socket.terminate();
    guest.socket.terminate();
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test("two clients share a room and only the active player can move", async () => {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  let host;
  let guest;
  let replacement;
  let customHost;
  let customGuest;
  const firstMythos = MythosData.catalog[0];
  const originalBiome = firstMythos.biome;
  const originalTags = firstMythos.tags;
  const originalAbilities = firstMythos.abilities;
  try {
    const artwork = [
      ["characters", "Characters", "Screenshot 2026-12-09 143330.png"],
      ["monsters", "Mythos", "1Dum Roc_Idle.png"],
      ["board", "Board", "Woodlands.png"],
      ["backgrounds", "Background", "Woodlands.png"],
      ["backgrounds", "Web", "CardBack.png"],
      ["ui", "Web", "Token Back.png"],
    ];
    for (const [route, folder, filename] of artwork) {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/assets/${route}/${encodeURIComponent(filename)}`);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("cache-control"), "no-cache");
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), fs.readFileSync(path.join(__dirname, "..", ".github", "workflows", "Assets", "2D", folder, filename)));
    }
    const charactersScript = await fetch(`http://127.0.0.1:${server.address().port}/characters.js`);
    assert.equal(charactersScript.status, 200);
    assert.equal(await charactersScript.text(), fs.readFileSync(path.join(__dirname, "..", "characters.js"), "utf8"));
    const mapScript = await fetch(`http://127.0.0.1:${server.address().port}/map-layout.js`);
    assert.equal(mapScript.status, 200);
    const usedImage = MythosData.catalog[0].image;
    const usedResponse = await fetch(`http://127.0.0.1:${server.address().port}/${encodeURI(usedImage)}`);
    assert.equal(usedResponse.status, 200);
    assert.deepEqual(Buffer.from(await usedResponse.arrayBuffer()), fs.readFileSync(path.join(__dirname, "..", usedImage)));
    host = client(server.address().port);
    guest = client(server.address().port);
    await Promise.all([once(host.socket, "open"), once(guest.socket, "open")]);
    host.send({ type: "create", profile: { name: "Host", avatar: CHARACTER_FILES.length } });
    assert.match((await host.next("error")).message, /valid profile/i);
    host.send({ type: "create", profile: { name: "Host", avatar: CHARACTER_FILES.length - 1 } });
    const hostSeat = await host.next("joined");
    assert.equal(hostSeat.player, 1);
    const room = await host.next("room");
    assert.equal(room.players[0].avatar, CHARACTER_FILES.length - 1);
    assert.equal(JSON.stringify(room).includes(hostSeat.token), false);
    guest.send({ type: "join", code: room.code, profile: { name: "Guest", avatar: 7 } });
    const guestSeat = await guest.next("joined");
    assert.equal(guestSeat.player, 2);
    const joinedRoom = await host.next("room");
    assert.equal(joinedRoom.players[1].name, "Guest");
    assert.equal(joinedRoom.players[1].avatar, 7);
    await guest.next("room");
    guest.send({ type: "start", seed: "v2-1234abcd" });
    assert.match((await guest.next("error")).message, /host/i);
    host.send({ type: "start", seed: "v4-1234abc8" });
    await Promise.all([host.next("room"), guest.next("room")]);
    const [hostGame, guestGame] = await Promise.all([host.next("game"), guest.next("game")]);
    assertSamePublicGame(hostGame.game, guestGame.game);
    assert.equal(hostGame.game.basicCards[1].hand, null);
    assert.equal(guestGame.game.basicCards[0].hand, null);
    assert.equal(hostGame.game.basicCards[0].hand.length, 4);
    assert.equal(guestGame.game.basicCards[1].hand.length, 3);
    assert.equal(hostGame.game.seed, "v4-1234abc8");
    const unit = hostGame.game.units.find((item) => hostGame.game.basicCards[0].hand.includes(UnifiedCards.unitRef(item.id)));
    guest.send({ type: "action", unitId: unit.id, x: 0, y: 1 });
    assert.match((await guest.next("error")).message, /not allowed/i);
    host.send({ type: "action", unitId: unit.id, x: 0, y: 1 });
    let [hostMove, guestMove] = await Promise.all([host.next("game"), guest.next("game")]);
    assertSamePublicGame(hostMove.game, guestMove.game);
    assert.deepEqual(hostMove.game.cardEvents, guestMove.game.cardEvents);
    assert.deepEqual(guestMove.game.cardEvents.map((event) => [event.phase, event.unit.id, event.targets[0].unitId]), [
      ["play", unit.id, unit.id], ["effect", unit.id, unit.id],
    ]);
    assert.equal(hostMove.game.currentPlayer, 1);
    assert.equal(hostMove.game.pendingAttackUnitId, unit.id);
    host.send({ type: "action", unitId: unit.id, endTurn: true });
    [hostMove, guestMove] = await Promise.all([host.next("game"), guest.next("game")]);
    assert.equal(guestMove.game.basicCards[1].hand.length, 4);
    assert.equal(hostMove.game.currentPlayer, 2);
    assert.equal(hostMove.game.deployedUnitId, null);
    guest.socket.terminate();
    assert.deepEqual((await host.next("room")).connected, [true, false]);
    guest = client(server.address().port);
    await once(guest.socket, "open");
    guest.send({ type: "join", code: room.code, profile: { name: "Other", avatar: 3 } });
    assert.match((await guest.next("error")).message, /full/i);
    guest.send({ type: "resume", code: room.code, token: "0".repeat(64) });
    assert.equal((await guest.next("resume_failed")).type, "resume_failed");
    guest.send({ type: "resume", code: room.code, token: guestSeat.token });
    assert.equal((await guest.next("joined")).player, 2);
    await Promise.all([host.next("room"), guest.next("room")]);
    assert.deepEqual((await guest.next("game")).game, guestMove.game);
    host.socket.terminate();
    assert.deepEqual((await guest.next("room")).connected, [false, true]);
    const guestUnit = guestMove.game.units.find((item) => guestMove.game.basicCards[1].hand.includes(UnifiedCards.unitRef(item.id)));
    guest.send({ type: "action", unitId: guestUnit.id, x: 6, y: 5 });
    assert.match((await guest.next("error")).message, /not allowed/i);
    host = client(server.address().port);
    await once(host.socket, "open");
    host.send({ type: "resume", code: room.code, token: hostSeat.token });
    assert.equal((await host.next("joined")).player, 1);
    await Promise.all([host.next("room"), guest.next("room")]);
    assert.deepEqual((await host.next("game")).game, hostMove.game);
    const oldHost = host;
    const replaced = once(oldHost.socket, "close");
    host = client(server.address().port);
    await once(host.socket, "open");
    host.send({ type: "resume", code: room.code, token: hostSeat.token });
    assert.equal((await host.next("joined")).player, 1);
    assert.equal((await replaced)[0], 4001);
    assert.deepEqual((await host.next("room")).connected, [true, true]);
    await guest.next("room");
    assert.deepEqual((await host.next("game")).game, hostMove.game);
    guest.send({ type: "sync" });
    assert.deepEqual((await guest.next("room")).connected, [true, true]);
    assert.deepEqual((await guest.next("game")).game, guestMove.game);
    const play = async (side, unitId, x, y, keepAttackPhase = false) => {
      side.send({ type: "action", unitId, x, y });
      let [hostUpdate, guestUpdate] = await Promise.all([host.next("game"), guest.next("game")]);
      assertSamePublicGame(hostUpdate.game, guestUpdate.game);
      while (hostUpdate.game.reaction) {
        const priority = hostUpdate.game.reaction.priority === 1 ? host : guest;
        priority.send({ type: "spell-pass" });
        [hostUpdate, guestUpdate] = await Promise.all([host.next("game"), guest.next("game")]);
        assertSamePublicGame(hostUpdate.game, guestUpdate.game);
      }
      if (hostUpdate.game.pendingAttackUnitId && !keepAttackPhase && !hostUpdate.game.gameOver) {
        side.send({ type: "action", unitId, endTurn: true });
        const [hostEnded, guestEnded] = await Promise.all([host.next("game"), guest.next("game")]);
        assertSamePublicGame(hostEnded.game, guestEnded.game);
        return hostEnded.game;
      }
      return hostUpdate.game;
    };
    await play(guest, guestUnit.id, 6, 5);
    await play(host, unit.id, 2, 1);
    await play(guest, guestUnit.id, 5, 5);
    await play(host, unit.id, 4, 1);
    await play(guest, guestUnit.id, 6, 5);
    await play(host, unit.id, 6, 1);
    await play(guest, guestUnit.id, 5, 5);
    const finished = await play(host, unit.id, 6, 3);
    assert.equal(finished.gameOver, true);
    assert.equal(finished.winner, 1);
    host.send({ type: "start", seed: "v2-1234abcd" });
    await Promise.all([host.next("room"), guest.next("room")]);
    const [rematchHost, rematchGuest] = await Promise.all([host.next("game"), guest.next("game")]);
    assertSamePublicGame(rematchHost.game, rematchGuest.game);
    assert.notEqual(rematchHost.game.id, finished.id);
    assert.equal(rematchHost.game.gameOver, false);
    const rematchAttacker = rematchHost.game.units.find((item) => rematchHost.game.basicCards[0].hand.includes(UnifiedCards.unitRef(item.id)));
    const rematchDefender = rematchGuest.game.units.find((item) => rematchGuest.game.basicCards[1].hand.includes(UnifiedCards.unitRef(item.id)));
    await play(host, rematchAttacker.id, 0, 1);
    await play(guest, rematchDefender.id, 6, 1);
    await play(host, rematchAttacker.id, 2, 1);
    await play(guest, rematchDefender.id, 4, 1);
    const readyToAttack = await play(host, rematchAttacker.id, 3, 1, true);
    assert.equal(readyToAttack.pendingAttackUnitId, rematchAttacker.id);
    assert.equal(readyToAttack.currentPlayer, 1);
    guest.send({ type: "action", unitId: rematchDefender.id, endTurn: true });
    assert.match((await guest.next("error")).message, /not allowed/i);
    host.socket.terminate();
    assert.deepEqual((await guest.next("room")).connected, [false, true]);
    host = client(server.address().port);
    await once(host.socket, "open");
    host.send({ type: "resume", code: room.code, token: hostSeat.token });
    assert.equal((await host.next("joined")).player, 1);
    await Promise.all([host.next("room"), guest.next("room")]);
    assert.deepEqual((await host.next("game")).game, readyToAttack);
    const duel = await play(host, rematchAttacker.id, 4, 1);
    const attackingUnit = duel.units.find((unit) => unit.id === rematchAttacker.id);
    const defendingUnit = duel.units.find((unit) => unit.id === rematchDefender.id);
    assert.ok(duel.lastDuel.id);
    assert.equal(duel.lastDuel.attackerPlayer, 1);
    assert.equal(duel.lastDuel.defenderPlayer, 2);
    assert.deepEqual(duel.lastDuel.attackerPosition, { x: 3, y: 1 });
    assert.deepEqual(duel.lastDuel.defenderPosition, { x: 4, y: 1 });
    assert.equal(duel.lastDuel.defenderHealthBefore, rematchDefender.health);
    assert.equal(duel.lastDuel.attackerRolls.length, rematchAttacker.dice.length);
    assert.equal(duel.lastDuel.defenderRolls.length, rematchDefender.defenseDice);
    assert.ok(duel.lastDuel.defenderRolls.every((roll) => roll.type === "defense"));
    assert.equal(duel.lastDuel.damageToAttacker, 0);
    assert.equal(attackingUnit.health, Math.max(0, rematchAttacker.health - duel.lastDuel.damageToAttacker));
    assert.equal(defendingUnit.health, Math.max(0, rematchDefender.health - duel.lastDuel.damageToDefender));
    assert.equal(duel.board[1][3], attackingUnit.alive ? attackingUnit.id : null);
    assert.equal(duel.board[1][4], defendingUnit.alive ? defendingUnit.id : null);
    guest.send({ type: "leave" });
    assert.match((await host.next("notice")).message, /left/i);
    const waiting = await host.next("room");
    assert.equal(waiting.playing, false);
    assert.equal(waiting.players[1], null);
    replacement = client(server.address().port);
    await once(replacement.socket, "open");
    replacement.send({ type: "join", code: room.code, profile: { name: "Replacement", avatar: 2 } });
    assert.equal((await replacement.next("joined")).player, 2);
    await replacement.next("room");
    host.send({ type: "leave" });
    assert.match((await replacement.next("closed")).message, /host left/i);

    customHost = client(server.address().port);
    customGuest = client(server.address().port);
    await Promise.all([once(customHost.socket, "open"), once(customGuest.socket, "open")]);
    firstMythos.biome = "Ocean Mountains";
    firstMythos.tags = ["Beast", "Guardian"];
    firstMythos.abilities = [{ name: "Test A", text: "" }, { name: "Test B", text: "" }];
    const makeDeck = (offset) => [
      ...MythosData.catalog.slice(offset, offset + 6).map((item) => UnifiedCards.mythosRef(item.id)),
      ...["cursed-trinket", "healing-potion", "mana-potion", offset ? "counter-spell" : "old-fishing-rod", "shernade", "wardens-shield"].flatMap((id) => Array(4).fill(UnifiedCards.basicRef(id))),
    ];
    const hostDeck = makeDeck(0);
    const guestDeck = makeDeck(6);
    customHost.send({ type: "create", profile: { name: "Custom host", avatar: 0 }, mode: "custom" });
    assert.match((await customHost.next("error")).message, /save a complete.*deck/i);
    customHost.send({ type: "create", profile: { name: "Custom host", avatar: 0 }, mode: "custom", deck: ["invalid"] });
    assert.match((await customHost.next("error")).message, /invalid/i);
    customHost.send({ type: "create", profile: { name: "Custom host", avatar: 0 }, mode: "custom", deck: hostDeck });
    await customHost.next("joined");
    const customRoom = await customHost.next("room");
    assert.equal(customRoom.mode, "custom");
    customGuest.send({ type: "join", code: customRoom.code, profile: { name: "Custom guest", avatar: 1 } });
    assert.match((await customGuest.next("error")).message, /save a complete.*deck/i);
    customGuest.send({ type: "join", code: customRoom.code, profile: { name: "Custom guest", avatar: 1 }, deck: guestDeck });
    await customGuest.next("joined");
    await Promise.all([customHost.next("room"), customGuest.next("room")]);
    customGuest.send({ type: "team", deck: null });
    const [hostUnready, guestUnready] = await Promise.all([customHost.next("room"), customGuest.next("room")]);
    assert.deepEqual(hostUnready.teamReady, [true, false]);
    assert.deepEqual(guestUnready.teamReady, [true, false]);
    customHost.send({ type: "start", seed: "v2-1234abcd" });
    assert.match((await customHost.next("error")).message, /both players/i);
    customGuest.send({ type: "team", deck: guestDeck });
    const [hostReady, guestReady] = await Promise.all([customHost.next("room"), customGuest.next("room")]);
    assert.deepEqual(hostReady.teamReady, [true, true]);
    assert.deepEqual(guestReady.teamReady, [true, true]);
    customHost.send({ type: "start", seed: "v6-00000048" });
    await Promise.all([customHost.next("room"), customGuest.next("room")]);
    const [customGame, otherGame] = await Promise.all([customHost.next("game"), customGuest.next("game")]);
    assertSamePublicGame(customGame.game, otherGame.game);
    assert.equal(customGame.game.basicCards[0].hand.length, 4);
    assert.equal(otherGame.game.basicCards[1].hand.length, 3);
    const hostUnit = customGame.game.units.find((unit) => customGame.game.basicCards[0].hand.includes(UnifiedCards.unitRef(unit.id)));
    const guestUnitInHand = otherGame.game.units.find((unit) => otherGame.game.basicCards[1].hand.includes(UnifiedCards.unitRef(unit.id)));
    customGuest.send({ type: "basic-card", handIndex: 0, targetId: hostUnit.id });
    assert.match((await customGuest.next("error")).message, /cannot be played/i);
    assert.equal(customGame.game.seed, "v6-00000048");
    assert.deepEqual(customGame.game.objectives.map(({ x, y }) => [x, y]), [[2, 0], [0, 1], [5, 6], [6, 5], [3, 3]]);
    assert.ok(customGame.game.units.every((unit) => unit.player === 1));
    assert.ok(otherGame.game.units.every((unit) => unit.player === 2));
    for (const unit of [hostUnit, guestUnitInHand]) {
      const { baseStats } = MythosData.catalog.find((item) => item.id === unit.mythosId);
      assert.deepEqual(unit.dice, baseStats.dice);
      assert.equal(unit.defenseDice, baseStats.defenseDice);
      assert.equal(unit.maxHealth, baseStats.health);
      assert.equal(unit.move, baseStats.move);
    }
    customGuest.send({ type: "team", deck: guestDeck });
    assert.match((await customGuest.next("error")).message, /during a match/i);
    customHost.send({ type: "action", unitId: hostUnit.id, x: 2, y: 0 });
    const [hostDeploy, guestDeploy] = await Promise.all([customHost.next("game"), customGuest.next("game")]);
    assertSamePublicGame(hostDeploy.game, guestDeploy.game);
    assert.equal(hostDeploy.game.board[0][2], hostUnit.id);
    assert.ok(!hostDeploy.game.basicCards[0].hand.includes(UnifiedCards.unitRef(hostUnit.id)));
    assert.equal(guestDeploy.game.units.find((unit) => unit.id === hostUnit.id).mythosId, hostUnit.mythosId);
    customHost.send({ type: "action", unitId: hostUnit.id, endTurn: true });
    const [, guestAfterDeploy] = await Promise.all([customHost.next("game"), customGuest.next("game")]);
    let guestState = guestAfterDeploy.game;
    while (!guestState.basicCards[1].hand.includes("cursed-trinket") || !guestState.basicCards[1].hand.includes("mana-potion")) {
      customGuest.send({ type: "action", endTurn: true });
      await Promise.all([customHost.next("game"), customGuest.next("game")]);
      customHost.send({ type: "action", endTurn: true });
      const updates = await Promise.all([customHost.next("game"), customGuest.next("game")]);
      guestState = updates[1].game;
      assert.equal(guestState.gameOver, false);
    }
    customGuest.send({ type: "basic-card", handIndex: guestState.basicCards[1].hand.indexOf("mana-potion") });
    const [hostPotion, guestPotion] = await Promise.all([customHost.next("game"), customGuest.next("game")]);
    assertSamePublicGame(hostPotion.game, guestPotion.game);
    assert.equal(guestPotion.game.mana[1], guestState.mana[1] + 3);
    assert.ok(guestPotion.game.basicCards[1].discard.includes("mana-potion"));
    customGuest.send({ type: "basic-card", handIndex: guestPotion.game.basicCards[1].hand.indexOf("cursed-trinket"), targetId: hostUnit.id });
    const [hostCurse, guestCurse] = await Promise.all([customHost.next("game"), customGuest.next("game")]);
    assertSamePublicGame(hostCurse.game, guestCurse.game);
    assert.equal(guestCurse.game.units.find((unit) => unit.id === hostUnit.id).equipment.cardId, "cursed-trinket");
  } finally {
    firstMythos.biome = originalBiome;
    firstMythos.tags = originalTags;
    firstMythos.abilities = originalAbilities;
    host?.socket.terminate();
    guest?.socket.terminate();
    replacement?.socket.terminate();
    customHost?.socket.terminate();
    customGuest?.socket.terminate();
    await new Promise((resolve) => server.close(resolve));
  }
});