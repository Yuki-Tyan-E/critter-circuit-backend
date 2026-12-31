// 用法: node tools/send-test.mjs http://127.0.0.1:8787
// 如系统通过代理上网，可设置 HTTPS_PROXY=http://127.0.0.1:7897
import { ProxyAgent, fetch as undiciFetch } from "undici";

const base = process.argv[2] || "http://127.0.0.1:8787";
const dispatcher = process.env.HTTPS_PROXY ? new ProxyAgent(process.env.HTTPS_PROXY) : undefined;

// V1 internal sample snapshot (wide fields): 5 units, round 1, 0 wins before the first battle
const snapshot = {
  version: 1,
  balance: 1,
  pack: 1,
  round: 1,
  wins: 0,
  units: [
    { animalId: 1, attack: 2, health: 3, itemId: 0, star: 1 },
    { animalId: 2, attack: 1, health: 2, itemId: 1, star: 1 },
    { animalId: 3, attack: 3, health: 2, itemId: 0, star: 2 },
    { animalId: 4, attack: 2, health: 4, itemId: 2, star: 1 },
    { animalId: 5, attack: 1, health: 1, itemId: 0, star: 1 },
  ],
};

const bits = [];
function writeBits(value, count) {
  for (let i = count - 1; i >= 0; i--) bits.push((value >> i) & 1);
}

writeBits(snapshot.version, 4);
writeBits(snapshot.balance, 4);
writeBits(snapshot.pack, 6);
writeBits(snapshot.round, 5);
writeBits(snapshot.wins, 4);
writeBits(snapshot.units.length, 3);
for (const u of snapshot.units) {
  writeBits(u.animalId, 10);
  writeBits(u.attack, 8);
  writeBits(u.health, 8);
  writeBits(u.itemId, 8);
  writeBits(u.star, 2);
}
while (bits.length % 8) bits.push(0);

const payload = new Uint8Array(bits.length / 8);
for (let i = 0; i < payload.length; i++) {
  let b = 0;
  for (let j = 0; j < 8; j++) b = (b << 1) | bits[i * 8 + j];
  payload[i] = b;
}

const frame = new Uint8Array(2 + payload.length + 2);
frame[0] = (payload.length >> 8) & 255;
frame[1] = payload.length & 255;
frame.set(payload, 2);

let sum = 0;
for (const b of payload) sum = (sum + b) & 0xffff;
frame[2 + payload.length] = (sum >> 8) & 255;
frame[3 + payload.length] = sum & 255;

let frameBits = "";
for (const b of frame) frameBits += b.toString(2).padStart(8, "0");
while (frameBits.length % 10) frameBits += "0";
const symbols = [];
for (let i = 0; i < frameBits.length; i += 10) {
  symbols.push(parseInt(frameBits.slice(i, i + 10), 2));
}

console.log("payload_bytes=" + payload.length + " symbols=" + symbols.length);
console.log("payload_hex=" + Array.from(payload, b => b.toString(16).padStart(2, "0")).join(""));

async function call(path) {
  const res = await undiciFetch(base + path, dispatcher ? { dispatcher } : undefined);
  const body = await res.text();
  console.log(path, res.status, body.trim());
  if (!res.ok) process.exit(1);
}

const slot = process.env.POOL_SLOT || "0";
await call("/b/" + slot);
for (const sym of symbols) {
  await call("/s/" + slot + "/" + sym);
}
await call("/e/" + slot);
