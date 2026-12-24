import WebSocket from 'ws';
import {getAngelSession} from '@/lib/angel';
import {getCashInstruments} from '@/lib/cashInstruments';
import {nseCashProblem} from '@/lib/nseCashEvidence';
import {getNifty50Universe} from '@/lib/nifty50';
import {personalStore} from '@/lib/personalStockStore';
import {isIndianMarketOpen,istDateKey} from '@/lib/marketHours';
import {angelBudget} from '@/lib/angelRateLimit';
import {decodeTick} from '@/lib/angelTicks';
export const dynamic='force-dynamic';
export const runtime='nodejs';
export const maxDuration=300;
export async function GET(req:Request){
 const encoder=new TextEncoder();
 let close=()=>{};
 const stream=new ReadableStream<Uint8Array>({
 start(controller){
 let ended=false,socket:WebSocket|undefined,last=Date.now();
 const send=(value:object)=>{if(!ended)controller.enqueue(encoder.encode('data: '+JSON.stringify(value)+'\n\n'))};
 const ticks=new Map<string,{symbol:string,time:number,price:number}>(),times=new Map<string,number>();
 const heartbeat=setInterval(()=>{
 if(!isIndianMarketOpen())return finish('Market closed');
 if(Date.now()-last>30000)return finish('Feed interrupted');
 if(socket?.readyState===WebSocket.OPEN)socket.ping();
 send({state:'Connected · awaiting fresh ticks'});
 },10000);
 const observations:[string,number,number][]=[];
 const flush=setInterval(()=>{if(ticks.size){send({ticks:Array.from(ticks.values()),observations:observations.splice(0)});ticks.clear()}},500);
 const limit=setTimeout(()=>finish('Renewing feed'),240000);
 function finish(state:string,cancel=false){
 if(ended)return;
 if(!cancel)send({end:state});
 ended=true;clearInterval(heartbeat);clearInterval(flush);clearTimeout(limit);
 req.signal.removeEventListener('abort',close);
 socket?.terminate();if(!cancel)controller.close();
 }
 close=()=>finish('Disconnected',true);
 req.signal.addEventListener('abort',close,{once:true});
 async function connect(){
 if(!isIndianMarketOpen())return finish('Market closed');
 const [u,book,master]=await Promise.all([getNifty50Universe(),personalStore.read(),getCashInstruments()]);
 if(ended)return;
 if(u.asOf!==istDateKey()||u.members.length!==50)return finish('Membership unavailable');
 const tokens=new Map<string,string>();
 for(const symbol of new Set(['NIFTY',...u.members.map(m=>m.symbol),...book.items.map(m=>m.symbol)])){
 const c=master[symbol];if(!c||c.symbol!==symbol||c.asOf!==istDateKey()||nseCashProblem({...c,master:c.provenance},new Date()))continue;
 if(tokens.has(c.token))return finish('Ambiguous token');
 tokens.set(c.token,symbol);
 }
 if(tokens.size<2)return finish('Instrument verification unavailable');
 const session=await getAngelSession();
 if(!session.jwtToken||!session.feedToken||ended)return finish('Session unavailable');
 await angelBudget.acquire(req.signal);
 if(ended||!isIndianMarketOpen())return finish('Market closed');
 socket=new WebSocket('wss://smartapisocket.angelone.in/smart-stream',{handshakeTimeout:9000,perMessageDeflate:false,maxPayload:65536,headers:{Authorization:session.jwtToken,'x-api-key':process.env.ANGEL_API_KEY!,'x-client-code':process.env.ANGEL_CLIENT_CODE!,'x-feed-token':session.feedToken}});
 socket.on('error',()=>finish('Angel stream unavailable'));
 socket.on('close',()=>finish('Angel disconnected'));
 socket.on('pong',()=>{last=Date.now()});
 socket.on('open',()=>{
 socket!.send(JSON.stringify({correlationID:'ndprices01',action:1,params:{mode:1,tokenList:[{exchangeType:1,tokens:Array.from(tokens.keys())}]}}));
 send({state:'Subscribed · '+tokens.size+' instruments'});
 });
 socket.on('message',(data,binary)=>{
 if(ended)return;
 if(!binary){if(data.toString()==='pong'){last=Date.now();return}return finish('Subscription unavailable')}
 if(!Buffer.isBuffer(data)||!isIndianMarketOpen())return;
 const tick=decodeTick(data,tokens,Date.now());
 if(!tick||tick.time<(times.get(tick.symbol)||0))return;
 observations.push([tick.symbol,tick.time,tick.price]);last=Date.now();times.set(tick.symbol,tick.time);ticks.set(tick.symbol,tick);
 });
 }
 send({state:'Connecting to Angel One'});
 void connect().catch(()=>finish('Feed unavailable · check Data health'));
 },cancel(){close()}
 });
 return new Response(stream,{headers:{'Content-Type':'text/event-stream','Cache-Control':'private, no-store, no-transform','X-Accel-Buffering':'no'}});
}
