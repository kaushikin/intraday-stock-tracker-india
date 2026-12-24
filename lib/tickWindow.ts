export type TickPoint={symbol:string,time:number,price:number}
type Window={start:number,open:number,high:number,low:number,close:number,last:number,continuous:boolean}
// LTP observations have no trade volume. Never substitute these for verified history.
export function tickWindows(){
 const active=new Map<string,Window>()
 return (t:TickPoint)=>{
 const start=Math.floor(t.time/300000)*300000,prev=active.get(t.symbol)
 if(!Number.isFinite(t.price)||t.price<=0||!Number.isSafeInteger(t.time))return
 if(prev&&prev.last>t.time){prev.continuous=false;return}
 const near=!!prev&&t.time-prev.last<=10000
 if(!prev||start!==prev.start){
 active.set(t.symbol,{start,open:t.price,high:t.price,low:t.price,close:t.price,last:t.time,continuous:near})
 if(near&&prev?.continuous&&start===prev.start+300000)return prev
 }else{
 prev.continuous&&=near
 prev.high=Math.max(prev.high,t.price)
 prev.low=Math.min(prev.low,t.price)
 prev.close=t.price
 prev.last=t.time
 }
 }
}
