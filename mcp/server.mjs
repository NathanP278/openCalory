#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { createTracker } from './lib.mjs';

const tracker = createTracker();
const server = new McpServer({ name: 'opencalory', version: '0.1.0' });

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe('YYYY-MM-DD, defaults to today');
const meal = z.enum(['breakfast', 'lunch', 'dinner', 'snack']);
const grams = z.number().min(0).max(10_000);
const kcal = z.number().min(0).max(20_000);
const id = z.string().min(1);

const read = { readOnlyHint: true, openWorldHint: false };
const add = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };
const change = { readOnlyHint: false, destructiveHint: true, openWorldHint: false };

function tool(name, description, inputSchema, annotations, method) {
  server.registerTool(name, { description, inputSchema, annotations }, async (args) => {
    try {
      const result = await tracker[method](args ?? {});
      return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
    } catch (err) {
      return { isError: true, content: [{ type: 'text', text: err.message }] };
    }
  });
}

tool('get_status', 'Check the connection, storage mode and record counts.', {}, read, 'getStatus');
tool('get_day', 'Food entries, totals, targets and remaining macros for one day.', { date: date.optional() }, read, 'getDay');
tool(
  'get_history',
  'Daily totals and averages over a date range.',
  { endDate: date.optional(), days: z.number().int().min(1).max(90).optional() },
  read,
  'getHistory'
);
tool(
  'search_foods',
  'Search saved foods, recipes and the built-in food catalog. Returns foodId values for log_food.',
  { query: z.string().min(1), limit: z.number().int().min(1).max(30).optional() },
  read,
  'searchFoods'
);
tool(
  'log_food',
  'Log a food. Either pass foodId (from search_foods) with amount and unit, or pass name and calories for a manual estimate.',
  {
    foodId: id.optional(),
    amount: z.number().positive().max(10_000).optional(),
    unit: z.string().optional(),
    name: z.string().min(1).optional(),
    calories: kcal.optional(),
    protein: grams.optional(),
    carbs: grams.optional(),
    fat: grams.optional(),
    fiber: grams.optional(),
    date: date.optional(),
    meal: meal.optional(),
    note: z.string().max(500).optional(),
  },
  add,
  'logFood'
);
tool(
  'update_log_entry',
  'Edit a logged entry. scale multiplies the portion (0.5 halves it); macro fields overwrite values.',
  {
    id,
    scale: z.number().positive().max(100).optional(),
    name: z.string().min(1).optional(),
    calories: kcal.optional(),
    protein: grams.optional(),
    carbs: grams.optional(),
    fat: grams.optional(),
    fiber: grams.optional(),
    date: date.optional(),
    meal: meal.optional(),
    note: z.string().max(500).optional(),
  },
  change,
  'updateLogEntry'
);
tool('delete_log_entry', 'Delete one logged entry by id.', { id }, change, 'deleteLogEntry');
tool(
  'get_weight_history',
  'Recent weigh-ins, newest first.',
  { limit: z.number().int().min(1).max(365).optional() },
  read,
  'getWeightHistory'
);
tool(
  'log_weight',
  'Record a weigh-in.',
  { weight: z.number().positive().max(1500), unit: z.enum(['kg', 'lb']), date: date.optional(), note: z.string().max(500).optional() },
  add,
  'logWeight'
);
tool('delete_weight', 'Delete one weigh-in by id.', { id }, change, 'deleteWeight');
tool('get_goals', 'Current calorie and macro goals.', {}, read, 'getGoals');
tool(
  'set_goals',
  'Change daily calorie and macro goals. Omitted fields keep their current value.',
  { calories: kcal.optional(), protein: grams.optional(), carbs: grams.optional(), fat: grams.optional(), fiber: grams.optional() },
  change,
  'setGoals'
);

await server.connect(new StdioServerTransport());
