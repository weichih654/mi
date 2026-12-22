import { WebSocketServer } from "ws";
import http from "node:http";
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";
const id = () => randomBytes(16).toString("hex");
export function serve(port = 8080, now = Date.now) {
  const rooms = new Map(),
    limits = new Map();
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
  const wss = new WebSocketServer({ noServer: true, maxPayload: 65536 });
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
    for (const c of r.clients) if (c !== except) send(c, m);
  }
  function clock(r, at = now()) {
    return {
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
  function connect(c, ip) {
    let r,
      start = now(),
      counter = 0;
    c.last = now();
    c.id = id();
    c.on("error", () => c.terminate());
    c.on("close", () => {
      if (r && !r.dead && r.clients.delete(c)) rotate(r);
    });
    c.on("message", (raw, binary) => {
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
      c.last = now();
      if (!r) {
        if (typeof m.proof !== "string" || !/^[a-f0-9]{64}$/.test(m.proof))
          return c.close(4003);
        if (m.t === "create") {
          const { minutes = 120 } = m;
          if (![5, 15, 30, 60, 120].includes(minutes)) return c.close(4003);
          let limit = limits.get(ip);
          if (!limit || limit.until <= now())
            limits.set(ip, (limit = { count: 0, until: now() + 60000 }));
          if (++limit.count > 5 || rooms.size >= 1000) return c.close(4008);
          r = {
            id: id(),
            proof: m.proof,
            clients: new Set(),
            minutes,
            resetUsed: false,
            until: now() + minutes * 60000,
            empty: Infinity,
          };
          rooms.set(r.id, r);
        } else if (m.t === "join") r = rooms.get(m.room);
        if (!r || expired(r) || r.proof !== m.proof) return c.close(4000);
        if (r.clients.size >= 20) return c.close(4008);
        r.clients.add(c);
        c.joined = true;
        send(c, { t: "in", id: c.id, room: r.id, ...clock(r) });
        return rotate(r);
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
        send(c, { t: "ack", seq: m.seq });
      if (
        !["package", "welcome", "data"].includes(m.t) ||
        typeof m.body !== "string" ||
        m.body.length > 60000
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
          tag: m.t === "package" ? m.tag : undefined,
        },
        c,
      );
    });
  }
  const tick = setInterval(() => {
    for (const r of rooms.values()) if (expired(r)) end(r);
    for (const c of wss.clients)
      if (now() - c.last > (c.joined ? 30000 : 8000)) c.terminate();
    for (const [ip, l] of limits) if (now() >= l.until) limits.delete(ip);
  }, 500);
  server.on("close", () => clearInterval(tick));
  return server.listen(port);
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) serve();
