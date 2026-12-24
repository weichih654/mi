import { WebSocketServer } from "ws";
import http from "node:http";
import { readFileSync } from "node:fs";
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { pathToFileURL } from "node:url";
const reconnectGraceMs = 30000;
const maxDepartures = 40;
const scryptAsync = promisify(scrypt);
const passwordOptions = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const maxPasswordJobs = 2;
const maxRoomAttempts = 8;
const roomAttemptWindow = 30_000;
const validPassword = (password) =>
  typeof password === "string" &&
  password.length >= 8 &&
  password.length <= 128 &&
  password.trim().length > 0;
const id = () => randomBytes(16).toString("hex");
export function serve(port = 8080, now = Date.now) {
  const rooms = new Map(),
    limits = new Map();
  let passwordJobs = 0;
  async function derivePassword(password, salt) {
    passwordJobs++;
    try {
      return await scryptAsync(password, salt, 32, passwordOptions);
    } finally {
      passwordJobs--;
    }
  }
  const server = http.createServer((req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'none'; script-src 'self'; style-src 'self'; img-src data:; connect-src 'self' wss:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    );
    const file =
      req.url === "/app.js"
        ? "app.js"
        : req.url === "/style.css"
          ? "style.css"
          : /^\/(r\/[a-f0-9]{32})?$/.test(req.url)
            ? "index.html"
            : null;
    if (!file) {
      res.writeHead(404);
      return res.end();
    }
    res.setHeader(
      "Content-Type",
      {
        "index.html": "text/html",
        "style.css": "text/css",
        "app.js": "text/javascript",
      }[file] + "; charset=utf-8",
    );
    res.end(readFileSync("public/" + file));
  });
  const wss = new WebSocketServer({ noServer: true, maxPayload: 98304 });
  server.on("upgrade", (req, s, head) => {
    const origin = process.env.ORIGIN || "http://" + req.headers.host;
    if (
      req.headers.origin !== origin ||
      req.url != "/ws" ||
      wss.clients.size >= 1000
    )
      return s.destroy();
    wss.handleUpgrade(req, s, head, (c) =>
      connect(
        c,
        process.env.ORIGIN ? req.headers["x-real-ip"] : s.remoteAddress,
      ),
    );
  });
  function send(c, m) {
    if (c.bufferedAmount > 512000) return c.terminate();
    if (c.readyState === 1) c.send(JSON.stringify(m));
  }
  function broadcast(r, m, except) {
    for (const c of r.clients)
      if (
        c !== except &&
        (!m.timed || c.timedMessages) &&
        (!m.timedMask || c.timedMask)
      )
        send(c, m);
  }
  function clock(r, at = now()) {
    return {
      now: at,
      minutes: r.minutes,
      left: r.until - at,
      resetUsed: r.resetUsed,
      canReset: !r.resetUsed && r.minutes < 120,
    };
  }
  function expired(r, at = now()) {
    return at >= Math.min(r.until, r.empty);
  }
  function end(r) {
    rooms.delete(r.id);
    r.dead = true;
    for (const c of r.clients) c.close(4000);
    r.clients.clear();
    r.departures.clear();
    r.password?.digest.fill(0);
  }
  function rotate(r) {
    r.rev = id();
    if (!r.clients.size) {
      r.empty = now() + 60000;
      return;
    }
    r.empty = Infinity;
    for (const c of r.clients) c.packaged = false;
    broadcast(r, {
      t: "roster",
      rev: r.rev,
      ids: [...r.clients].map((c) => c.id),
    });
  }
  function purgeDeparture(r, token, memberId) {
    r.departures.delete(token);
    broadcast(r, { t: "purge", id: memberId });
  }
  function expireDepartures(r, at) {
    for (const [token, member] of r.departures)
      if (at >= member.until) purgeDeparture(r, token, member.id);
  }
  async function admit(c, ip, m) {
    if (typeof m.proof !== "string" || !/^[a-f0-9]{64}$/.test(m.proof))
      return c.close(4003);
    const { mode = "standard" } = m;
    if (mode !== "standard" && mode !== "pqc") return c.close(4003);

    let room;
    let active;
    let returning;
    if (m.t === "create") {
      const { minutes = 120, password = "" } = m;
      if (
        ![5, 15, 30, 60, 120].includes(minutes) ||
        (password !== "" && !validPassword(password))
      )
        return c.close(4003);
      if (password && passwordJobs >= maxPasswordJobs) return c.close(4013);
      let limit = limits.get(ip);
      if (!limit || limit.until <= now())
        limits.set(ip, (limit = { count: 0, until: now() + 60000 }));
      if (++limit.count > 5 || rooms.size >= 1000) return c.close(4008);

      let verifier;
      if (password) {
        const salt = randomBytes(16);
        const digest = await derivePassword(password, salt);
        if (c.readyState !== 1 || rooms.size >= 1000) {
          digest.fill(0);
          return c.close(4008);
        }
        verifier = { salt, digest };
      }
      room = {
        id: id(),
        proof: m.proof,
        clients: new Set(),
        departures: new Map(),
        minutes,
        mode,
        password: verifier,
        resetUsed: false,
        until: now() + minutes * 60000,
        empty: Infinity,
      };
      rooms.set(room.id, room);
    } else if (m.t === "join") {
      room = rooms.get(m.room);
      if (!room || expired(room) || room.proof !== m.proof)
        return c.close(4000);
      if (room.mode !== mode) return c.close(4003);
      expireDepartures(room, now());
      if (typeof m.resume === "string") {
        active = [...room.clients].find((member) => member.resume === m.resume);
        returning = room.departures.get(m.resume);
      }
      if (room.password && !active && !returning) {
        if (!validPassword(m.password)) return c.close(4005);
        if (passwordJobs >= maxPasswordJobs) return c.close(4013);
        if (!room.attempts || room.attempts.until <= now())
          room.attempts = { count: 0, until: now() + roomAttemptWindow };
        const attempts = room.attempts;
        if (attempts.count >= maxRoomAttempts) return c.close(4013);
        attempts.count++;
        const digest = await derivePassword(m.password, room.password.salt);
        const matches = timingSafeEqual(digest, room.password.digest);
        digest.fill(0);
        if (c.readyState !== 1) return;
        if (room.dead || expired(room)) return c.close(4000);
        if (!matches) return c.close(4005);
        attempts.count--;
      }
      if (room.clients.size >= 20 && !active) return c.close(4008);
    } else {
      return c.close(4000);
    }

    if (active) {
      room.clients.delete(active);
      active.terminate();
    }
    if (returning) room.departures.delete(m.resume);
    c.id = (active || returning)?.id ?? c.id;
    c.resume = active || returning ? m.resume : id();
    room.clients.add(c);
    c.joined = true;
    c.timedMessages = m.timedMessages === true;
    c.timedMask = m.timedMask === true;
    send(c, {
      t: "in",
      id: c.id,
      room: room.id,
      mode: room.mode,
      resume: c.resume,
      retained: [
        ...[...room.clients].map((member) => member.id),
        ...[...room.departures.values()].map((member) => member.id),
      ],
      ...clock(room),
    });
    rotate(room);
    return room;
  }
  function connect(c, ip) {
    let r,
      start = now(),
      counter = 0,
      admitting = false;
    c.last = now();
    c.id = id();
    c.on("error", () => c.terminate());
    c.on("close", (code) => {
      if (!r || r.dead || !r.clients.delete(c)) return;
      if (code === 4001 || code === 1001) {
        purgeDeparture(r, c.resume, c.id);
      } else {
        const at = now();
        expireDepartures(r, at);
        if (r.departures.size >= maxDepartures) {
          const [token, member] = r.departures.entries().next().value;
          purgeDeparture(r, token, member.id);
        }
        r.departures.set(c.resume, { id: c.id, until: at + reconnectGraceMs });
      }
      rotate(r);
    });
    c.on("message", async (raw, binary) => {
      if (c.readyState !== 1) return;
      if (now() - start >= 1000) {
        start = now();
        counter = 0;
      }
      if (binary || ++counter > 25) return c.close(4003);
      let m;
      try {
        m = JSON.parse(raw);
      } catch {
        return c.close(4003);
      }
      if (!m || typeof m.t !== "string") return c.close(4003);
      const pqcWelcome = r?.mode === "pqc" && m.t === "welcome";
      if (raw.length > 65536 && !pqcWelcome) return c.close(4003);
      c.last = now();
      if (!r) {
        if (admitting) return;
        admitting = true;
        try {
          r = await admit(c, ip, m);
        } catch {
          c.close(4013);
        }
        return;
      }
      if (r.dead || !r.clients.has(c)) return;
      const at = now();
      if (expired(r, at) || m.t === "destroy") return end(r);
      if (m.t === "reset") {
        if (!clock(r, at).canReset)
          return send(c, { t: "pong", ...clock(r, at) });
        r.resetUsed = true;
        r.until = at + r.minutes * 60000;
        return broadcast(r, { t: "reset", ...clock(r, at) });
      }
      if (m.t === "ping") return send(c, { t: "pong", ...clock(r, at) });
      if (m.rev !== r.rev) return;
      if (
        m.t === "data" &&
        Number.isSafeInteger(m.seq) &&
        c.packaged &&
        typeof m.body === "string" &&
        m.body.length <= 60000
      )
        send(c, { t: "ack", seq: m.seq, sentAt: at });
      if (
        !["package", "welcome", "data"].includes(m.t) ||
        typeof m.body !== "string" ||
        m.body.length > (pqcWelcome ? 90000 : 60000)
      )
        return c.close(4003);
      if (m.t === "package") {
        if (
          c.packaged ||
          m.body.length > 4096 ||
          typeof m.tag !== "string" ||
          m.tag.length !== 44
        )
          return c.close(4003);
        c.packaged = true;
      } else if (
        !c.packaged ||
        (m.t === "welcome" && r.clients.values().next().value !== c)
      )
        return c.close(4003);
      broadcast(
        r,
        {
          t: m.t,
          rev: r.rev,
          from: c.id,
          body: m.body,
          sentAt: m.t === "data" ? at : undefined,
          timed: m.t === "data" && m.timed === true ? true : undefined,
          timedMask: m.t === "data" && m.timedMask === true ? true : undefined,
          tag: m.t === "package" ? m.tag : undefined,
        },
        c,
      );
    });
  }
  const tick = setInterval(() => {
    const at = now();
    for (const r of rooms.values()) {
      if (expired(r, at)) end(r);
      else expireDepartures(r, at);
    }
    for (const c of wss.clients)
      if (now() - c.last > (c.joined ? 30000 : 8000)) c.terminate();
    for (const [ip, l] of limits) if (now() >= l.until) limits.delete(ip);
  }, 500);
  server.on("close", () => clearInterval(tick));
  return server.listen(port);
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) serve();
