# Critter Circuit Backend

Cloudflare Worker + D1 backend for a global ghost-team pool, with a GitHub Pages mirror for VRChat-trusted reads.

- Upload (requires Allow Untrusted URLs in VRChat): https://critter-circuit.yukityane.workers.dev
- Read mirror (official pack 1 = pack 2, round 1): https://yuki-tyan-e.github.io/critter-circuit-backend/pool/pack-02/round-01.txt

## Commands

```powershell
npm install --ignore-scripts
npm run deploy
node tools/send-test.mjs https://critter-circuit.yukityane.workers.dev
```

Local D1 setup:

```powershell
npx wrangler d1 execute critter-circuit-db --local --file=./schema.sql
npm run dev
node tools/send-test.mjs http://127.0.0.1:8787
```

Snapshot format V1 is documented in `FORMAT.md` (5 units, 35 bits per unit, 15-bit header with pack, round and wins; pack 0/1 are custom balanced/unbalanced, official packs start at 2 (up to 14 official packs); format/balance versions are stamped by the Worker). `tools/send-test.mjs` sends a 5-unit sample snapshot encoded with that format.

Secrets: `IP_SALT` is set with `wrangler secret put IP_SALT`; put `IP_SALT=...` in `.dev.vars` for local dev.
