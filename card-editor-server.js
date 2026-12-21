const crypto = require("node:crypto");
const express = require("express");

module.exports = function registerCardEditor(app) {
  const sessions = new Map();
  let failures = 0;
  let retryAfter = 0;
  const json = express.json({ limit: "64kb" });
  function localOnly(request, response, next) {
    const address = request.socket.remoteAddress;
    const host = request.headers.host || "";
    const origin = request.headers.origin;
    if (!["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(address)
        || !/^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host)
        || !origin || origin !== `http://${host}`) {
      return response.status(403).json({ error: "The editor is available only from the local server." });
    }
    response.set("Cache-Control", "no-store");
    next();
  }
  app.post("/api/card-editor/login", localOnly, json, (request, response) => {
    const password = process.env.MYTHOS_DEV_PASSWORD;
    if (!password) return response.status(503).json({ error: "Set MYTHOS_DEV_PASSWORD on the server to enable the editor." });
    if (Date.now() < retryAfter) return response.status(429).json({ error: "Too many attempts. Try again in one minute." });
    const supplied = typeof request.body?.password === "string" ? request.body.password : "";
    const hash = (value) => crypto.createHash("sha256").update(value).digest();
    if (!crypto.timingSafeEqual(hash(password), hash(supplied))) {
      if (++failures >= 5) { retryAfter = Date.now() + 60000; failures = 0; }
      return response.status(401).json({ error: "Incorrect password." });
    }
    failures = 0;
    sessions.clear();
    const token = crypto.randomBytes(32).toString("hex");
    sessions.set(token, Date.now() + 15 * 60 * 1000);
    response.json({ token });
  });
  app.post("/api/card-editor/export", localOnly, json, (request, response) => {
    const token = (request.get("Authorization") || "").replace(/^Bearer /, "");
    if (!sessions.has(token) || sessions.get(token) <= Date.now()) {
      sessions.delete(token);
      return response.status(401).json({ error: "Editor session expired. Log in again." });
    }
    const layouts = request.body;
    if (!layouts || Array.isArray(layouts) || typeof layouts !== "object"
        || Object.keys(layouts).length > 1000
        || Object.entries(layouts).some(([id, value]) => !/^[a-z0-9_-]{1,80}$/i.test(id)
          || !value || typeof value !== "object" || Array.isArray(value)
          || !/^assets\/backgrounds\/orig\d+\.png$/.test(value.background)
          || !Number.isInteger(value.x) || value.x < 0 || value.x > 100
          || !Number.isInteger(value.y) || value.y < 0 || value.y > 100
          || !Number.isInteger(value.zoom) || value.zoom < 100 || value.zoom > 300)) {
      return response.status(400).json({ error: "Invalid card layouts." });
    }
    response.type("application/javascript").send(`globalThis.MythosCardLayouts = ${JSON.stringify(layouts, null, 2)};\n`);
  });
};
