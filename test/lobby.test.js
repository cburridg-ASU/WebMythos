const test = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const fs = require("node:fs");
const path = require("node:path");
const WebSocket = require("ws");
const { server } = require("../server");
const CHARACTER_FILES = require("../characters");
const MythosData = require("../mythos-data");
const { manifestSource } = require("../background-manifest");
MythosData.catalog.push(...require("./fixtures/roster")());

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

test("hosted game serves Commander theme and artwork", async () => {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    for (const file of ["commander-theme.css", "commander-backdrop.js", "commander-showcase.js", "ai-strategy.js", "card-layouts.js", "mythos-card.js", "mythos-card.css", "combat-presentation.js"]) {
      const response = await fetch(`${base}/${file}`);
      assert.equal(response.status, 200, file);
      assert.equal(await response.text(), fs.readFileSync(path.join(__dirname, "..", file), "utf8"));
    }
    for (const file of ["cameron-burridge-mythoslogosmall.png", ...Array.from({ length: 8 }, (_, index) => `orig${index + 1}.png`)]) {
      const response = await fetch(`${base}/assets/backgrounds/${file}`);
      assert.equal(response.status, 200, file);
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), fs.readFileSync(path.join(__dirname, "..", "assets", "backgrounds", file)));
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
    assert.deepEqual(hostGame.game, guestGame.game);
    assert.equal(hostGame.game.seed, "v4-1234abc8");
    const unit = hostGame.game.units[0];
    guest.send({ type: "action", unitId: unit.id, x: 0, y: 1 });
    assert.match((await guest.next("error")).message, /not allowed/i);
    host.send({ type: "action", unitId: unit.id, x: 0, y: 1 });
    const [hostMove, guestMove] = await Promise.all([host.next("game"), guest.next("game")]);
    assert.deepEqual(hostMove.game, guestMove.game);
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
    assert.deepEqual((await guest.next("game")).game, hostMove.game);
    host.socket.terminate();
    assert.deepEqual((await guest.next("room")).connected, [false, true]);
    const guestUnit = guestMove.game.units[6];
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
    assert.deepEqual((await guest.next("game")).game, hostMove.game);
    const play = async (side, unitId, x, y, keepAttackPhase = false) => {
      side.send({ type: "action", unitId, x, y });
      const [hostUpdate, guestUpdate] = await Promise.all([host.next("game"), guest.next("game")]);
      assert.deepEqual(hostUpdate.game, guestUpdate.game);
      if (hostUpdate.game.pendingAttackUnitId && !keepAttackPhase) {
        side.send({ type: "action", unitId, endTurn: true });
        const [hostEnded, guestEnded] = await Promise.all([host.next("game"), guest.next("game")]);
        assert.deepEqual(hostEnded.game, guestEnded.game);
        return hostEnded.game;
      }
      return hostUpdate.game;
    };
    await play(guest, guestUnit.id, 6, 5);
    const reinforcement = hostMove.game.units[1];
    host.send({ type: "action", unitId: reinforcement.id, x: 0, y: 5 });
    const [hostReinforced, guestReinforced] = await Promise.all([host.next("game"), guest.next("game")]);
    assert.deepEqual(hostReinforced.game, guestReinforced.game);
    assert.equal(hostReinforced.game.deployedUnitId, reinforcement.id);
    assert.equal(hostReinforced.game.currentPlayer, 1);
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
    assert.deepEqual(rematchHost.game, rematchGuest.game);
    assert.notEqual(rematchHost.game.id, finished.id);
    assert.equal(rematchHost.game.gameOver, false);
    const rematchAttacker = rematchHost.game.units[0];
    const rematchDefender = rematchHost.game.units[6];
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
    const makeTeam = (mythosId) => Array.from({ length: 6 }, () => ({ mythosId, abilities: [] }));
    firstMythos.biome = "Ocean Mountains";
    const hostTeam = makeTeam(MythosData.catalog[0].id);
    const guestTeam = makeTeam(MythosData.catalog[1].id);
    customHost.send({ type: "create", profile: { name: "Custom host", avatar: 0 }, mode: "custom" });
    assert.match((await customHost.next("error")).message, /save a complete.*team/i);
    customHost.send({ type: "create", profile: { name: "Custom host", avatar: 0 }, mode: "custom", team: [{ ...hostTeam[0], mythosId: "invalid" }, ...hostTeam.slice(1)] });
    assert.match((await customHost.next("error")).message, /invalid/i);
    customHost.send({ type: "create", profile: { name: "Custom host", avatar: 0 }, mode: "custom", team: hostTeam });
    await customHost.next("joined");
    const customRoom = await customHost.next("room");
    assert.equal(customRoom.mode, "custom");
    customGuest.send({ type: "join", code: customRoom.code, profile: { name: "Custom guest", avatar: 1 } });
    assert.match((await customGuest.next("error")).message, /save a complete.*team/i);
    customGuest.send({ type: "join", code: customRoom.code, profile: { name: "Custom guest", avatar: 1 }, team: guestTeam });
    await customGuest.next("joined");
    await Promise.all([customHost.next("room"), customGuest.next("room")]);
    customGuest.send({ type: "team", team: null });
    const [hostUnready, guestUnready] = await Promise.all([customHost.next("room"), customGuest.next("room")]);
    assert.deepEqual(hostUnready.teamReady, [true, false]);
    assert.deepEqual(guestUnready.teamReady, [true, false]);
    customHost.send({ type: "start", seed: "v2-1234abcd" });
    assert.match((await customHost.next("error")).message, /both players/i);
    customGuest.send({ type: "team", team: guestTeam });
    const [hostReady, guestReady] = await Promise.all([customHost.next("room"), customGuest.next("room")]);
    assert.deepEqual(hostReady.teamReady, [true, true]);
    assert.deepEqual(guestReady.teamReady, [true, true]);
    customHost.send({ type: "start", seed: "v6-00000048" });
    await Promise.all([customHost.next("room"), customGuest.next("room")]);
    const [customGame, otherGame] = await Promise.all([customHost.next("game"), customGuest.next("game")]);
    assert.deepEqual(customGame.game, otherGame.game);
    assert.equal(customGame.game.seed, "v6-00000048");
    assert.deepEqual(customGame.game.objectives.map(({ x, y }) => [x, y]), [[2, 0], [0, 1], [5, 6], [6, 5], [3, 3]]);
    assert.equal(customGame.game.units.length, 12);
    assert.equal(customGame.game.units[0].biome, "Ocean Mountains");
    firstMythos.biome = "Desert";
    for (const [unit, expected] of [[customGame.game.units[0], hostTeam[0]], [customGame.game.units[6], guestTeam[0]]]) {
      assert.equal(unit.mythosId, expected.mythosId);
      const { baseStats } = MythosData.catalog.find((item) => item.id === expected.mythosId);
      assert.deepEqual(unit.dice, baseStats.dice);
      assert.equal(unit.defenseDice, baseStats.defenseDice);
      assert.equal(unit.maxHealth, baseStats.health);
      assert.equal(unit.move, baseStats.move);
    }
    customGuest.send({ type: "team", team: guestTeam });
    assert.match((await customGuest.next("error")).message, /during a match/i);
    customHost.send({ type: "action", unitId: customGame.game.units[0].id, x: 2, y: 0 });
    const [hostDeploy, guestDeploy] = await Promise.all([customHost.next("game"), customGuest.next("game")]);
    assert.deepEqual(hostDeploy.game, guestDeploy.game);
    assert.equal(hostDeploy.game.board[0][2], customGame.game.units[0].id);
    assert.equal(hostDeploy.game.units[0].biome, "Ocean Mountains");
  } finally {
    firstMythos.biome = originalBiome;
    host?.socket.terminate();
    guest?.socket.terminate();
    replacement?.socket.terminate();
    customHost?.socket.terminate();
    customGuest?.socket.terminate();
    await new Promise((resolve) => server.close(resolve));
  }
});