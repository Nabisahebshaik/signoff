// MCP connector. Each user gets a private URL: /mcp/<their key>. Claude (the customer's own plan)
// does the writing; these tools only save, read and track. No AI runs on this server.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import * as z from 'zod';
import { CURRENCIES, summary } from './proposals.js';

const lineItem = z.object({
  description: z.string().describe('What the client is paying for, e.g. "Logo design – 3 concepts, 2 revision rounds"'),
  quantity: z.number().min(0).default(1),
  unit_price: z.number().min(0).describe('Price per unit, in the proposal currency (number only)'),
});
const section = z.object({
  heading: z.string().describe('e.g. "Scope of work", "Timeline", "What you get", "Why us"'),
  body: z.string().describe('Plain text. Lines starting with "- " become bullets. **bold** is supported.'),
});
const client = z.object({
  name: z.string().optional(),
  company: z.string().optional(),
  email: z.string().optional(),
});
const fields = {
  title: z.string().describe('Proposal title, e.g. "Website redesign for Acme Foods"'),
  client: client.describe('Who the proposal is for'),
  intro: z.string().describe('Short personal opening paragraph addressed to the client'),
  sections: z.array(section).describe('Body sections in order'),
  line_items: z.array(lineItem).describe('Priced items. The app calculates all totals; never put totals here.'),
  currency: z.enum(CURRENCIES).describe('Defaults to the business currency from get_business_profile'),
  discount_percent: z.number().min(0).max(100),
  tax_percent: z.number().min(0).max(100).describe('e.g. 18 for GST'),
  valid_until: z.string().describe('YYYY-MM-DD'),
  terms: z.string().describe('Payment terms and conditions'),
};
const optional = Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v.optional()]));

const ok = (obj) => ({ content: [{ type: 'text', text: JSON.stringify(obj, null, 2) }] });
const fail = (msg) => ({ isError: true, content: [{ type: 'text', text: msg }] });

function buildServer(user, proposals, baseUrl) {
  const server = new McpServer(
    { name: 'signoff', version: '1.0.0' },
    {
      instructions:
        `SignOff hosts client proposals for ${user.company || user.name}. You write; SignOff saves, ` +
        'calculates totals, hosts the client link, tracks views and records acceptance. Call ' +
        'get_business_profile before writing a new proposal so prices match the user\'s past rates. ' +
        'New proposals are drafts: always give the user the edit_url so they can review and press ' +
        'Publish. Only the user can publish; you cannot send anything to a client.',
    },
  );

  server.registerTool('get_business_profile', {
    title: 'Get business profile',
    description: "The user's company, default currency, default terms, and a price book of line items and rates used in past proposals.",
    inputSchema: {},
  }, async () => ok({
    name: user.name, company: user.company, currency: user.currency,
    default_terms: user.default_terms, price_book: await proposals.priceBook(user.id),
  }));

  server.registerTool('create_proposal', {
    title: 'Create proposal',
    description: 'Save a new client proposal as a draft in SignOff. Returns an edit_url the user opens to review, edit and publish.',
    inputSchema: { ...optional, title: fields.title },
  }, async (args) => {
    const p = await proposals.create(user, args, 'claude');
    return ok({ ...summary(p, baseUrl), next_step: 'Share edit_url with the user to review and publish.' });
  });

  server.registerTool('update_proposal', {
    title: 'Update proposal',
    description: 'Change an existing proposal. Only the fields you pass change. sections and line_items replace the whole list, so send the full list. Accepted or declined proposals are locked.',
    inputSchema: { id: z.string().describe('Proposal id'), ...optional },
  }, async ({ id, ...patch }) => {
    try { return ok(summary(await proposals.update(user.id, id, patch, 'claude'), baseUrl)); }
    catch (e) { return fail(e.message); }
  });

  server.registerTool('list_proposals', {
    title: 'List proposals',
    description: 'All proposals with status (draft, sent, viewed, accepted, declined), total, days since sent and view count. Use it to find which clients need a follow-up.',
    inputSchema: { status: z.enum(['draft', 'sent', 'viewed', 'accepted', 'declined']).optional() },
  }, async ({ status }) => ok((await proposals.list(user.id, status)).map((p) => summary(p, baseUrl))));

  server.registerTool('get_proposal', {
    title: 'Get proposal',
    description: 'Full content of one proposal, calculated totals and its activity history (views, edits, acceptance).',
    inputSchema: { id: z.string() },
  }, async ({ id }) => {
    const p = await proposals.get(user.id, id);
    if (!p) return fail('Proposal not found');
    return ok({ ...summary(p, baseUrl), content: p.data, totals: p.totals, activity: await proposals.events(id) });
  });

  return server;
}

export function mountMcp(app, db, proposals, baseUrlOf) {
  app.post('/mcp/:key', async (req, res) => {
    const user = await db.get('SELECT * FROM users WHERE mcp_key = ?', [req.params.key]);
    if (!user) return res.status(404).json({ jsonrpc: '2.0', error: { code: -32001, message: 'Unknown connector URL' }, id: null });
    const server = buildServer(user, proposals, baseUrlOf(req));
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined }); // stateless
    res.on('close', () => { transport.close(); server.close(); });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (e) {
      console.error('MCP error', e);
      if (!res.headersSent) res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: 'Internal error' }, id: null });
    }
  });
  const notAllowed = (req, res) => res.status(405).set('Allow', 'POST').json({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed' }, id: null });
  app.get('/mcp/:key', notAllowed);
  app.delete('/mcp/:key', notAllowed);
}
