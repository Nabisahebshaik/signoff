// Server-rendered HTML. Every value from a user or from Claude goes through esc().
import { money, summary } from './proposals.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Tiny safe formatter: paragraphs, "- " bullets, **bold**.
export function rich(text) {
  const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  const out = [];
  let list = null;
  for (const raw of String(text || '').split('\n')) {
    const line = raw.trim();
    if (/^[-*•]\s+/.test(line)) { (list ||= []).push(`<li>${inline(line.replace(/^[-*•]\s+/, ''))}</li>`); continue; }
    if (list) { out.push(`<ul>${list.join('')}</ul>`); list = null; }
    if (line) out.push(`<p>${inline(line)}</p>`);
  }
  if (list) out.push(`<ul>${list.join('')}</ul>`);
  return out.join('');
}

const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const fmtTime = (iso) => (iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
const badge = (s) => `<span class="badge b-${esc(s)}">${esc(s)}</span>`;

function layout({ title, body, user, wide = false }) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · SignOff</title>
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><rect width='32' height='32' rx='8' fill='%23163a2e'/><path d='M9 17l5 5 9-11' stroke='%23c6f36b' stroke-width='3.5' fill='none' stroke-linecap='round' stroke-linejoin='round'/></svg>">
<link rel="stylesheet" href="/style.css"></head><body>
<header class="top"><div class="wrap ${wide ? 'wide' : ''}">
<a class="logo" href="${user ? '/dashboard' : '/'}"><span class="mark">✓</span> SignOff</a>
<nav>${user
    ? `<a href="/dashboard">Proposals</a><a href="/connect">Connect Claude</a><a href="/settings">Settings</a>
       <form method="post" action="/logout"><button class="link">Log out</button></form>`
    : '<a href="/login">Log in</a><a class="btn sm" href="/signup">Start free</a>'}</nav>
</div></header>
<main class="wrap ${wide ? 'wide' : ''}">${body}</main></body></html>`;
}

export function landing() {
  return layout({ title: 'Proposals that close themselves', body: `
<section class="hero">
  <p class="eyebrow">For freelancers, studios & agencies</p>
  <h1>Ask Claude for a proposal.<br>Send a link your client can sign.</h1>
  <p class="lede">SignOff plugs into the Claude you already pay for. Claude writes the proposal; SignOff checks the maths, hosts a beautiful client link, tells you when it's opened, and records the client's acceptance.</p>
  <p><a class="btn" href="/signup">Start free — 3 proposals a month</a> <a class="btn ghost" href="/login">Try the demo</a></p>
</section>
<section class="steps">
  <div><b>1 · Ask</b><p>“Write a proposal for Acme Foods: website redesign, 6 weeks, our usual rates.”</p></div>
  <div><b>2 · Review</b><p>The draft lands in SignOff. Fix a price, add a section, press Publish.</p></div>
  <div><b>3 · Close</b><p>Your client opens the link and clicks Accept. You see every view.</p></div>
  <div><b>4 · Follow up</b><p>“Which proposals haven't been opened?” Claude checks SignOff and drafts the nudge.</p></div>
</section>
<section class="pricing">
  <div class="card"><h3>Free</h3><p class="price">₹0</p><p>3 published proposals / month<br>“Sent with SignOff” footer</p></div>
  <div class="card hl"><h3>Pro</h3><p class="price">₹799<small>/month</small></p><p>Unlimited proposals<br>Your logo, no footer<br>View alerts</p></div>
  <div class="card"><h3>Studio</h3><p class="price">₹2,499<small>/month</small></p><p>5 seats, shared price book<br>Deposits on acceptance (soon)</p></div>
</section>
<p class="muted center">No AI runs inside SignOff — your own Claude plan does the writing, so we stay cheap.</p>` });
}

export function authPage(mode, error = '', values = {}) {
  const signup = mode === 'signup';
  return layout({ title: signup ? 'Create account' : 'Log in', body: `
<div class="auth card">
  <h2>${signup ? 'Create your SignOff account' : 'Welcome back'}</h2>
  ${error ? `<p class="error">${esc(error)}</p>` : ''}
  <form method="post" action="/${mode}">
    ${signup ? `<label>Your name<input name="name" required value="${esc(values.name)}"></label>
    <label>Business name<input name="company" value="${esc(values.company)}" placeholder="e.g. Pixel & Pine Studio"></label>` : ''}
    <label>Email<input name="email" type="email" required value="${esc(values.email)}"></label>
    <label>Password<input name="password" type="password" required minlength="${signup ? 8 : 1}"></label>
    <button class="btn full">${signup ? 'Create account' : 'Log in'}</button>
  </form>
  <p class="muted">${signup ? 'Already have an account? <a href="/login">Log in</a>' : 'New here? <a href="/signup">Create an account</a>'}</p>
</div>` });
}

export function dashboard(user, list, baseUrl) {
  const open = list.filter((p) => ['sent', 'viewed'].includes(p.status));
  const won = list.filter((p) => p.status === 'accepted');
  const decided = list.filter((p) => ['accepted', 'declined'].includes(p.status));
  const cur = user.currency;
  const sum = (arr) => money(arr.filter((p) => p.data.currency === cur).reduce((s, p) => s + p.totals.total, 0), cur);
  const rows = list.map((p) => {
    const s = summary(p, baseUrl);
    const seen = p.view_count ? `${p.view_count} view${p.view_count > 1 ? 's' : ''} · ${fmtTime(p.last_viewed_at)}` : (p.status === 'draft' ? '—' : 'Not opened yet');
    return `<tr onclick="location='/proposals/${esc(p.id)}'">
      <td><b>${esc(p.data.title)}</b><div class="muted">${esc(p.data.client.company || p.data.client.name || 'No client set')}${p.created_by === 'claude' ? ' · <span class="claude">via Claude</span>' : ''}</div></td>
      <td>${badge(p.status)}</td><td class="num">${esc(s.total)}</td><td class="muted">${esc(seen)}</td><td class="muted">${fmtDate(p.updated_at)}</td></tr>`;
  }).join('');
  return layout({ title: 'Proposals', user, wide: true, body: `
<div class="row between"><h1>Proposals</h1>
<form method="post" action="/proposals"><button class="btn ghost">+ New blank proposal</button></form></div>
<div class="stats">
  <div class="card"><span>Open pipeline</span><b>${sum(open)}</b><small>${open.length} awaiting decision</small></div>
  <div class="card"><span>Won</span><b>${sum(won)}</b><small>${won.length} accepted</small></div>
  <div class="card"><span>Win rate</span><b>${decided.length ? Math.round((won.length / decided.length) * 100) : 0}%</b><small>of decided proposals</small></div>
</div>
${list.length ? `<table class="list"><thead><tr><th>Proposal</th><th>Status</th><th class="num">Total</th><th>Client activity</th><th>Updated</th></tr></thead><tbody>${rows}</tbody></table>`
    : `<div class="card empty"><h3>No proposals yet</h3><p>Connect Claude, then ask it: <i>“Write a proposal for a 3-page website for Sharma Dental, ₹60,000, two weeks.”</i></p><a class="btn" href="/connect">Connect Claude →</a></div>`}` });
}

export function connectPage(user, baseUrl) {
  const url = `${baseUrl}/mcp/${user.mcp_key}`;
  return layout({ title: 'Connect Claude', user, body: `
<h1>Connect Claude to SignOff</h1>
<p class="lede">One-time setup, about a minute. Works with Claude Pro, Max, Team and Enterprise.</p>
<div class="card">
  <label>Your private connector URL — treat it like a password
  <div class="copy"><input readonly value="${esc(url)}" id="mcpurl"><button class="btn sm" onclick="navigator.clipboard.writeText(document.getElementById('mcpurl').value);this.textContent='Copied'">Copy</button></div></label>
  <ol class="howto">
    <li>Open <b>claude.ai</b> → <b>Settings</b> → <b>Connectors</b>.</li>
    <li>Click <b>Add custom connector</b>. Name it <b>SignOff</b> and paste the URL above. Click <b>Add</b>.</li>
    <li>In a new chat, open the <b>+</b> / tools menu and make sure <b>SignOff</b> is switched on.</li>
    <li>Ask: <i>“Using SignOff, write a proposal for Acme Foods for a website redesign, 6 weeks, ₹1.5 lakh, 18% GST.”</i></li>
    <li>Claude replies with a link. Open it here, edit anything, and press <b>Publish</b>.</li>
  </ol>
</div>
<div class="card"><h3>What Claude can do in SignOff</h3>
<ul><li><b>get_business_profile</b> — your company, currency, terms and past rates</li>
<li><b>create_proposal</b> — save a new draft</li><li><b>update_proposal</b> — change a draft</li>
<li><b>list_proposals</b> — status, views and days since sent (great for follow-ups)</li>
<li><b>get_proposal</b> — full content and activity</li></ul>
<p class="muted">Claude can never publish or send to a client — only you can.</p></div>
<form method="post" action="/settings/rotate-key" onsubmit="return confirm('The old URL will stop working. Continue?')"><button class="link">Reset connector URL</button></form>` });
}

export function settingsPage(user, saved) {
  const opts = ['INR', 'USD', 'EUR', 'GBP', 'SGD', 'AED', 'AUD', 'CAD'].map((c) => `<option ${c === user.currency ? 'selected' : ''}>${c}</option>`).join('');
  return layout({ title: 'Settings', user, body: `
<h1>Business settings</h1>${saved ? '<p class="ok">Saved.</p>' : ''}
<form class="card" method="post" action="/settings">
  <label>Your name<input name="name" value="${esc(user.name)}"></label>
  <label>Business name (shown on proposals)<input name="company" value="${esc(user.company)}"></label>
  <label>Default currency<select name="currency">${opts}</select></label>
  <label>Default payment terms<textarea name="default_terms" rows="5" placeholder="50% advance, 50% on delivery. Invoices payable within 7 days.">${esc(user.default_terms)}</textarea></label>
  <button class="btn">Save</button>
</form>` });
}

export function editorPage(user, p, events, baseUrl) {
  const s = summary(p, baseUrl);
  const locked = ['accepted', 'declined'].includes(p.status);
  const activity = events.map((e) => `<li><b>${esc(e.type)}</b> ${esc(e.detail)}<span>${fmtTime(e.at)}</span></li>`).join('');
  return layout({ title: p.data.title, user, wide: true, body: `
<a class="muted" href="/dashboard">← All proposals</a>
<div class="editor-grid">
  <section id="editor" class="card" data-locked="${locked}"></section>
  <aside>
    <div class="card side">
      <div class="row between"><b>Status</b>${badge(p.status)}</div>
      ${p.status === 'draft'
        ? `<p class="muted">Draft — your client can't see this yet.</p><button class="btn full" id="publish">Publish & get client link</button>`
        : `<label>Client link<div class="copy"><input readonly id="share" value="${esc(s.client_link)}"><button class="btn sm" onclick="navigator.clipboard.writeText(document.getElementById('share').value);this.textContent='Copied'">Copy</button></div></label>
           <a class="btn ghost full" target="_blank" href="${esc(s.client_link)}">Open client view ↗</a>`}
      ${p.status === 'accepted' ? `<p class="ok">Accepted by <b>${esc(p.accepted_by)}</b> on ${fmtTime(p.decided_at)}</p>` : ''}
      ${p.status === 'declined' ? `<p class="error">Declined ${fmtTime(p.decided_at)}${p.decline_reason ? `: “${esc(p.decline_reason)}”` : ''}</p>` : ''}
      <dl><dt>Total</dt><dd id="sideTotal">${esc(s.total)}</dd><dt>Views</dt><dd>${p.view_count}</dd><dt>Created</dt><dd>${p.created_by === 'claude' ? 'by Claude' : 'in app'}</dd></dl>
      <div class="row gap"><form method="post" action="/proposals/${esc(p.id)}/duplicate"><button class="link">Duplicate</button></form>
      <form method="post" action="/proposals/${esc(p.id)}/delete" onsubmit="return confirm('Delete this proposal permanently?')"><button class="link danger">Delete</button></form></div>
    </div>
    <div class="card side"><b>Activity</b><ul class="activity">${activity}</ul></div>
  </aside>
</div>
<script>window.PROPOSAL = ${JSON.stringify({ id: p.id, data: p.data, status: p.status }).replace(/</g, '\\u003c')};</script>
<script src="/editor.js"></script>` });
}

export function publicPage(owner, p, flash = '') {
  const d = p.data, t = p.totals, m = (x) => esc(money(x, d.currency));
  const open = ['sent', 'viewed'].includes(p.status);
  const expired = d.valid_until && d.valid_until < new Date().toISOString().slice(0, 10);
  const items = d.line_items.map((li) => `<tr><td>${esc(li.description)}</td><td class="num">${li.quantity}</td><td class="num">${m(li.unit_price)}</td><td class="num">${m(li.quantity * li.unit_price)}</td></tr>`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${esc(d.title)} — ${esc(owner.company || owner.name)}</title>
<link rel="stylesheet" href="/style.css"></head><body class="doc-body">
<article class="doc">
  <header class="doc-head"><div><p class="eyebrow">Proposal from ${esc(owner.company || owner.name)}</p><h1>${esc(d.title)}</h1>
  <p class="muted">Prepared for ${esc([d.client.name, d.client.company].filter(Boolean).join(', ') || 'you')}${d.valid_until ? ` · Valid until ${fmtDate(d.valid_until)}` : ''}</p></div>
  <div class="doc-total"><span>Total</span><b>${m(t.total)}</b></div></header>
  ${flash ? `<p class="ok">${esc(flash)}</p>` : ''}
  ${d.intro ? `<div class="prose intro">${rich(d.intro)}</div>` : ''}
  ${d.sections.map((s) => `<section class="prose"><h2>${esc(s.heading)}</h2>${rich(s.body)}</section>`).join('')}
  ${items ? `<section><h2>Investment</h2><table class="items"><thead><tr><th>Item</th><th class="num">Qty</th><th class="num">Rate</th><th class="num">Amount</th></tr></thead><tbody>${items}</tbody>
  <tfoot><tr><td colspan="3">Subtotal</td><td class="num">${m(t.subtotal)}</td></tr>
  ${t.discount ? `<tr><td colspan="3">Discount (${d.discount_percent}%)</td><td class="num">− ${m(t.discount)}</td></tr>` : ''}
  ${t.tax ? `<tr><td colspan="3">Tax (${d.tax_percent}%)</td><td class="num">${m(t.tax)}</td></tr>` : ''}
  <tr class="grand"><td colspan="3">Total</td><td class="num">${m(t.total)}</td></tr></tfoot></table></section>` : ''}
  ${d.terms ? `<section class="prose"><h2>Terms</h2>${rich(d.terms)}</section>` : ''}
  <section class="decision">
  ${p.status === 'accepted' ? `<div class="ok big">✓ Accepted by ${esc(p.accepted_by)} on ${fmtTime(p.decided_at)}</div>`
    : p.status === 'declined' ? '<div class="error big">This proposal was declined.</div>'
    : expired ? `<div class="error big">This proposal expired on ${fmtDate(d.valid_until)}. Please contact ${esc(owner.name)} for an updated quote.</div>`
    : open ? `<form method="post" action="/p/${esc(p.share_token)}/accept" class="accept">
        <h2>Accept this proposal</h2>
        <label>Type your full name to sign<input name="name" required minlength="2" autocomplete="name"></label>
        <label class="check"><input type="checkbox" required> I agree to the scope, price and terms above.</label>
        <button class="btn">Accept & sign</button></form>
        <details><summary>Not quite right?</summary><form method="post" action="/p/${esc(p.share_token)}/decline">
        <label>Tell ${esc(owner.name)} what to change (optional)<textarea name="reason" rows="3"></textarea></label><button class="btn ghost">Decline</button></form></details>` : ''}
  </section>
</article>
<footer class="doc-foot">Sent with <a href="/">SignOff</a></footer></body></html>`;
}

export function notFound(user) {
  return layout({ title: 'Not found', user, body: '<div class="card empty"><h2>Not found</h2><p>This link is wrong or was removed.</p></div>' });
}
