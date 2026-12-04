'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { Ateliq, AteliqError, SANDBOX_URL } = require('../index.js');

function fake(handler) {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, init });
    const { status = 200, body = {}, headers = {} } = handler(url, init) || {};
    const h = new Map(Object.entries(headers));
    return { status, ok: status < 400, headers: { get: (k) => h.get(k) ?? null }, text: async () => JSON.stringify(body) };
  };
  return { fetch, calls };
}

test('builds URLs and query strings', async () => {
  const f = fake(() => ({ body: { data: [] } }));
  const c = new Ateliq({ fetch: f.fetch });
  await c.search('try on', { limit: 2, section: undefined });
  await c.getPage('/product/mirror/');
  await c.getProduct('a b');
  assert.strictEqual(f.calls[0].url, 'https://ateliq.co/api/v1/search?q=try+on&limit=2');
  assert.strictEqual(f.calls[1].url, 'https://ateliq.co/api/v1/pages/product/mirror');
  assert.strictEqual(f.calls[2].url, 'https://ateliq.co/api/v1/products/a%20b');
});

test('sandbox and idempotency key', async () => {
  const f = fake(() => ({ status: 201, body: { id: 'd1' } }));
  const c = new Ateliq({ fetch: f.fetch, sandbox: true });
  const r = await c.createDemoRequest({ name: 'A', email: 'a@b.co', brand: 'B' }, { idempotencyKey: 'k1' });
  assert.strictEqual(r.id, 'd1');
  assert.strictEqual(f.calls[0].url, `${SANDBOX_URL}/demo-requests`);
  assert.strictEqual(f.calls[0].init.method, 'POST');
  assert.strictEqual(f.calls[0].init.headers['idempotency-key'], 'k1');
  assert.deepStrictEqual(JSON.parse(f.calls[0].init.body), { name: 'A', email: 'a@b.co', brand: 'B' });
});

test('problem+json becomes AteliqError', async () => {
  const f = fake(() => ({ status: 429, body: { title: 'Too many', code: 'rate_limited', detail: 'Wait 10 seconds.' }, headers: { 'retry-after': '10' } }));
  const c = new Ateliq({ fetch: f.fetch });
  await assert.rejects(c.getPricing(), (e) => e instanceof AteliqError && e.status === 429 && e.code === 'rate_limited' && e.retryAfter === 10 && e.message === 'Wait 10 seconds.');
});

test('paginate follows next_cursor', async () => {
  const f = fake((url) => (url.includes('cursor=c2')
    ? { body: { data: [3], pagination: { has_more: false, next_cursor: null } } }
    : { body: { data: [1, 2], pagination: { has_more: true, next_cursor: 'c2' } } }));
  const c = new Ateliq({ fetch: f.fetch });
  const items = [];
  for await (const x of c.paginate((o) => c.listAgents(o))) items.push(x);
  assert.deepStrictEqual(items, [1, 2, 3]);
});
