// Proposal editor: plain JS, autosaves to /api/proposals/:id.
(() => {
  const P = window.PROPOSAL;
  const root = document.getElementById('editor');
  const locked = root.dataset.locked === 'true';
  const d = structuredClone(P.data);
  const CUR = ['INR', 'USD', 'EUR', 'GBP', 'SGD', 'AED', 'AUD', 'CAD'];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n) => { try { return new Intl.NumberFormat(d.currency === 'INR' ? 'en-IN' : 'en-US', { style: 'currency', currency: d.currency }).format(n); } catch { return n.toFixed(2); } };
  const r2 = (x) => Math.round((x + Number.EPSILON) * 100) / 100;

  function calc() {
    const sub = r2(d.line_items.reduce((s, li) => s + (+li.quantity || 0) * (+li.unit_price || 0), 0));
    const disc = r2(sub * (+d.discount_percent || 0) / 100), tax = r2((sub - disc) * (+d.tax_percent || 0) / 100);
    return { sub, disc, tax, total: r2(sub - disc + tax) };
  }

  function render() {
    const t = calc();
    root.innerHTML = `
      ${locked ? '<p class="error">Locked: the client has made a decision. Duplicate to make a new version.</p>' : ''}
      <div class="row between"><h2>Edit proposal</h2><span id="saveState" class="muted">All changes saved</span></div>
      <label>Title<input data-k="title" value="${esc(d.title)}"></label>
      <div class="grid3">
        <label>Client name<input data-c="name" value="${esc(d.client.name)}"></label>
        <label>Client company<input data-c="company" value="${esc(d.client.company)}"></label>
        <label>Client email<input data-c="email" value="${esc(d.client.email)}"></label>
      </div>
      <label>Intro<textarea data-k="intro" rows="3">${esc(d.intro)}</textarea></label>
      <h3>Sections</h3>
      ${d.sections.map((s, i) => `<div class="sec"><div class="row gap"><input data-s="${i}" data-f="heading" value="${esc(s.heading)}" placeholder="Heading">
        <button class="icon" data-act="up" data-i="${i}" title="Move up">↑</button><button class="icon" data-act="delsec" data-i="${i}" title="Remove">✕</button></div>
        <textarea data-s="${i}" data-f="body" rows="4" placeholder='Text. Start a line with "- " for bullets.'>${esc(s.body)}</textarea></div>`).join('')}
      <button class="link" data-act="addsec">+ Add section</button>
      <h3>Pricing</h3>
      <table class="items edit"><thead><tr><th>Item</th><th class="num">Qty</th><th class="num">Rate</th><th class="num">Amount</th><th></th></tr></thead><tbody>
      ${d.line_items.map((li, i) => `<tr><td><input data-l="${i}" data-f="description" value="${esc(li.description)}"></td>
        <td><input class="num" type="number" min="0" step="any" data-l="${i}" data-f="quantity" value="${li.quantity}"></td>
        <td><input class="num" type="number" min="0" step="any" data-l="${i}" data-f="unit_price" value="${li.unit_price}"></td>
        <td class="num" data-amt="${i}">${fmt((+li.quantity || 0) * (+li.unit_price || 0))}</td>
        <td><button class="icon" data-act="delli" data-i="${i}">✕</button></td></tr>`).join('')}
      </tbody></table>
      <button class="link" data-act="addli">+ Add line item</button>
      <div class="grid4">
        <label>Currency<select data-k="currency">${CUR.map((c) => `<option ${c === d.currency ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
        <label>Discount %<input type="number" min="0" max="100" step="any" data-k="discount_percent" value="${d.discount_percent}"></label>
        <label>Tax %<input type="number" min="0" max="100" step="any" data-k="tax_percent" value="${d.tax_percent}"></label>
        <label>Valid until<input type="date" data-k="valid_until" value="${esc(d.valid_until)}"></label>
      </div>
      <div class="totals" id="totals">${totalsHtml(t)}</div>
      <label>Terms<textarea data-k="terms" rows="4">${esc(d.terms)}</textarea></label>`;
    if (locked) root.querySelectorAll('input,textarea,select,button').forEach((el) => (el.disabled = true));
  }
  const totalsHtml = (t) => `<span>Subtotal ${fmt(t.sub)}</span>${t.disc ? `<span>Discount −${fmt(t.disc)}</span>` : ''}${t.tax ? `<span>Tax ${fmt(t.tax)}</span>` : ''}<b>Total ${fmt(t.total)}</b>`;

  function refreshTotals() {
    const t = calc();
    document.getElementById('totals').innerHTML = totalsHtml(t);
    d.line_items.forEach((li, i) => { const c = root.querySelector(`[data-amt="${i}"]`); if (c) c.textContent = fmt((+li.quantity || 0) * (+li.unit_price || 0)); });
    const side = document.getElementById('sideTotal'); if (side) side.textContent = fmt(t.total);
  }

  let timer;
  function save() {
    if (locked) return;
    document.getElementById('saveState').textContent = 'Saving…';
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const r = await fetch(`/api/proposals/${P.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) });
      const j = await r.json().catch(() => ({}));
      document.getElementById('saveState').textContent = j.ok ? 'All changes saved' : `Not saved: ${j.error || 'error'}`;
    }, 500);
  }

  root.addEventListener('input', (e) => {
    const el = e.target, v = el.value, ds = el.dataset;
    if (ds.k) d[ds.k] = el.type === 'number' ? +v : v;
    else if (ds.c) d.client[ds.c] = v;
    else if (ds.s) d.sections[+ds.s][ds.f] = v;
    else if (ds.l) d.line_items[+ds.l][ds.f] = el.type === 'number' ? +v : v;
    if (ds.k === 'currency' || ds.l || ['discount_percent', 'tax_percent'].includes(ds.k)) refreshTotals();
    save();
  });
  root.addEventListener('click', (e) => {
    const a = e.target.dataset.act; if (!a) return;
    e.preventDefault();
    const i = +e.target.dataset.i;
    if (a === 'addsec') d.sections.push({ heading: '', body: '' });
    if (a === 'delsec') d.sections.splice(i, 1);
    if (a === 'up' && i > 0) [d.sections[i - 1], d.sections[i]] = [d.sections[i], d.sections[i - 1]];
    if (a === 'addli') d.line_items.push({ description: '', quantity: 1, unit_price: 0 });
    if (a === 'delli') d.line_items.splice(i, 1);
    render(); save();
  });

  const pub = document.getElementById('publish');
  if (pub) pub.addEventListener('click', async () => {
    pub.disabled = true; pub.textContent = 'Publishing…';
    clearTimeout(timer);
    await fetch(`/api/proposals/${P.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) });
    const j = await (await fetch(`/api/proposals/${P.id}/publish`, { method: 'POST' })).json();
    if (j.ok) { try { await navigator.clipboard.writeText(j.link); } catch {} location.reload(); }
    else { pub.disabled = false; pub.textContent = 'Publish & get client link'; alert(j.error); }
  });

  render();
})();
