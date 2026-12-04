'use client';

import { useApp } from '@/contexts/AppContext';
import { formatPrice } from '@/lib/utils';
import { X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { describeQuote } from '@/lib/feedStatus';
import { quoteProblem } from '@/lib/marketDataQuality';

interface StockCardProps {
  symbol: string;
  showRemove?: boolean;
  onQuickTrade?: (symbol: string) => void;
}

export default function StockCard({ symbol, showRemove = true, onQuickTrade }: StockCardProps) {
  const { prices, removeFromWatchlist } = useApp();
  const data = prices[symbol];
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => { const tick = () => setNow(new Date()); tick(); const timer = setInterval(tick, 1000); return () => clearInterval(timer); }, []);
  const hasPrice = !!data && Number.isFinite(data.price) && data.price > 0;
  const change = data?.changePercent ?? data?.change;
  const isPositive = Number(change) >= 0;
  const status = now ? describeQuote(data, now) : { label: 'Checking', detail: 'Checking quote age.', healthy: false };
  const problem = now ? quoteProblem(data, now) : null;
  const stamp = data?.exchangeTime && Number.isFinite(Date.parse(data.exchangeTime)) ? new Date(data.exchangeTime).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST' : 'Missing';

  return (
    <div className="bg-zinc-900 rounded-2xl p-4 border border-zinc-800 flex items-center justify-between group">
      <div 
        className="flex-1 cursor-pointer" 
        onClick={() => onQuickTrade && onQuickTrade(symbol)}
      >
        <div className="font-semibold text-lg text-white tracking-tight">{symbol}</div>
        <div className="text-2xl font-mono text-white mt-1">
          {hasPrice ? `₹${formatPrice(data.price)}` : 'Unavailable'}
        </div>
        <p className="mt-1 text-xs text-zinc-400">NSE · Last traded price (LTP)</p>
        <p role="status" className={`mt-1 text-xs ${status.healthy ? 'text-teal-300' : 'text-amber-200'}`}>{hasPrice ? status.label : 'Unavailable'}{!status.healthy && ' · WAIT'}</p>
        {hasPrice && <p className="mt-1 text-xs text-zinc-400">Exchange time: {stamp}</p>}
        <p className="mt-1 text-xs text-amber-200">{problem || status.detail}</p>
      </div>

      <div className="flex flex-col items-end gap-1">
        <div className={`px-3 py-1 rounded-full text-sm font-medium flex items-center gap-1 ${
          isPositive 
            ? 'bg-emerald-500/10 text-emerald-400' 
            : 'bg-red-500/10 text-red-400'
        }`}>
          {Number.isFinite(change) ? `${isPositive ? '↑' : '↓'} ${Math.abs(change!).toFixed(2)}%` : 'Change unavailable'}
        </div>
        
        {showRemove && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              removeFromWatchlist(symbol);
            }}
            className="opacity-0 group-hover:opacity-100 p-1.5 hover:bg-zinc-800 rounded-lg transition-all"
          >
            <X className="w-4 h-4 text-zinc-500" />
          </button>
        )}
      </div>
    </div>
  );
}
