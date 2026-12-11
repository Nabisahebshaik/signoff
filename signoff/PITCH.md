# SignOff — 5-minute pitch script

Target length: **4:40**, which leaves a buffer. Speak at about 150 words a minute. Text in [brackets] is what's on screen.

---

## 1 · Who I am — 45 sec  *(fill in with your real details)*
[Face to camera]

> "Hi, I'm **[Name]**, founder of SignOff. I'm a **[final-year B.Tech CSE student at X]**. I've built **[2–3 real things: an internship project, a product with users, a hackathon win]**. I care about one thing: shipping small software that real people pay for. The idea for SignOff came from **[a real story, e.g. 'watching my friend, a freelance designer, lose a ₹40,000 client because his quote sat in a WhatsApp PDF for a week']**."

## 2 · My best work — 30 sec  *(numbers or proof only)*
[Show a screenshot, a GitHub repo, a live link or a certificate]

> "My best work: **[project]**. **[One number: 2,000 users / cut load time from 4s to 0.8s / ranked 3rd of 400 teams / ₹X saved]**. Here's the proof **[point at the screen]**."

Pick ONE item. One sharp number beats three vague ones.

## 3 · Why this business will win — 1 min
[Simple slide: Freelancer → Claude → SignOff → Client]

> "**Who:** India has about **15 million freelancers**, plus hundreds of thousands of small agencies: designers, developers, marketers, consultants. Each one sends proposals every month, and each proposal is money waiting to happen.
>
> **Problem:** today they write a proposal in Google Docs, export a PDF and send it on WhatsApp. Then they wait. They don't know if the client opened it, the GST maths is often wrong, and 'OK, go ahead' on chat isn't a real acceptance.
>
> **Why not just Claude?** Claude writes a great proposal, but the proposal lives in a chat window. Claude can't give your client a link, can't tell you the client opened it at 11pm, can't collect a signature, and won't remember your rates next month. SignOff does all of that. It also makes Claude *better*: Claude reads your past prices from SignOff, so every quote stays consistent, and it can check your whole pipeline and write the follow-ups.
>
> **Why we win on cost:** PandaDoc and Proposify charge **$19–49 per user** because they run their own AI and enterprise features. We run **no AI at all**. The customer's own Claude does the writing, so we can charge an Indian-friendly ₹799 and still keep a 95%+ margin."

## 4 · Demo — 2 min
[Screen recording. Do one dry run first. Have the app open and already logged in.]

| Time | Do | Say |
|---|---|---|
| 0:00 | Show SignOff dashboard (the demo proposal is visible) | "This is SignOff. Pipeline, win rate, every proposal and whether the client has opened it." |
| 0:10 | Switch to claude.ai, SignOff connector on. Paste the prompt below. | "I'll ask my own Claude." |
| 0:20 | Claude calls `get_business_profile`, then `create_proposal` | "Claude first pulls my business profile and past rates from SignOff, then writes the proposal and saves it as a draft. Claude did the writing; my app did the saving and the maths." |
| 0:50 | Click the edit link Claude gives | "It's in my app now." |
| 1:00 | Change one price (e.g. 60000 → 55000). The total updates live. Fix a word in the intro. | "I'm the human in the loop. I drop the price, and GST and the total recalculate. Claude can never send to a client; only I can." |
| 1:20 | Click **Publish**, then open the client link in an incognito window | "Here's what my client sees. No login, works on a phone." |
| 1:35 | Type a name, tick the box, click **Accept & sign** | "The client accepts and signs." |
| 1:45 | Back in the editor: Accepted, views and activity timeline | "I see exactly when it was viewed and accepted, and the proposal is now locked." |
| 1:52 | In Claude: "Which SignOff proposals are still waiting?" | "And Claude can check my pipeline any time to write follow-ups." |

**Demo prompt (copy-paste):**
> Using SignOff, write a proposal for Sharma Dental Clinic (contact: Dr. Priya Sharma). They need a 5-page mobile-friendly website with online appointment booking. 3 weeks. Use my usual rates where they fit; booking integration is ₹25,000. Add 18% GST, valid for 21 days. Warm, confident tone, short.

## 5 · The money — 45 sec
[One slide with the numbers below]

> "**Cost to run:** zero AI cost. Hosting is about **₹3–5 per customer per month** at 1,000 customers, on roughly $50 a month of servers and database. Payments take about 2%. Gross margin is **above 95%**.
>
> **Price:** free for 3 proposals a month. **Pro at ₹799 a month**, **Studio at ₹2,499** for 5 seats.
>
> **First 100 customers:** first, I personally onboard 30 freelancers from my own network and college alumni, and sit with each one while they send their next real proposal. Second, built-in growth: every free proposal says 'Sent with SignOff', and it lands in front of a business owner who also hires freelancers. Third, I'll launch in Indian freelancer and designer communities, Claude/MCP connector directories and Product Hunt. 1,000 sign-ups at a 10% conversion rate gives us 100 paying customers.
>
> **Year 1:** about 600 paying users, about **₹4.8 lakh MRR**. **Year 3:** we add deposits paid on acceptance, so the client pays the 50% advance right on the proposal page and we earn a small fee on that money. With agency teams on top, that's about 6,000 paying accounts and roughly **₹60 lakh MRR**. Proposals become the front door to getting paid. Thank you."

---

### Recording checklist
- [ ] App deployed and awake (open `/health` 2 minutes before recording)
- [ ] Logged in as the demo user; connector already added in Claude and tested once
- [ ] Browser zoomed to 125%, notifications off, one clean incognito window ready
- [ ] Record with Loom or OBS. Keep it under 5:00 (aim for 4:40). Upload as unlisted.

### Submission form
1. **Video:** `<Loom/YouTube unlisted link>`
2. **Live app:** `https://<your-app>.onrender.com`, test login `demo@signoff.app` / `demo1234`
3. **MCP link:** `https://<your-app>.onrender.com/mcp/<key>`. Log in as the demo user, open **Connect Claude** and copy it. Steps: claude.ai → Settings → Connectors → Add custom connector → paste → enable SignOff in a chat → ask "Using SignOff, write a proposal for …"
