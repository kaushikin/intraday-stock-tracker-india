import { NextResponse } from 'next/server';
import { getIndianMarketStatus, istDateKey } from '@/lib/marketHours';
import { VERIFIED_CALENDARS } from '@/lib/tradingCalendar';
import { PAPER_LIMITS } from '@/lib/paperRisk';
export const dynamic = 'force-dynamic';
export function GET() {
 const now=new Date(),year=Number(istDateKey(now).slice(0,4));
 return NextResponse.json({configured:['ANGEL_API_KEY','ANGEL_CLIENT_CODE','ANGEL_PIN','ANGEL_TOTP_SECRET'].every(k=>!!process.env[k]),session:getIndianMarketStatus(now),calendarYear:year,calendarVerified:!!VERIFIED_CALENDARS[year],revision:process.env.NEXT_PUBLIC_APP_REVISION||'unknown',paperLimits:PAPER_LIMITS,executionMode:'PAPER_ONLY'}, {headers:{'Cache-Control':'no-store'}});
}
