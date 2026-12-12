const test = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const fs = require("node:fs");
const path = require("node:path");
const WebSocket = require("ws");
const { server } = require("../server");
const CHARACTER_FILES = require("../characters");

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

test("two clients share a room and only the active player can move", async () => {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  let host;
  let guest;
  let replacement;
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
    host.send({ type: "start", seed: "v2-1234abcd" });
    await Promise.all([host.next("room"), guest.next("room")]);
    const [hostGame, guestGame] = await Promise.all([host.next("game"), guest.next("game")]);
    assert.deepEqual(hostGame.game, guestGame.game);
    const unit = hostGame.game.units[0];
    guest.send({ type: "action", unitId: unit.id, x: 0, y: 1 });
    assert.match((await guest.next("error")).message, /not allowed/i);
    host.send({ type: "action", unitId: unit.id, x: 0, y: 1 });
    const [hostMove, guestMove] = await Promise.all([host.next("game"), guest.next("game")]);
    assert.deepEqual(hostMove.game, guestMove.game);
    assert.equal(hostMove.game.currentPlayer, 2);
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
    await play(host, unit.id, 2, 1);
    await play(guest, guestUnit.id, 5, 5);
    await play(host, unit.id, 4, 1);
    await play(guest, guestUnit.id, 6, 5);
    await play(host, unit.id, 6, 1);
    await play(guest, guestUnit.id, 5, 5);
    const finished = await play(host, unit.id, 6, 3);
    assert.equal(finished.gameOver, true);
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
  } finally {
    host?.socket.terminate();
    guest?.socket.terminate();
    replacement?.socket.terminate();
    await new Promise((resolve) => server.close(resolve));
  }
});