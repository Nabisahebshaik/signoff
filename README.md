# SignOff — proposals your own Claude writes, and your clients sign

Freelancers and small agencies ask Claude for a client proposal. SignOff saves it, checks the maths, hosts a client link, records who opened it and when, and records the client's typed-name acceptance. Later, Claude can ask SignOff which clients haven't opened their proposal yet, and draft the follow-ups.

**No AI runs inside SignOff.** There are no OpenAI or Anthropic keys and no AI SDKs. The writing is done by the customer's own Claude plan through MCP. SignOff only pays for hosting.

```
You → Claude: "Write a proposal for Acme Foods, website redesign, ₹1.5L, 18% GST"
Claude → SignOff (MCP create_proposal) → draft saved, totals calculated
You → SignOff editor: change a price, press Publish → client link
Client → link: reads, clicks "Accept & sign" → you see views + acceptance
You → Claude: "Who hasn't opened their proposal?" → list_proposals → follow-up emails
```

## What's in it

| Part | File |
|---|---|
| MCP connector (5 tools, stateless Streamable HTTP, per-user secret URL) | `src/mcp.js` |
| Proposals, money maths, status flow, price book | `src/proposals.js` |
| Web app: sign up/log in, dashboard, editor, settings, client page | `src/server.js`, `src/views.js`, `public/` |
| Storage: Postgres in production, SQLite locally | `src/db.js` |
| End-to-end test (a real MCP client → app → edit → client accepts) | `test/e2e.mjs` |

MCP tools: `get_business_profile`, `create_proposal`, `update_proposal`, `list_proposals`, `get_proposal`.
Claude **cannot publish**. A person always reviews a proposal before a client sees it. Accepted or declined proposals are locked.

## Run locally

```bash
npm install
DEMO_EMAIL=demo@signoff.app DEMO_PASSWORD=demo1234 npm start   # http://localhost:3000
npm test                                                       # in a second terminal
```

## Deploy (about 5 minutes, free)

**Render (recommended)**
1. Push this folder to a GitHub repo.
2. On render.com: **New + → Blueprint**, then pick the repo.
3. When asked for `DATABASE_URL`, paste the **Internal Database URL** of a Render Postgres (or a free Neon URL). SignOff keeps its tables in its own `signoff` schema, so it can share a database you already have.
4. Open `https://<your-app>.onrender.com` and log in with `demo@signoff.app` / `demo1234`.

Free Render services sleep after 15 minutes idle, and the first request then takes about 50 seconds. That can time out a Claude connector call. While reviewers are testing, either upgrade the service to Starter ($7/month) or keep it awake with a free uptime pinger that hits `/health` every 10 minutes.

**Railway / Fly / any Node host:** set `DATABASE_URL` (Postgres, e.g. a free Neon database), `SESSION_SECRET`, `DEMO_EMAIL` and `DEMO_PASSWORD`, then run `npm start`.

## Connect to Claude

1. Log in to SignOff and open **Connect Claude**. Copy your private connector URL (`https://<app>/mcp/<key>`).
2. In claude.ai, go to **Settings → Connectors → Add custom connector**. Name it **SignOff**, paste the URL and click **Add**.
3. In a new chat, turn on SignOff in the tools menu and ask:
   > Using SignOff, write a proposal for Acme Foods for a 5-page website redesign, 6 weeks, ₹1,50,000 with 18% GST, valid for 30 days.
4. Open the link Claude returns. Edit anything, press **Publish**, then open the client link in a private window and accept it.
5. Back in Claude, ask: *"Check SignOff: which proposals are still waiting, and has Acme accepted?"*

## Security notes
- Passwords are hashed with scrypt. Sessions use HMAC-signed, HttpOnly, SameSite cookies.
- Everything from Claude or users is HTML-escaped. The client view only runs a small bold/bullets formatter.
- Each connector URL holds a 192-bit random key that can be reset from the Connect page. Client links use separate 144-bit random tokens, and drafts are never public.
- The money maths runs on the server, so Claude can't get a total wrong.
