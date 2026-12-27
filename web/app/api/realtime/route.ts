import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

// Tells the CLI and the phone where to meet. Both values are public: the key
// only opens Realtime, and everything sent through it is encrypted end to end.
export function GET() {
  const url = process.env.REALTIME_URL;
  const key = process.env.REALTIME_KEY;
  if (!url || !key) {
    return NextResponse.json({ error: 'Realtime is not configured' }, { status: 503 });
  }
  return NextResponse.json({ url, key }, { headers: { 'Cache-Control': 'no-store' } });
}
