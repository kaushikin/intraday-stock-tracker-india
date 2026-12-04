import { NextRequest, NextResponse } from 'next/server';
import { personalStore, PersonalConflict } from '@/lib/personalStockStore';
import { personalItems } from '@/lib/personalStocks';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };
export async function GET() {
  try { return NextResponse.json({ success: true, book: await personalStore.read() }, { headers }); }
  catch { return NextResponse.json({ success: false, error: 'Personal list storage is unavailable or unreadable. Existing data has not been replaced.' }, { status: 503, headers }); }
}
export async function PUT(req: NextRequest) {
  const origin = req.headers.get('origin');
  if (origin && origin !== req.nextUrl.origin) return NextResponse.json({ success: false, error: 'Invalid request origin.' }, { status: 403, headers });
  let body;
  try {
    const text = await req.text(); if (text.length > 20000) throw Error('Personal list is too large.');
    body = JSON.parse(text); personalItems(body.items);
    if (!/^(empty|[a-f0-9-]{36})$/.test(body.expectedRevision || '')) throw Error('Reload the personal list before saving.');
  } catch (e) { return NextResponse.json({ success: false, error: e instanceof Error ? e.message : 'Invalid personal list.' }, { status: 400, headers }); }
  try { return NextResponse.json({ success: true, book: await personalStore.write(body.items, body.expectedRevision) }, { headers }); }
  catch (e) { return NextResponse.json({ success: false, error: e instanceof PersonalConflict ? e.message : 'Could not save the personal list. Reload to check its current contents.' }, { status: e instanceof PersonalConflict ? 409 : 503, headers }); }
}
