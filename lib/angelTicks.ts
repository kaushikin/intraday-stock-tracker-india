import {MAX_QUOTE_AGE_MS} from './marketDataQuality';
export function decodeTick(data:Buffer,tokens:Map<string,string>,now:number){
 if(data.length!==51||data[0]!==1||data[1]!==1)return;
 const token=data.subarray(2,27).toString('ascii').replace(/\0+$/,'');
 const symbol=tokens.get(token),time=Number(data.readBigInt64LE(35)),paise=Number(data.readBigInt64LE(43));
 if(!symbol||!Number.isSafeInteger(paise)||paise<=0||time>now||now-time>MAX_QUOTE_AGE_MS)return;
 return {symbol,time,price:paise/100};
}
