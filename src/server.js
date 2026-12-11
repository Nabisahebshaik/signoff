import express from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from './db.js';
import { Proposals, id, now, CURRENCIES } from './proposals.js';
import { mountMcp } from './mcp.js';
import * as V from './views.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const db = await openDb();
const proposals = new Proposals(db);
const app = express();
app.set('trust proxy', true);
app.disable('x-powered-by');

const SECRET = process.env.SESSION_SECRET || 'dev-only-secret-change-me';
const baseUrlOf = (req) => process.env.PUBLIC_URL?.replace(/\/$/, '') || `${req.protocol}://${req.get('host')}`;

// ---------- auth helpers ----------
const hashPw = (pw) => { const salt = crypto.randomBytes(16).toString('hex'); return `${salt}:${crypto.scryptSync(pw, salt, 64).toString('hex')}`; };
const checkPw = (pw, stored) => {
  const [salt, hash] = stored.split(':');
  const a = Buffer.from(hash, 'hex'), b = crypto.scryptSync(pw, salt, 64);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};
const sign = (v) => `${v}.${crypto.createHmac('sha256', SECRET).update(v).digest('base64url')}`;
const unsign = (s) => { const i = s.lastIndexOf('.'); const v = s.slice(0, i); return i > 0 && sign(v) === s ? v : null; };
const cookies = (req) => Object.fromEntries((req.headers.cookie || '').split(';').filter(Boolean).map((c) => { const i = c.indexOf('='); return [c.slice(0, i).trim(), decodeURIComponent(c.slice(i + 1))]; }));
const setSession = (req, res, userId) => res.append('Set-Cookie',
  `sid=${encodeURIComponent(sign(userId))}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 24 * 30}${req.secure ? '; Secure' : ''}`);

async function createUser({ name, email, company = '', password }) {
  const u = { id: id(8), email: email.toLowerCase().trim(), name: name.trim(), company: company.trim(), pw_hash: hashPw(password), mcp_key: id(24) };
  await db.run('INSERT INTO users (id, email, name, company, pw_hash, mcp_key, created_at) VALUES (?,?,?,?,?,?,?)',
    [u.id, u.email, u.name, u.company, u.pw_hash, u.mcp_key, now()]);
  return db.get('SELECT * FROM users WHERE id = ?', [u.id]);
}

app.use(express.static(path.join(__dirname, '../public'), { maxAge: '1h' }));
app.use('/mcp', express.json({ limit: '1mb' }));
mountMcp(app, db, proposals, baseUrlOf);
app.use(express.urlencoded({ extended: false, limit: '200kb' }));
app.use(express.json({ limit: '500kb' }));

app.use(async (req, res, next) => {
  const sid = cookies(req).sid;
  const uid = sid && unsign(sid);
  req.user = uid ? await db.get('SELECT * FROM users WHERE id = ?', [uid]) : null;
  next();
});
const auth = (req, res, next) => (req.user ? next() : res.redirect('/login'));

// ---------- pages ----------
app.get('/', (req, res) => (req.user ? res.redirect('/dashboard') : res.send(V.landing())));
app.get('/health', (req, res) => res.json({ ok: true, db: db.kind }));
app.get('/login', (req, res) => res.send(V.authPage('login')));
app.get('/signup', (req, res) => res.send(V.authPage('signup')));

app.post('/signup', async (req, res) => {
  const { name = '', email = '', company = '', password = '' } = req.body;
  if (!name.trim() || !/^\S+@\S+\.\S+$/.test(email) || password.length < 8) return res.status(400).send(V.authPage('signup', 'Please fill in your name, a valid email and a password of 8+ characters.', req.body));
  if (await db.get('SELECT id FROM users WHERE email = ?', [email.toLowerCase().trim()])) return res.status(400).send(V.authPage('signup', 'An account with this email already exists.', req.body));
  const u = await createUser({ name, email, company, password });
  setSession(req, res, u.id);
  res.redirect('/connect');
});

app.post('/login', async (req, res) => {
  const u = await db.get('SELECT * FROM users WHERE email = ?', [String(req.body.email || '').toLowerCase().trim()]);
  if (!u || !checkPw(String(req.body.password || ''), u.pw_hash)) return res.status(401).send(V.authPage('login', 'Wrong email or password.', req.body));
  setSession(req, res, u.id);
  res.redirect('/dashboard');
});
app.post('/logout', (req, res) => { res.append('Set-Cookie', 'sid=; Path=/; Max-Age=0'); res.redirect('/'); });

app.get('/dashboard', auth, async (req, res) => res.send(V.dashboard(req.user, await proposals.list(req.user.id), baseUrlOf(req))));
app.get('/connect', auth, (req, res) => res.send(V.connectPage(req.user, baseUrlOf(req))));
app.get('/settings', auth, (req, res) => res.send(V.settingsPage(req.user, req.query.saved)));
app.post('/settings', auth, async (req, res) => {
  const b = req.body;
  await db.run('UPDATE users SET name = ?, company = ?, currency = ?, default_terms = ? WHERE id = ?', [
    String(b.name || req.user.name).slice(0, 120), String(b.company || '').slice(0, 160),
    CURRENCIES.includes(b.currency) ? b.currency : req.user.currency, String(b.default_terms || '').slice(0, 8000), req.user.id]);
  res.redirect('/settings?saved=1');
});
app.post('/settings/rotate-key', auth, async (req, res) => {
  await db.run('UPDATE users SET mcp_key = ? WHERE id = ?', [id(24), req.user.id]);
  res.redirect('/connect');
});

app.post('/proposals', auth, async (req, res) => res.redirect(`/proposals/${(await proposals.create(req.user, { title: 'New proposal' })).id}`));
app.get('/proposals/:id', auth, async (req, res) => {
  const p = await proposals.get(req.user.id, req.params.id);
  if (!p) return res.status(404).send(V.notFound(req.user));
  res.send(V.editorPage(req.user, p, await proposals.events(p.id), baseUrlOf(req)));
});
app.post('/proposals/:id/duplicate', auth, async (req, res) => res.redirect(`/proposals/${(await proposals.duplicate(req.user.id, req.params.id)).id}`));
app.post('/proposals/:id/delete', auth, async (req, res) => { await proposals.remove(req.user.id, req.params.id); res.redirect('/dashboard'); });

// ---------- editor API ----------
app.put('/api/proposals/:id', auth, async (req, res) => {
  try { const p = await proposals.update(req.user.id, req.params.id, req.body, 'app'); res.json({ ok: true, totals: p.totals, currency: p.data.currency }); }
  catch (e) { res.status(400).json({ ok: false, error: e.message }); }
});
app.post('/api/proposals/:id/publish', auth, async (req, res) => {
  try { const p = await proposals.publish(req.user.id, req.params.id); res.json({ ok: true, link: `${baseUrlOf(req)}/p/${p.share_token}` }); }
  catch (e) { res.status(400).json({ ok: false, error: e.message }); }
});

// ---------- public client view ----------
async function loadPublic(req, res) {
  const p = await proposals.byToken(req.params.token);
  if (!p || p.status === 'draft') { res.status(404).send(V.notFound(null)); return null; }
  const owner = await db.get('SELECT name, company FROM users WHERE id = ?', [p.user_id]);
  return { p, owner };
}
app.get('/p/:token', async (req, res) => {
  const r = await loadPublic(req, res); if (!r) return;
  const isOwner = req.user && req.user.id === r.p.user_id;
  if (!isOwner) await proposals.recordView(r.p);
  res.send(V.publicPage(r.owner, r.p, req.query.done === 'accepted' ? 'Thank you — your acceptance has been recorded.' : req.query.done === 'declined' ? 'Thanks for letting us know.' : ''));
});
app.post('/p/:token/:action', async (req, res) => {
  if (!['accept', 'decline'].includes(req.params.action)) return res.status(404).send(V.notFound(null));
  const r = await loadPublic(req, res); if (!r) return;
  const accept = req.params.action === 'accept';
  if (accept && String(req.body.name || '').trim().length < 2) return res.redirect(`/p/${req.params.token}`);
  try { await proposals.decide(r.p, accept, { name: req.body.name, reason: req.body.reason }); } catch { /* already decided */ }
  res.redirect(`/p/${req.params.token}?done=${accept ? 'accepted' : 'declined'}`);
});

app.use((req, res) => res.status(404).send(V.notFound(req.user)));
app.use((err, req, res, next) => { console.error(err); res.status(500).send('Something went wrong.'); });

// ---------- demo account for reviewers ----------
if (process.env.DEMO_EMAIL && process.env.DEMO_PASSWORD) {
  const email = process.env.DEMO_EMAIL.toLowerCase();
  let u = await db.get('SELECT * FROM users WHERE email = ?', [email]);
  if (!u) {
    u = await createUser({ name: 'Demo Founder', company: 'Pixel & Pine Studio', email, password: process.env.DEMO_PASSWORD });
    await db.run('UPDATE users SET default_terms = ? WHERE id = ?', ['- 50% advance to start, 50% on launch\n- Invoices payable within 7 days\n- Two revision rounds included; extra rounds billed at ₹2,500/hour', u.id]);
    u = await db.get('SELECT * FROM users WHERE id = ?', [u.id]);
    const p = await proposals.create(u, {
      title: 'Brand identity for Chai Point Café', client: { name: 'Ananya Rao', company: 'Chai Point Café', email: 'ananya@example.com' },
      intro: 'Hi Ananya — thanks for the great call on Tuesday. Here is how we would give Chai Point a brand that feels as warm as your stores.',
      sections: [{ heading: 'Scope of work', body: '- Logo with 3 initial concepts\n- Colour palette and typography\n- Menu board and cup sleeve design' }, { heading: 'Timeline', body: '**3 weeks** from the advance payment.' }],
      line_items: [{ description: 'Logo design – 3 concepts, 2 revisions', quantity: 1, unit_price: 35000 }, { description: 'Brand guidelines (PDF)', quantity: 1, unit_price: 15000 }, { description: 'Menu board & cup sleeve design', quantity: 2, unit_price: 8000 }],
      tax_percent: 18, valid_until: new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10),
    });
    await proposals.publish(u.id, p.id);
  }
  // keep the demo password in sync with the env var
  await db.run('UPDATE users SET pw_hash = ? WHERE id = ?', [hashPw(process.env.DEMO_PASSWORD), u.id]);
}

const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`SignOff on :${port} (${db.kind})`));
