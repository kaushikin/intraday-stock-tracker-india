import {NextResponse} from 'next/server';
import {alertRedis} from '@/lib/goldPetalAlertStore';
import {personalStoreKey} from '@/lib/personalStockStore';
export const dynamic='force-dynamic';
export async function GET(){
 try{
 const raw=await alertRedis(['GET',personalStoreKey()+':check:20261224:result']);
 return NextResponse.json({report:raw?JSON.parse(raw):null},{headers:{'Cache-Control':'private, no-store'}})
 }catch{return NextResponse.json({error:'Report unavailable'},{status:503})}
}
