# SAP Pool Backend

Cloudflare Worker + D1 backend for a global Super Auto Pets ghost-team pool, with a GitHub Pages mirror for VRChat-trusted reads.

- Upload (requires Allow Untrusted URLs in VRChat): https://sap-pool.yukityane.workers.dev
- Read mirror: https://yuki-tyan-e.github.io/sap-pool-backend/pool/round-01.txt

## Commands

```powershell
npm install --ignore-scripts
npm run deploy
node tools/send-test.mjs https://sap-pool.yukityane.workers.dev
```

Local D1 setup:

```powershell
npx wrangler d1 execute sap-pool-db --local --file=./schema.sql
npm run dev
node tools/send-test.mjs http://127.0.0.1:8787
```

Secrets: `IP_SALT` is set with `wrangler secret put IP_SALT`; put `IP_SALT=...` in `.dev.vars` for local dev.
