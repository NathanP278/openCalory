import { NextResponse } from 'next/server';
import { NO_STORE_HEADERS } from '@/lib/auth/sync-auth';
import { requireSuiteBridgeAuth } from '@/lib/auth/shortcut-auth';
import { requireNotServerLocalOnly } from '@/lib/config/server-local-only';
import { TrainingDaySummarySchema, WeightLogEntrySchema } from '@/lib/db/backup';
import {
  getAllCentralTables,
  mergeIncomingWeightLogs,
  upsertTrainingDays,
} from '@/lib/db/server-db';
import { runDiagnosedRoute } from '@/lib/server-diagnostics';
import type { TrainingDaySummary, WeightLogEntry } from '@/types/nutrition';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  return runDiagnosedRoute('suite_bridge', () => handlePost(request), {
    signal: request.signal,
  });
}

async function handlePost(request: Request): Promise<NextResponse> {
  const localOnlyError = requireNotServerLocalOnly();
  if (localOnlyError) return localOnlyError;

  const auth = requireSuiteBridgeAuth(request);
  if ('response' in auth) return auth.response;

  let rawBody: unknown;
  try {
    const text = await request.text();
    rawBody = text.trim() ? JSON.parse(text) : {};
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON request body.' },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    return NextResponse.json(
      { error: 'Expected a JSON object payload.' },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const body = rawBody as { weightLogs?: unknown[]; trainingDays?: unknown[] };

  const incomingWeights: WeightLogEntry[] = (Array.isArray(body.weightLogs) ? body.weightLogs : []).flatMap((w) => {
    const parsed = WeightLogEntrySchema.safeParse(w);
    return parsed.success ? [parsed.data] : [];
  });

  const validDays: TrainingDaySummary[] = (Array.isArray(body.trainingDays) ? body.trainingDays : []).flatMap((td) => {
    const parsed = TrainingDaySummarySchema.safeParse(td);
    return parsed.success ? [parsed.data] : [];
  });

  try {
    const mergedWeights = await mergeIncomingWeightLogs(incomingWeights);
    const mergedTrainingDays = await upsertTrainingDays(validDays);
    const all = await getAllCentralTables();
    return NextResponse.json(
      {
        ok: true,
        mergedWeights,
        mergedTrainingDays,
        weightLogs: all.tables.weightLogs,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (err: unknown) {
    console.error('Failed to process openSuite bridge sync:', err);
    return NextResponse.json(
      { error: 'Failed to process openSuite bridge sync.' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
