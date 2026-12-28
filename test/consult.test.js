// Run with: node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const consult = require('../api/consult');

const goodBody = { profile: { degree_target: 'MS' }, match_summary: { strong_match_count: 3 } };

async function call({ method = 'POST', body = goodBody } = {}) {
  const res = { status(code) { this.code = code; return this; }, json(data) { this.data = data; return this; } };
  await consult({ method, body }, res);
  return res;
}

const groqAnswers = (t, status, data) =>
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify(data), { status }));

test.beforeEach(t => {
  process.env.GROQ_API_KEY = 'key-used-only-in-tests';
  t.mock.method(console, 'error', () => {});
});

test('returns the summary', async t => {
  const groq = groqAnswers(t, 200, { choices: [{ message: { content: ' Strong grades. ' } }] });
  const res = await call();
  assert.equal(res.code, 200);
  assert.deepEqual(res.data, { summary: 'Strong grades.' });
  assert.match(groq.mock.calls[0].arguments[1].headers.Authorization, /key-used-only-in-tests/);
});

test('never calls Groq for a request it should refuse', async t => {
  const groq = groqAnswers(t, 200, {});
  assert.equal((await call({ method: 'GET' })).code, 405);
  assert.equal((await call({ body: {} })).code, 400);
  assert.equal((await call({ body: { ...goodBody, profile: { note: 'x'.repeat(5000) } } })).code, 413);
  delete process.env.GROQ_API_KEY;
  assert.equal((await call()).code, 503);
  assert.equal(groq.mock.callCount(), 0);
});

test('reports a Groq failure without leaking its details', async t => {
  groqAnswers(t, 400, { error: { message: 'model_decommissioned' } });
  const res = await call();
  assert.equal(res.code, 502);
  assert.deepEqual(res.data, { error: 'AI summary is unavailable' });
});

test('treats an empty answer as a failure', async t => {
  groqAnswers(t, 200, { choices: [] });
  assert.equal((await call()).code, 502);
});
