// 用法: node tools/send-test.mjs http://127.0.0.1:8787
// 如系统通过代理上网，可设置 HTTPS_PROXY=http://127.0.0.1:7897
import { ProxyAgent, fetch as undiciFetch } from "undici";

const base = process.argv[2] || "http://127.0.0.1:8787";
const dispatcher = process.env.HTTPS_PROXY ? new ProxyAgent(process.env.HTTPS_PROXY) : undefined;

// 占位载荷：balance=1, round=1；真实接入时替换成紧凑队伍二进制
const payload = Uint8Array.from([1, 1]);

const frame = new Uint8Array(2 + payload.length + 2);
frame[0] = (payload.length >> 8) & 255;
frame[1] = payload.length & 255;
frame.set(payload, 2);

let sum = 0;
for (const b of payload) sum = (sum + b) & 0xffff;
frame[2 + payload.length] = (sum >> 8) & 255;
frame[3 + payload.length] = sum & 255;

let bits = "";
for (const b of frame) bits += b.toString(2).padStart(8, "0");
while (bits.length % 10) bits += "0";

async function call(path) {
  const res = await undiciFetch(base + path, dispatcher ? { dispatcher } : undefined);
  const body = await res.text();
  console.log(path, res.status, body.trim());
  if (!res.ok) process.exit(1);
}

await call("/b");
for (let i = 0; i < bits.length; i += 10) {
  await call("/s/" + parseInt(bits.slice(i, i + 10), 2));
}
await call("/e");
