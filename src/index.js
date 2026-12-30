const MAX_SYMBOLS = 200;
const STREAM_TTL_MS = 120000;
const MAX_EXPORT_CHARS = 6800;

export default {
  async fetch(request, env) {
    if (request.method !== "GET") return text("GET only", 405);

    const url = new URL(request.url);
    const path = url.pathname;

    const ip = request.headers.get("CF-Connecting-IP") || "0.0.0.0";
    const day = new Date().toISOString().slice(0, 10);
    const key = await sha256(`${env.IP_SALT || "dev-salt"}|${day}|${ip}`);

    if (path === "/health") {
      const r = await env.DB.prepare("SELECT COUNT(*) AS n FROM teams").first();
      return text(`ok teams=${r.n}`);
    }

    if (path === "/b") {
      const now = Date.now();
      await env.DB.prepare(
        "INSERT INTO streams (key, buffer, symbols, created_at, updated_at) VALUES (?, '', 0, ?, ?) " +
        "ON CONFLICT(key) DO UPDATE SET buffer='', symbols=0, created_at=excluded.created_at, updated_at=excluded.updated_at"
      ).bind(key, now, now).run();
      return text("ok");
    }

    const ms = path.match(/^\/s\/(\d+)$/);
    if (ms) {
      const sym = Number(ms[1]);
      if (!Number.isInteger(sym) || sym < 0 || sym > 1023) return text("bad symbol", 400);

      const now = Date.now();
      const st = await env.DB.prepare(
        "SELECT symbols FROM streams WHERE key = ? AND updated_at > ?"
      ).bind(key, now - STREAM_TTL_MS).first();
      if (!st) return text("no stream", 409);
      if (st.symbols >= MAX_SYMBOLS) return text("too long", 413);

      await env.DB.prepare(
        "UPDATE streams SET buffer = buffer || ?, symbols = symbols + 1, updated_at = ? WHERE key = ?"
      ).bind(sym.toString(2).padStart(10, "0"), now, key).run();
      return text("ok");
    }

    if (path === "/e") {
      const st = await env.DB.prepare(
        "SELECT buffer FROM streams WHERE key = ? AND updated_at > ?"
      ).bind(key, Date.now() - STREAM_TTL_MS).first();
      if (!st) return text("no stream", 409);

      await env.DB.prepare("DELETE FROM streams WHERE key = ?").bind(key).run();

      try {
        const payload = decodeFrame(st.buffer);
        const meta = readMeta(payload);
        const res = await env.DB.prepare(
          "INSERT INTO teams (balance, round, payload_hex, created_at) VALUES (?, ?, ?, ?)"
        ).bind(meta.balance, meta.round, bytesToHex(payload), Date.now()).run();
        return text(`ok id=${res.meta.last_row_id}`);
      } catch (e) {
        return text(`bad frame: ${e.message}`, 400);
      }
    }

    const mx = path.match(/^\/export\/(\d+)$/);
    if (mx) {
      const round = Number(mx[1]);
      const { results } = await env.DB.prepare(
        "SELECT payload_hex FROM teams WHERE round = ? ORDER BY id DESC LIMIT 512"
      ).bind(round).all();

      let out = "";
      for (const row of results) {
        const line = row.payload_hex + "\n";
        if (out.length + line.length > MAX_EXPORT_CHARS) break;
        out += line;
      }
      return new Response(out, {
        headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" }
      });
    }

    return text("not found", 404);
  }
};

function text(body, status = 200) {
  return new Response(body, {
    status,
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" }
  });
}

async function sha256(s) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d), b => b.toString(16).padStart(2, "0")).join("");
}

function bytesToHex(bytes) {
  return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
}

function decodeFrame(bits) {
  if (!bits || bits.length % 10 !== 0) throw new Error("symbol length");
  const totalBits = bits.length;
  const len = parseInt(bits.slice(0, 16), 2);
  if (len < 0 || len > 246) throw new Error("payload length");

  const needBits = (2 + len + 2) * 8;
  if (totalBits !== Math.ceil(needBits / 10) * 10) throw new Error("symbol count");
  if (bits.slice(needBits).includes("1")) throw new Error("padding");

  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    out[i] = parseInt(bits.slice(16 + i * 8, 24 + i * 8), 2);
  }

  const sum = parseInt(bits.slice(16 + len * 8, 32 + len * 8), 2);
  let check = 0;
  for (const b of out) check = (check + b) & 0xffff;
  if (check !== sum) throw new Error("checksum");

  return out;
}

function readMeta(payload) {
  if (payload.length < 2) throw new Error("payload too short");
  const balance = payload[0];
  const round = payload[1];
  if (round < 1 || round > 30) throw new Error("round range");
  return { balance, round };
}
