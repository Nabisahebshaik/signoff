// Domain logic: validation, money math, status changes. Deterministic code, no AI.
import crypto from 'node:crypto';

export const id = (n = 12) => crypto.randomBytes(n).toString('base64url');
export const now = () => new Date().toISOString();
const round2 = (x) => Math.round((Number(x) + Number.EPSILON) * 100) / 100;
const str = (v, max = 5000) => (v == null ? '' : String(v)).slice(0, max).trim();
const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);

export const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'SGD', 'AED', 'AUD', 'CAD'];

// Clean whatever comes in (from Claude or the editor) into a safe, consistent proposal.
export function normalize(input = {}, base = {}) {
  const m = { ...base, ...input };
  const client = { ...(base.client || {}), ...(input.client || {}) };
  return {
    title: str(m.title, 200) || 'Untitled proposal',
    client: { name: str(client.name, 120), company: str(client.company, 160), email: str(client.email, 200) },
    intro: str(m.intro, 8000),
    sections: (Array.isArray(m.sections) ? m.sections : []).slice(0, 30)
      .map((s) => ({ heading: str(s?.heading, 200), body: str(s?.body, 8000) }))
      .filter((s) => s.heading || s.body),
    line_items: (Array.isArray(m.line_items) ? m.line_items : []).slice(0, 100)
      .map((li) => ({
        description: str(li?.description, 300),
        quantity: Math.max(0, num(li?.quantity, 1)),
        unit_price: Math.max(0, round2(num(li?.unit_price, 0))),
      }))
      .filter((li) => li.description),
    currency: CURRENCIES.includes(str(m.currency).toUpperCase()) ? str(m.currency).toUpperCase() : (base.currency || 'INR'),
    discount_percent: Math.min(100, Math.max(0, num(m.discount_percent, 0))),
    tax_percent: Math.min(100, Math.max(0, num(m.tax_percent, 0))),
    valid_until: /^\d{4}-\d{2}-\d{2}$/.test(str(m.valid_until)) ? str(m.valid_until) : '',
    terms: str(m.terms, 8000),
  };
}

export function totals(p) {
  const subtotal = round2(p.line_items.reduce((s, li) => s + li.quantity * li.unit_price, 0));
  const discount = round2((subtotal * p.discount_percent) / 100);
  const taxable = round2(subtotal - discount);
  const tax = round2((taxable * p.tax_percent) / 100);
  return { subtotal, discount, tax, total: round2(taxable + tax) };
}

export function money(amount, currency) {
  try {
    return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', { style: 'currency', currency }).format(amount);
  } catch { return `${currency} ${amount.toFixed(2)}`; }
}

export class Proposals {
  constructor(db) { this.db = db; }

  async log(proposalId, type, detail = '') {
    await this.db.run('INSERT INTO events (id, proposal_id, type, detail, at) VALUES (?,?,?,?,?)',
      [id(), proposalId, type, str(detail, 500), now()]);
  }

  async create(user, input, createdBy = 'app') {
    const data = normalize({ currency: user.currency, terms: user.default_terms, ...input });
    const pid = id(8), t = now();
    await this.db.run(
      `INSERT INTO proposals (id, user_id, share_token, status, data, total, created_by, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?)`,
      [pid, user.id, id(18), 'draft', JSON.stringify(data), totals(data).total, createdBy, t, t]);
    await this.log(pid, 'created', createdBy === 'claude' ? 'Created by Claude' : 'Created in app');
    return this.get(user.id, pid);
  }

  hydrate(row) {
    if (!row) return null;
    const data = JSON.parse(row.data);
    return { ...row, data, totals: totals(data) };
  }

  async get(userId, pid) {
    return this.hydrate(await this.db.get('SELECT * FROM proposals WHERE id = ? AND user_id = ?', [pid, userId]));
  }

  async byToken(token) {
    return this.hydrate(await this.db.get('SELECT * FROM proposals WHERE share_token = ?', [token]));
  }

  async list(userId, status) {
    const rows = status
      ? await this.db.all('SELECT * FROM proposals WHERE user_id = ? AND status = ? ORDER BY updated_at DESC', [userId, status])
      : await this.db.all('SELECT * FROM proposals WHERE user_id = ? ORDER BY updated_at DESC', [userId]);
    return rows.map((r) => this.hydrate(r));
  }

  async events(pid) {
    return this.db.all('SELECT type, detail, at FROM events WHERE proposal_id = ? ORDER BY at DESC', [pid]);
  }

  // Partial update: only fields provided are changed. Accepted/declined proposals are locked.
  async update(userId, pid, patch, by = 'app') {
    const p = await this.get(userId, pid);
    if (!p) throw new Error('Proposal not found');
    if (p.status === 'accepted' || p.status === 'declined') {
      throw new Error(`This proposal was ${p.status} by the client and is locked. Duplicate it to make changes.`);
    }
    const data = normalize(patch, p.data);
    await this.db.run('UPDATE proposals SET data = ?, total = ?, updated_at = ? WHERE id = ?',
      [JSON.stringify(data), totals(data).total, now(), pid]);
    await this.log(pid, 'edited', `${by === 'claude' ? 'Edited by Claude' : 'Edited in app'}${p.status !== 'draft' ? ' after sending' : ''}`);
    return this.get(userId, pid);
  }

  async publish(userId, pid) {
    const p = await this.get(userId, pid);
    if (!p) throw new Error('Proposal not found');
    if (p.status === 'draft') {
      await this.db.run("UPDATE proposals SET status = 'sent', sent_at = ?, updated_at = ? WHERE id = ?", [now(), now(), pid]);
      await this.log(pid, 'published', 'Link activated');
    }
    return this.get(userId, pid);
  }

  async duplicate(userId, pid) {
    const p = await this.get(userId, pid);
    if (!p) throw new Error('Proposal not found');
    const user = await this.db.get('SELECT * FROM users WHERE id = ?', [userId]);
    return this.create(user, { ...p.data, title: `${p.data.title} (copy)` });
  }

  async remove(userId, pid) {
    await this.db.run('DELETE FROM events WHERE proposal_id IN (SELECT id FROM proposals WHERE id = ? AND user_id = ?)', [pid, userId]);
    await this.db.run('DELETE FROM proposals WHERE id = ? AND user_id = ?', [pid, userId]);
  }

  async recordView(p) {
    const t = now();
    await this.db.run(
      `UPDATE proposals SET view_count = view_count + 1, last_viewed_at = ?,
       first_viewed_at = COALESCE(first_viewed_at, ?),
       status = CASE WHEN status = 'sent' THEN 'viewed' ELSE status END WHERE id = ?`, [t, t, p.id]);
    if (!p.first_viewed_at) await this.log(p.id, 'viewed', 'Client opened the proposal for the first time');
  }

  async decide(p, accept, { name, reason }) {
    if (!['sent', 'viewed'].includes(p.status)) throw new Error('This proposal is not open for a decision.');
    const t = now();
    if (accept) {
      await this.db.run("UPDATE proposals SET status = 'accepted', decided_at = ?, accepted_by = ? WHERE id = ?", [t, str(name, 120), p.id]);
      await this.log(p.id, 'accepted', `Accepted by ${str(name, 120)}`);
    } else {
      await this.db.run("UPDATE proposals SET status = 'declined', decided_at = ?, decline_reason = ? WHERE id = ?", [t, str(reason, 1000), p.id]);
      await this.log(p.id, 'declined', str(reason, 500) || 'No reason given');
    }
  }

  // Past line items with the latest price used, so Claude quotes the user's real rates.
  async priceBook(userId) {
    const rows = await this.db.all('SELECT data, updated_at FROM proposals WHERE user_id = ? ORDER BY updated_at DESC LIMIT 50', [userId]);
    const seen = new Map();
    for (const r of rows) {
      const d = JSON.parse(r.data);
      for (const li of d.line_items) {
        const k = li.description.toLowerCase();
        if (!seen.has(k)) seen.set(k, { description: li.description, unit_price: li.unit_price, currency: d.currency });
      }
    }
    return [...seen.values()].slice(0, 40);
  }
}

// Summary used by the MCP tools and the dashboard.
export function summary(p, baseUrl) {
  const daysSince = (iso) => (iso ? Math.floor((Date.now() - Date.parse(iso)) / 86400000) : null);
  return {
    id: p.id,
    title: p.data.title,
    client: p.data.client,
    status: p.status,
    total: money(p.totals.total, p.data.currency),
    edit_url: `${baseUrl}/proposals/${p.id}`,
    client_link: p.status === 'draft' ? null : `${baseUrl}/p/${p.share_token}`,
    days_since_sent: daysSince(p.sent_at),
    view_count: p.view_count,
    last_viewed_at: p.last_viewed_at,
    decided_at: p.decided_at,
    accepted_by: p.accepted_by,
    decline_reason: p.decline_reason,
    valid_until: p.data.valid_until || null,
  };
}
