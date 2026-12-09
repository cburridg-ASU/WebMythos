const test = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const WebSocket = require("ws");
const { server } = require("../server");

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
  const host = client(server.address().port);
  const guest = client(server.address().port);
  let replacement;
  try {
    await Promise.all([once(host.socket, "open"), once(guest.socket, "open")]);
    host.send({ type: "create", profile: { name: "Host", avatar: 0 } });
    assert.equal((await host.next("joined")).player, 1);
    const room = await host.next("room");
    guest.send({ type: "join", code: room.code, profile: { name: "Guest", avatar: 1 } });
    assert.equal((await guest.next("joined")).player, 2);
    assert.equal((await host.next("room")).players[1].name, "Guest");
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
    const guestUnit = guestMove.game.units[6];
    const play = async (side, unitId, x, y) => {
      side.send({ type: "action", unitId, x, y });
      const [hostUpdate, guestUpdate] = await Promise.all([host.next("game"), guest.next("game")]);
      assert.deepEqual(hostUpdate.game, guestUpdate.game);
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
    guest.socket.close();
    assert.match((await host.next("notice")).message, /left/i);
    const waiting = await host.next("room");
    assert.equal(waiting.playing, false);
    assert.equal(waiting.players[1], null);
    replacement = client(server.address().port);
    await once(replacement.socket, "open");
    replacement.send({ type: "join", code: room.code, profile: { name: "Replacement", avatar: 2 } });
    assert.equal((await replacement.next("joined")).player, 2);
    await replacement.next("room");
    host.socket.close();
    assert.match((await replacement.next("closed")).message, /host left/i);
  } finally {
    host.socket.terminate();
    guest.socket.terminate();
    replacement?.socket.terminate();
    await new Promise((resolve) => server.close(resolve));
  }
});