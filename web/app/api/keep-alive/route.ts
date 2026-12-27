import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

// Supabase pauses free projects that get no traffic. Vercel Cron calls this
// daily (see vercel.json) so the database always has a recent query.
export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    return NextResponse.json({ ok: false, error: 'Supabase not configured' }, { status: 500 });
  }

  const { error } = await createClient(url, key).from('profiles').select('id').limit(1);
  if (error) {
    console.error('[keep-alive] Supabase ping failed:', error.message);
    return NextResponse.json({ ok: false }, { status: 503 });
  }
  return NextResponse.json({ ok: true });
}
