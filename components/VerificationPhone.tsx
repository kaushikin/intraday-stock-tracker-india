'use client';
import {useState} from 'react';
async function post(action:string,subscription?:PushSubscription){
 const r=await fetch('/api/niftydesk/verification',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,subscription})});
 if(!r.ok)throw Error();
 return r.json();
}
export default function VerificationPhone(){
 const [message,set]=useState(''),[busy,lock]=useState(false);
 async function enable(cancel=false){
 lock(true);
 try{
 if(cancel){await post('cancel');set('Report notification cancelled.');return}
 if(!('Notification' in window&&'serviceWorker' in navigator&&'PushManager' in window)){
 set('Open this page in Chrome on Android, or add it to your iPhone Home Screen and open it there.');return}
 if(await Notification.requestPermission()!=='granted'){set('Allow notifications for this site in your phone settings.');return}
 const {key}=await post('key');
 await navigator.serviceWorker.register('/sw.js');
 const reg=await navigator.serviceWorker.ready;
 const sub=await reg.pushManager.getSubscription()||await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
 await post('enable',sub);
 set('Registered. Check for the test notification. If missing, check browser and phone notification settings.');
 }catch{set('Could not confirm registration. Check sign-in, notification permissions and the verification time.')}
 finally{lock(false)}
 }
 return <div className="space-y-2 text-sm">
 <p>One report after the scan. Prices and issues may appear on your lock screen. Enabling replaces the previous phone.</p>
 <button className="scanner-primary" disabled={busy} onClick={()=>void enable()}>Notify me on this phone</button>{' '}
 <button className="underline p-2" disabled={busy} onClick={()=>void enable(true)}>Cancel report alert</button>
 <p role="status">{message}</p></div>
}
