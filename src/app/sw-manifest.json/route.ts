import { NextResponse } from 'next/server';
import { isServerLocalOnlyEnv } from '@/lib/config/local-only';
import { buildPrecacheManifest } from '@/lib/pwa/precache-manifest';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  const manifest = buildPrecacheManifest(process.cwd(), {
    localOnly: isServerLocalOnlyEnv(),
  });

  return NextResponse.json(manifest, {
    headers: {
      'Cache-Control': 'no-cache, no-store, must-revalidate',
    },
  });
}
