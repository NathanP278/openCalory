import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  ensureServerSchema,
  getAllCentralTables,
  getAllTrainingDays,
  getLibsqlClient,
  resetServerDbForTests,
} from '@/lib/db/server-db';
import { POST as bridgePost } from '@/app/api/suite/bridge/route';
import { GET as statusGet } from '@/app/api/suite/status/route';
import {
  exportWeightHandoffJson,
  importOpenLyftWeights,
  parseSuiteWeightDeepLink,
} from '@/lib/suite/handoff';
import { resolveGoalsForDate } from '@/lib/nutrition/goals';
import { db } from '@/lib/db/opencalory-db';
import type { TrainingDaySummary, UserGoals, WeightLogEntry } from '@/types/nutrition';

const ORIGINAL_ENV = { ...process.env };

beforeEach(async () => {
  resetServerDbForTests();
  process.env = { ...ORIGINAL_ENV };
  delete process.env.OPENSUITE_BRIDGE_KEY;
  delete process.env.SHORTCUT_API_KEY;
  delete process.env.LOCAL_ONLY;
  delete process.env.NEXT_PUBLIC_LOCAL_ONLY;
  await db.weightLogs.clear();
  await db.trainingDays.clear();
});

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
  resetServerDbForTests();
});

describe('openSuite server capability & bridge API', () => {
  it('advertises opensuite_weight_source_openlyft=1 in server_metadata on schema init', async () => {
    await ensureServerSchema();
    const res = await getLibsqlClient().execute(
      "SELECT value FROM server_metadata WHERE key = 'opensuite_weight_source_openlyft'"
    );
    expect((res.rows[0] as Record<string, unknown>)?.value).toBe('1');
  });

  it('POST /api/suite/bridge authenticates via OPENSUITE_BRIDGE_KEY (or SHORTCUT_API_KEY fallback) and merges weights + trainingDays', async () => {
    process.env.OPENSUITE_BRIDGE_KEY = 'suite-secret-key';

    const unauth = await bridgePost(
      new Request('http://localhost/api/suite/bridge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      })
    );
    expect(unauth.status).toBe(401);

    const sampleWeight: WeightLogEntry = {
      id: 'w_ol_1',
      date: '2026-12-14',
      weightKg: 78.8,
      source: 'openlyft',
      recordedAt: '2026-12-14T08:00:00.000Z',
      createdAt: 1700000000000,
      updatedAt: 1700000001000,
    };
    const sampleDay: TrainingDaySummary = {
      id: '2026-12-14',
      date: '2026-12-14',
      sessionCount: 1,
      durationSec: 3200,
      workingSets: 18,
      volumeKg: 10240,
      primaryMuscles: ['chest', 'back'],
      sessionNames: ['Upper Power'],
      updatedAt: 1700000002000,
    };

    const res = await bridgePost(
      new Request('http://localhost/api/suite/bridge', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer suite-secret-key',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          weightLogs: [sampleWeight],
          trainingDays: [sampleDay],
        }),
      })
    );

    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      ok: boolean;
      mergedWeights: number;
      mergedTrainingDays: number;
      weightLogs: WeightLogEntry[];
    };
    expect(json.ok).toBe(true);
    expect(json.mergedWeights).toBe(1);
    expect(json.mergedTrainingDays).toBe(1);
    expect(json.weightLogs).toHaveLength(1);
    expect(json.weightLogs[0].source).toBe('openlyft');

    const storedDays = await getAllTrainingDays();
    expect(storedDays).toHaveLength(1);
    expect(storedDays[0].sessionNames).toEqual(['Upper Power']);

    const all = await getAllCentralTables();
    expect(all.tables.trainingDays).toHaveLength(1);
  });

  it('GET /api/suite/status detects shared-db when ol_workouts exists and rest-bridge when bridge key is set', async () => {
    const fileOnlyRes = await statusGet();
    expect((await fileOnlyRes.json()).mode).toBe('file-only');

    process.env.OPENSUITE_BRIDGE_KEY = 'secret';
    const bridgeRes = await statusGet();
    const bridgeJson = await bridgeRes.json();
    expect(bridgeJson.mode).toBe('rest-bridge');
    expect(bridgeJson.bridgeKeySource).toBe('OPENSUITE_BRIDGE_KEY');

    await ensureServerSchema();
    await getLibsqlClient().execute(
      'CREATE TABLE IF NOT EXISTS ol_workouts (id TEXT PRIMARY KEY)'
    );
    const sharedRes = await statusGet();
    expect((await sharedRes.json()).mode).toBe('shared-db');
  });
});

describe('openSuite Tier 3 handoff & Training-Day cycling', () => {
  it('validates deep-link weight handoff params safely', () => {
    expect(parseSuiteWeightDeepLink('?suiteImport=weight&kg=78.8&date=2026-12-14')).toEqual({
      weightKg: 78.8,
      date: '2026-12-14',
    });
    expect(parseSuiteWeightDeepLink('?suiteImport=weight&kg=5&date=2026-12-14')).toBeNull();
    expect(parseSuiteWeightDeepLink('?suiteImport=weight&kg=78.8&date=2026-02-31')).toBeNull();
    expect(parseSuiteWeightDeepLink('?foo=bar')).toBeNull();
  });

  it('exports & imports openLyft weight handoff JSON with last-write-wins merge', async () => {
    const entry: WeightLogEntry = {
      id: 'w_suite_1',
      date: '2026-12-14',
      weightKg: 77.5,
      source: 'openlyft',
      recordedAt: '2026-12-14T07:00:00.000Z',
      createdAt: 1000,
      updatedAt: 2000,
    };
    const json = exportWeightHandoffJson([entry]);
    const res1 = await importOpenLyftWeights(json);
    expect(res1).toEqual({ imported: 1, updated: 0 });

    const updatedJson = exportWeightHandoffJson([{ ...entry, weightKg: 78.1, updatedAt: 3000 }]);
    const res2 = await importOpenLyftWeights(updatedJson);
    expect(res2).toEqual({ imported: 0, updated: 1 });
    expect((await db.weightLogs.get('w_suite_1'))?.weightKg).toBe(78.1);
  });

  it('applies Training-Day macro targets when trainingDayCyclingEnabled is true and isTrainingDay is true', () => {
    const goals: UserGoals = {
      id: 'active',
      dailyCalories: 2000,
      proteinG: 150,
      carbsG: 200,
      fatG: 65,
      fiberG: 30,
      micronutrientTargets: {},
      trainingDayCyclingEnabled: true,
      trainingDayTargets: { calories: 2300, proteinG: 160, carbsG: 260, fatG: 68, fiberG: 34 },
      updatedAt: 1000,
    };

    const restResolved = resolveGoalsForDate(goals, '2026-12-14', { isTrainingDay: false });
    expect(restResolved.dailyCalories).toBe(2000);

    const trainResolved = resolveGoalsForDate(goals, '2026-12-14', { isTrainingDay: true });
    expect(trainResolved.dailyCalories).toBe(2300);
    expect(trainResolved.carbsG).toBe(260);
  });
});
