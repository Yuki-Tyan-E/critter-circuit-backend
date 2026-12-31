const MAX_SYMBOLS = 200;
const STREAM_TTL_MS = 120000;
const MAX_EXPORT_CHARS = 6800;
const MAX_SLOT = 15;
const FORMAT_VERSION = 1; // current wire format, stamped by the server
const BALANCE_VERSION = 1; // current ruleset, stamped by the server

export default {
  async fetch(request, env) {
    if (request.method !== "GET") return text("GET only", 405);

    const url = new URL(request.url);
    const path = url.pathname;

    const ip = request.headers.get("CF-Connecting-IP") || "0.0.0.0";
    const day = new Date().toISOString().slice(0, 10);

    if (path === "/health") {
      const r = await env.DB.prepare("SELECT COUNT(*) AS n FROM teams").first();
      return text(`ok teams=${r.n}`);
    }

    const mb = path.match(/^\/b\/(\d+)$/);
    if (mb) {
      const slot = Number(mb[1]);
      if (!Number.isInteger(slot) || slot < 0 || slot > MAX_SLOT) return text("bad slot", 400);
      const key = await streamKey(env, ip, day, slot);
      const now = Date.now();
      await env.DB.prepare(
        "INSERT INTO streams (key, buffer, symbols, created_at, updated_at) VALUES (?, '', 0, ?, ?) " +
        "ON CONFLICT(key) DO UPDATE SET buffer='', symbols=0, created_at=excluded.created_at, updated_at=excluded.updated_at"
      ).bind(key, now, now).run();
      return text("ok");
    }

    const ms = path.match(/^\/s\/(\d+)\/(\d+)$/);
    if (ms) {
      const slot = Number(ms[1]);
      const sym = Number(ms[2]);
      if (!Number.isInteger(slot) || slot < 0 || slot > MAX_SLOT) return text("bad slot", 400);
      if (!Number.isInteger(sym) || sym < 0 || sym > 1023) return text("bad symbol", 400);

      const key = await streamKey(env, ip, day, slot);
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

    const me = path.match(/^\/e\/(\d+)$/);
    if (me) {
      const slot = Number(me[1]);
      if (!Number.isInteger(slot) || slot < 0 || slot > MAX_SLOT) return text("bad slot", 400);
      const key = await streamKey(env, ip, day, slot);
      const st = await env.DB.prepare(
        "SELECT buffer FROM streams WHERE key = ? AND updated_at > ?"
      ).bind(key, Date.now() - STREAM_TTL_MS).first();
      if (!st) return text("no stream", 409);

      await env.DB.prepare("DELETE FROM streams WHERE key = ?").bind(key).run();

      try {
        const payload = decodeFrame(st.buffer);
        const meta = parseSnapshot(payload);
        const res = await env.DB.prepare(
          "INSERT INTO teams (format_version, balance, pack, round, wins, payload_hex, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
        ).bind(FORMAT_VERSION, BALANCE_VERSION, meta.pack, meta.round, meta.wins, bytesToHex(payload), Date.now()).run();
        return text(`ok id=${res.meta.last_row_id}`);
      } catch (e) {
        return text(`bad snapshot: ${e.message}`, 400);
      }
    }

    const mx = path.match(/^\/export\/(\d+)\/(\d+)$/);
    if (mx) {
      const pack = Number(mx[1]);
      const round = Number(mx[2]);
      if (!Number.isInteger(pack) || pack < 0 || pack > 63) return text("bad pack", 400);
      const { results } = await env.DB.prepare(
        "SELECT payload_hex FROM teams WHERE pack = ? AND round = ? ORDER BY id DESC LIMIT 512"
      ).bind(pack, round).all();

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

function streamKey(env, ip, day, slot) {
  return sha256(`${env.IP_SALT || "dev-salt"}|${day}|${ip}|${slot}`);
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

class BitReader {
  constructor(bytes) {
    this.bytes = bytes;
    this.pos = 0;
  }

  read(count) {
    let value = 0;
    for (let i = 0; i < count; i++) {
      const byteIndex = this.pos >> 3;
      if (byteIndex >= this.bytes.length) throw new Error("payload too short");
      const bit = (this.bytes[byteIndex] >> (7 - (this.pos & 7))) & 1;
      value = (value << 1) | bit;
      this.pos++;
    }
    return value;
  }
}

function parseSnapshot(payload) {
  if (payload.length < 3) throw new Error("payload too short");
  const r = new BitReader(payload);
  const pack = r.read(5);
  const round = r.read(5);
  const wins = r.read(4);
  const unitCount = r.read(3);

  if (round < 1 || round > 31) throw new Error("round range");
  if (wins >= round || wins > 7) throw new Error("wins range");
  if (unitCount < 1 || unitCount > 5) throw new Error("unitCount range");

  const units = [];
  for (let i = 0; i < unitCount; i++) {
    const animalId = r.read(10);
    const attack = r.read(8);
    const health = r.read(8);
    const itemId = r.read(9);
    const star = r.read(2);
    if (animalId < 1 || animalId > 1023) throw new Error("animalId range");
    if (health < 1) throw new Error("health range");
    if (star < 1 || star > 3) throw new Error("star range");
    units.push({ animalId, attack, health, itemId, star });
  }

  const expectedBits = 17 + 37 * unitCount;
  const expectedBytes = Math.ceil(expectedBits / 8);
  if (payload.length !== expectedBytes) throw new Error("payload length");
  while (r.pos < expectedBytes * 8) {
    if (r.read(1) !== 0) throw new Error("padding");
  }

  return { pack, round, wins, units };
}
