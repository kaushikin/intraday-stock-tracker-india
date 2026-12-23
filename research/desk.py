"""Offline NSE research only. No broker credentials, order endpoints or journal access."""
import json, os, sys, runpy, math, subprocess, re
from pathlib import Path
from types import SimpleNamespace
from datetime import datetime
from zoneinfo import ZoneInfo
import pandas as pd
from qlib.contrib.model.linear import LinearModel
from nautilus_trader.indicators import ExponentialMovingAverage, AverageTrueRange
ROOT=Path(__file__).resolve().parents[2]
DATA=ROOT/'nd-private'
TA=ROOT/'nd-ta'
if subprocess.check_output(['git','-C',str(TA),'rev-parse','HEAD'],text=True).strip()!='7c37249f808f9c169ad2198dc384166e7ca7adf9':
    raise RuntimeError('Verify TradingAgents version')
def node(side):
    return runpy.run_path(str(TA/f'tradingagents/agents/researchers/{side}_researcher.py'))['create_'+side+'_researcher']
bull,bear=node('bull'),node('bear')
def features(bars):
    fast,slow,atr=ExponentialMovingAverage(5),ExponentialMovingAverage(20),AverageTrueRange(14)
    result=[]
    for i,b in enumerate(bars):
        c=b['close']
        fast.update_raw(c);slow.update_raw(c);atr.update_raw(b['high'],b['low'],c)
        if i>=20:
            vol=sum(x['volume'] for x in bars[i-20:i])/20
            result.append([100*(fast.value/slow.value-1),100*(c/bars[i-5]['close']-1),100*atr.value/c,min(5,b['volume']/vol) if vol else 0])
    return result
class Dataset:
    def __init__(self,train,target,test):
        self.train=pd.concat({'feature':pd.DataFrame(train),'label':pd.DataFrame(target)},axis=1)
        self.test=pd.DataFrame(test)
    def prepare(self,segment,**kw):
        return self.train if segment=='train' else self.test
def rank(bars,x,i):
    train=[];target=[]
    for s,a in bars.items():
        for k in range(20,i):
            train.append(x[s][k-20]);target.append(100*(a[k+1]['close']/a[k+1]['open']-1))
    ds=Dataset(train,target,[x[s][i-20] for s in bars])
    model=LinearModel(estimator='ridge',alpha=10,fit_intercept=True).fit(ds)
    return dict(zip(bars,map(float,model.predict(ds))))
class EvidenceAdapter:
    """Local deterministic completion provider for TradingAgents researcher nodes."""
    def __init__(self,positive,negative):
        self.cases=[positive,negative]
    def invoke(self,prompt):
        side=0 if 'You are a Bull Analyst' in prompt else 1
        return SimpleNamespace(content=' '.join(self.cases[side]) or 'No supporting evidence in this snapshot.')
def context(row):
    # These observations are current only. Never mix them into historical training.
    votes=[]
    for n in row['notes']:
        if n['kind']=='Fundamentals':
            for label,num in re.findall(r'(Sales|Revenue|Net Profit) ₹[-.0-9]+ cr \(([-.0-9]+)% YoY\)',n['note']):
                votes.append((float(num),label+' '+num+'% YoY'))
        if n['kind']=='Ownership':
            for label,num in re.findall(r'(FIIs|DIIs) [0-9.]+% \(([-.0-9]+) pp\)',n['note']):
                votes.append((float(num),label+' ownership '+num+' pp'))
    return votes
def debate(v,row):
    trend,mom,atr,vol=v
    yes=[];no=[]
    for val,name in [(trend,'5 vs 20-session EMA'),(mom,'Five-session move')]:
        (yes if val>0 else no).append(f'{name} {val:+.2f}%.')
    if vol>=1.2:(yes if mom>0 else no).append(f'Volume {vol:.1f}× normal.')
    no.append(f'True range averages {atr:.2f}% of price.')
    if row['tone'] in ('Positive','Negative','Mixed'):
        if row['tone']!='Negative':yes.append('Positive filing language.')
        if row['tone']!='Positive':no.append('Negative filing language.')
    for value,reason in context(row):
        if value:(yes if value>0 else no).append(reason+'.')
    adapter=EvidenceAdapter(yes,no)
    state=dict(investment_debate_state={'count':0},market_report=str(v),sentiment_report=row['tone'],news_report=str(row['notes']),fundamentals_report=str(row['notes']))
    for agent in (bull,bear):state.update(agent(adapter)(state))
    d=state['investment_debate_state']
    return d['bull_history'].strip(),d['bear_history'].strip()
def fees(a,b,q):
    brokerage=sum(min(max(5,min(20,p*q*.001)),q*(.25 if p<=10 else p*.025)) for p in (a,b))
    return math.ceil(((brokerage+(a+b)*q*.00003171)*1.18+b*q*.00025+a*q*.00003)*100)/100
def simulate(b,atr,balance,month):
    # Opening price plus 5 bps slippage. Never use high/low to select or size a trade.
    a=b['open']*1.0005
    stop=a*(1-max(.01,atr/100))
    if stop<=0:return None
    q=int(min(10000,balance)/a)
    q=min(q,int(100/(a-stop)))
    while q>0 and ((a-stop*.9995)*q+fees(a,stop*.9995,q)>min(100,200,1000+month) or a*q+fees(a,stop,q)>min(balance,10000)):q-=1
    if q<=0:return None
    target=a+2*(a-stop)
    reason,price=('stop',stop) if b['low']<=stop else ('target',target) if b['high']>=target else ('close',b['close'])
    exit=price*.9995;cost=fees(a,exit,q)
    return dict(day=b['day'],qty=q,entry=round(a,3),exit=round(exit,3),fees=cost,net=round((exit-a)*q-cost,2),reason=reason)
def summary(trades):
    net=peak=dd=streak=worst=0
    for t in trades:
        net+=t['net'];peak=max(net,peak);dd=max(dd,peak-net)
        streak=streak+1 if t['net']<0 else 0;worst=max(streak,worst)
    return dict(net=round(net,2),drawdown=round(dd,2),lossStreak=worst,wins=sum(t['net']>0 for t in trades),losses=sum(t['net']<0 for t in trades),fees=round(sum(t['fees'] for t in trades),2),trades=trades)
def build(data):
    rows=data['rows'];blocked=[];bars={}
    assert set(rows)==set(data['symbols'])
    for s,row in rows.items():
        b=row['bars'][-80:]
        if row.get('error') or len(b)!=80 or b[-1]['day']!=data['session']:
            blocked.append(dict(symbol=s,reason=row.get('error') or 'Insufficient current history'));continue
        bars[s]=b
    assert len(bars)>=2
    days=[b['day'] for b in next(iter(bars.values()))]
    assert days==sorted(set(days)) and all([b['day'] for b in a]==days for a in bars.values())
    x={s:features(a) for s,a in bars.items()}
    books={'Qlib ridge':[],'Five-day momentum':[]}
    for i in range(49,80):
        scores=rank(bars,x,i)
        if i==79:break
        for name,trades in books.items():
            values=scores if name=='Qlib ridge' else {s:x[s][i-20][1] for s in bars}
            s=max(values,key=values.get)
            if values[s]<=0:continue
            b=bars[s][i+1]
            t=simulate(b,x[s][i-20][2],10000+sum(t['net'] for t in trades),sum(t['net'] for t in trades if t['day'][:7]==b['day'][:7]))
            if t:trades.append(dict(symbol=s,**t))
    ranked=[]
    for s in sorted(scores,key=scores.get,reverse=True):
        r=rows[s];v=x[s][-1];up,down=debate(v,r)
        ranked.append(dict(symbol=s,score=round(scores[s],4),personal=r['personal'],bull=up,bear=down,close=bars[s][-1]['close'],tone=r['tone'],notes=r['notes'],watch=scores[s]>0 and v[0]>0 and v[1]>0 and r['tone'] not in ('Negative','Mixed')))
    for i,r in enumerate(ranked):
        votes=context(rows[r['symbol']])
        r['priority']=round(80*(1-i/(len(ranked)-1))+sum(2 if v>0 else -2 if v<0 else 0 for v,_ in votes)+{'Positive':4,'Negative':-4}.get(r['tone'],0),2)
    ranked.sort(key=lambda r:r['priority'],reverse=True)
    return {**{k:data[k] for k in ['day','session','mode','at','macro','flow']},'ranked':ranked,'blocked':blocked,'strategies':{k:summary(v) for k,v in books.items()}}
def review(prior,report):
    if prior['session']>=report['session'] or prior['day']!=report['day'] or report['day']!=report['session']:
        raise ValueError('Mismatched sessions')
    closing={r['symbol']:r['close'] for r in report['ranked']}
    return [dict(symbol=r['symbol'],change=round(100*(closing[r['symbol']]/r['close']-1),2) if r['symbol'] in closing else None) for r in prior['ranked'] if r['watch']][:5]
def main():
    os.umask(0o077)
    day=datetime.now(ZoneInfo('Asia/Kolkata')).date().isoformat()
    mode=sys.argv[1];assert mode in ('morning','close')
    report=build(json.loads((DATA/f'{day}-{mode}.json').read_text()))
    if mode=='close':
        saved=DATA/f'{day}-morning-report.json'
        if saved.exists():report['review']=review(json.loads(saved.read_text()),report)
    for suffix in [mode+'-report','report']:
        (DATA/f'{day}-{suffix}.json').write_text(json.dumps(report,allow_nan=False))
    print(len(report['ranked']),'ranked',len(report['blocked']),'excluded')
if __name__=='__main__':main()
