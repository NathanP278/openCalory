import { NextResponse } from 'next/server';
import { NO_STORE_HEADERS } from '@/lib/auth/sync-auth';
import { getSuiteBridgeKeySource } from '@/lib/auth/shortcut-auth';
import { isServerLocalOnlyEnv } from '@/lib/config/local-only';
import { detectSharedOpenLyftDb, getAllTrainingDays } from '@/lib/db/server-db';
import type { SuiteBridgeStatus } from '@/types/nutrition';

export const dynamic = 'force-dynamic';

export async function GET(): Promise<NextResponse> {
  if (isServerLocalOnlyEnv()) {
    const body: SuiteBridgeStatus = { configured: false, mode: 'file-only' };
    return NextResponse.json(body, { status: 200, headers: NO_STORE_HEADERS });
  }

  let trainingDaysCount = 0;
  try {
    trainingDaysCount = (await getAllTrainingDays()).length;
  } catch {
    trainingDaysCount = 0;
  }

  if (await detectSharedOpenLyftDb()) {
    const body: SuiteBridgeStatus = {
      configured: true,
      mode: 'shared-db',
      trainingDaysCount,
    };
    return NextResponse.json(body, { status: 200, headers: NO_STORE_HEADERS });
  }

  const keySource = getSuiteBridgeKeySource();
  if (keySource) {
    const body: SuiteBridgeStatus = {
      configured: true,
      mode: 'rest-bridge',
      bridgeKeySource: keySource,
      trainingDaysCount,
    };
    return NextResponse.json(body, { status: 200, headers: NO_STORE_HEADERS });
  }

  const body: SuiteBridgeStatus = {
    configured: false,
    mode: 'file-only',
    trainingDaysCount,
  };
  return NextResponse.json(body, { status: 200, headers: NO_STORE_HEADERS });
}
