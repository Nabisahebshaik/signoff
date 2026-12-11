// End-to-end: real MCP client -> SignOff -> editor API -> client accepts.
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
const B = process.env.BASE || 'http://localhost:3000';
const assert = (c, m) => { if (!c) { console.error('FAIL:', m); process.exit(1); } console.log('ok -', m); };
const login = await fetch(`${B}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'email=demo%40signoff.app&password=demo1234' });
const cookie = login.headers.get('set-cookie').split(';')[0];
assert(login.status === 302, 'demo login');
const connect = await (await fetch(`${B}/connect`, { headers: { cookie } })).text();
const mcpUrl = connect.match(/id="mcpurl"[^>]*|value="([^"]+\/mcp\/[^"]+)"/)[1] || connect.match(/value="([^"]+\/mcp\/[^"]+)"/)[1];
const client = new Client({ name: 'test', version: '1' });
await client.connect(new StreamableHTTPClientTransport(new URL(mcpUrl)));
const tools = (await client.listTools()).tools.map((t) => t.name);
assert(tools.length === 5, 'tools: ' + tools.join(', '));
const prof = JSON.parse((await client.callTool({ name: 'get_business_profile', arguments: {} })).content[0].text);
assert(prof.price_book.length === 3, 'price book from past proposals');
const created = JSON.parse((await client.callTool({ name: 'create_proposal', arguments: {
  title: 'Website redesign for Acme Foods', client: { name: 'Rahul', company: 'Acme Foods' }, intro: 'Hi Rahul,',
  sections: [{ heading: 'Scope', body: '- 5 pages\n- **Mobile first**' }],
  line_items: [{ description: 'Design', quantity: 1, unit_price: 100000 }, { description: 'Build', quantity: 1, unit_price: 50000 }],
  tax_percent: 18, discount_percent: 10 } })).content[0].text);
assert(created.status === 'draft' && created.client_link === null, 'created as draft, no client link yet');
assert(created.total.replace(/[^\d.]/g, '') === '159300.00', 'server-side totals: ' + created.total);
const bad = await client.callTool({ name: 'update_proposal', arguments: { id: 'nope', title: 'x' } });
assert(bad.isError, 'update unknown id -> error');
const ed = await fetch(`${B}/api/proposals/${created.id}`, { method: 'PUT', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ title: 'Website redesign – Acme Foods (v2)' }) });
assert((await ed.json()).ok, 'human edit in app');
const pub = await (await fetch(`${B}/api/proposals/${created.id}/publish`, { method: 'POST', headers: { cookie } })).json();
assert(pub.ok && pub.link.includes('/p/'), 'published: ' + pub.link);
const html = await (await fetch(pub.link)).text();
assert(html.includes('(v2)') && html.includes('<strong>Mobile first</strong>'), 'client page renders edit + formatting');
const xss = await client.callTool({ name: 'update_proposal', arguments: { id: created.id, intro: '<script>alert(1)</script>' } });
assert(!(await (await fetch(pub.link)).text()).includes('<script>alert'), 'html escaped');
const token = pub.link.split('/p/')[1];
await fetch(`${B}/p/${token}/accept`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'name=Rahul+Mehta' });
const got = JSON.parse((await client.callTool({ name: 'get_proposal', arguments: { id: created.id } })).content[0].text);
assert(got.status === 'accepted' && got.accepted_by === 'Rahul Mehta' && got.view_count >= 1, 'Claude sees acceptance + views');
const locked = await client.callTool({ name: 'update_proposal', arguments: { id: created.id, title: 'sneaky' } });
assert(locked.isError, 'accepted proposal is locked');
const lst = JSON.parse((await client.callTool({ name: 'list_proposals', arguments: { status: 'sent' } })).content[0].text);
assert(lst.length === 1 && lst[0].days_since_sent === 0, 'list filter for follow-ups');
for (const u of ['/dashboard', `/proposals/${created.id}`, '/settings']) assert((await fetch(B + u, { headers: { cookie } })).status === 200, 'page ' + u);
console.log('\nALL PASSED');
process.exit(0);
