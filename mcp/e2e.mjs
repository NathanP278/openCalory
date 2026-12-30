// End-to-end check against a running openCalory instance, over real MCP stdio.
// Writes test data, so point it at a throwaway database.
//   OPENCALORY_URL=http://localhost:3000 OPENCALORY_ACCESS_KEY=... npm run test:e2e
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

async function connect(env = {}) {
  const client = new Client({ name: 'e2e', version: '0' });
  await client.connect(
    new StdioClientTransport({ command: process.execPath, args: ['server.mjs'], env: { ...process.env, ...env } })
  );
  return client;
}

const client = await connect();
let passed = 0;

async function call(name, args = {}, c = client) {
  const res = await c.callTool({ name, arguments: args });
  const text = res.content[0].text;
  return { error: res.isError ? text : null, data: res.isError ? null : JSON.parse(text) };
}
async function ok(name, args) {
  const { error, data } = await call(name, args);
  assert.equal(error, null, `${name}: ${error}`);
  passed++;
  return data;
}
async function fails(name, args, pattern, c) {
  const { error } = await call(name, args, c);
  assert.match(error ?? 'no error', pattern, name);
  passed++;
}

const { tools } = await client.listTools();
console.log('tools:', tools.map((t) => t.name).join(', '));

const status = await ok('get_status');
assert.equal(status.persistent, true);
const date = '2020-01-15';

await ok('set_goals', { calories: 2400, protein: 160, carbs: 260, fat: 75, fiber: 30 });
assert.equal((await ok('set_goals', { protein: 170 })).goals.dailyCalories, 2400);
assert.equal((await ok('get_goals')).goals.proteinG, 170);

const { items } = await ok('search_foods', { query: 'chicken breast', limit: 5 });
assert.ok(items.length > 0, 'catalog returned nothing');
const food = items.find((i) => i.units.includes('g'));
const fromCatalog = await ok('log_food', { foodId: food.foodId, amount: 200, unit: 'g', date, meal: 'lunch' });
const manual = await ok('log_food', { name: 'Protein shake', calories: 220, protein: 30, date, meal: 'snack' });

let day = await ok('get_day', { date });
assert.equal(day.entries.length, 2);
assert.equal(day.targets.calories, 2400);
assert.equal(day.totals.calories, Math.round((fromCatalog.logged.calories + 220) * 100) / 100);

await ok('update_log_entry', { id: manual.logged.id, scale: 0.5 });
day = await ok('get_day', { date });
assert.equal(day.entries.find((e) => e.id === manual.logged.id).calories, 110);

await ok('delete_log_entry', { id: fromCatalog.logged.id });
day = await ok('get_day', { date });
assert.deepEqual(day.entries.map((e) => e.id), [manual.logged.id]);

const history = await ok('get_history', { endDate: date, days: 3 });
assert.equal(history.daysLogged, 1);

const weigh = await ok('log_weight', { weight: 180, unit: 'lb', date });
assert.equal(weigh.logged.weightKg, 81.65);
assert.ok((await ok('get_weight_history')).weights.some((w) => w.id === weigh.logged.id));
await ok('delete_weight', { id: weigh.logged.id });
assert.ok(!(await ok('get_weight_history')).weights.some((w) => w.id === weigh.logged.id));

await fails('log_food', { date }, /foodId|name/);
await fails('log_food', { foodId: food.foodId, amount: 1, unit: 'bucket' }, /can't be converted/);
await fails('delete_log_entry', { id: 'nope' }, /No log entry/);
await fails('get_day', { date: '2020-02-31' }, /Invalid date/);

const readOnly = await connect({ OPENCALORY_READ_ONLY: 'true' });
await fails('log_weight', { weight: 80, unit: 'kg' }, /read-only/, readOnly);
if (process.env.OPENCALORY_ACCESS_KEY) {
  const wrongKey = await connect({ OPENCALORY_ACCESS_KEY: 'wrong' });
  await fails('get_status', {}, /rejected the key/, wrongKey);
  await wrongKey.close();
}

await readOnly.close();
await client.close();
console.log(`${passed} checks passed`);
