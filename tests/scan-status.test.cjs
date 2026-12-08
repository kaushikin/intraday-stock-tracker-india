require('./load-ts.cjs');
const test=require('node:test'),assert=require('node:assert/strict'),{JSDOM}=require('jsdom');
const dom=new JSDOM('<html><body></body></html>',{url:'https://app.test',pretendToBeVisual:true});
for(const key of ['window','self','document','navigator','HTMLElement','Event'])Object.defineProperty(global,key,{configurable:true,value:dom.window[key]});
global.IS_REACT_ACT_ENVIRONMENT=true;
const React=require('react'),{act}=React,{createRoot}=require('react-dom/client'),Status=require('../components/ScanRunStatus.tsx').default;
test('phone scan keeps the screen awake only during work; completion and interruption remain distinct',async t=>{
 let requests=0,releases=0,unlock;
 Object.defineProperty(navigator,'wakeLock',{configurable:true,value:{request:async()=>{requests++;return {released:false,release:async()=>{releases++},addEventListener:(_,fn)=>unlock=fn};}}});
 const el=document.createElement('div'),root=createRoot(el);t.after(async()=>{await act(async()=>root.unmount());delete navigator.wakeLock;});
 const render=props=>act(async()=>root.render(React.createElement(Status,{busy:false,progress:'Candle history: 10 / 50',summary:'',...props})));
 await render({busy:true});assert.equal(requests,1);assert.match(el.textContent,/Keeping the screen awake/);assert.match(el.textContent,/Scan running/);assert.doesNotMatch(el.textContent,/Full scan completed/);
 await act(async()=>unlock());assert.doesNotMatch(el.textContent,/Keeping the screen awake/);
 await render({summary:'Scan incomplete · WAIT'});assert.equal(releases,1);assert.match(el.textContent,/Last progress: Candle history: 10 \/ 50/);
 await render({summary:'Full scan completed · 50/50 shares checked. 2 with data errors.'});assert.match(el.textContent,/50\/50/);assert.doesNotMatch(el.textContent,/Last progress/);assert.equal(requests,1);
});
test('late or denied wake locks never hold up a scan and late grants are released after unmount',async t=>{
 let grant,released=0;Object.defineProperty(navigator,'wakeLock',{configurable:true,value:{request:()=>new Promise(r=>grant=r)}});
 const el=document.createElement('div'),root=createRoot(el);t.after(()=>delete navigator.wakeLock);
 await act(async()=>root.render(React.createElement(Status,{busy:true,progress:'Loading',summary:''})));assert.match(el.textContent,/Scan running/);
 await act(async()=>root.unmount());await act(async()=>grant({release:async()=>released++}));assert.equal(released,1);
 const other=createRoot(el);navigator.wakeLock.request=async()=>{throw Error('denied')};await act(async()=>other.render(React.createElement(Status,{busy:true,progress:'Loading',summary:''})));assert.match(el.textContent,/Scan running/);await act(async()=>other.unmount());
});
