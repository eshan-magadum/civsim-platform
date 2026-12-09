'use client';

import { useCallback, useEffect, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, LineChart, ShieldCheck, XCircle } from 'lucide-react';
import { formatCents } from '@civsim/shared';
import { apiFetch } from '@/lib/api';
import { getSocket } from '@/lib/socket';

interface Listing {
  id: string;
  symbol: string;
  lastPriceCents: number;
  prevCloseCents: number;
  dayHighCents: number;
  dayLowCents: number;
  volume24h: number;
  company: { name: string; sector: string; city: { name: string } };
}

interface OrderBookLevel {
  priceCents: number;
  quantity: number;
  orders: number;
}

interface TradeItem {
  id: string;
  priceCents: number;
  quantity: number;
  executedAt: string;
}

interface CandleItem {
  id: string;
  bucketStart: string;
  openCents: number;
  highCents: number;
  lowCents: number;
  closeCents: number;
  volume: number;
}

interface Portfolio {
  balanceCents: number;
  escrowCents: number;
  holdings: Array<{
    id: string;
    quantity: number;
    lockedQty: number;
    avgCostCents: number;
    listing: { symbol: string; lastPriceCents: number; company: { name: string } };
  }>;
  openOrders: Array<{
    id: string;
    side: string;
    type: string;
    priceCents: number;
    quantity: number;
    filledQty: number;
    status: string;
    listing: { symbol: string };
  }>;
}

export default function ExchangePage() {
  const [listings, setListings] = useState<Listing[]>([]);
  const [symbol, setSymbol] = useState('AERO');
  const [timeframe, setTimeframe] = useState<'15m' | '1H' | '1D' | '1W'>('1H');
  const [bids, setBids] = useState<OrderBookLevel[]>([]);
  const [asks, setAsks] = useState<OrderBookLevel[]>([]);
  const [trades, setTrades] = useState<TradeItem[]>([]);
  const [candles, setCandles] = useState<CandleItem[]>([]);
  const [portfolio, setPortfolio] = useState<Portfolio | null>(null);

  const [side, setSide] = useState<'BUY' | 'SELL'>('BUY');
  const [orderType, setOrderType] = useState<'LIMIT' | 'MARKET'>('LIMIT');
  const [priceDollars, setPriceDollars] = useState('142.50');
  const [quantity, setQuantity] = useState('10');
  const [submitting, setSubmitting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadMarket = useCallback(async (sym: string) => {
    try {
      const [allListings, ob, candleRes] = await Promise.all([
        apiFetch<Listing[]>('/api/exchange/listings'),
        apiFetch<{ listing: Listing; bids: OrderBookLevel[]; asks: OrderBookLevel[]; recentTrades: TradeItem[] }>(
          `/api/exchange/listings/${sym}/orderbook`
        ),
        apiFetch<{ candles: CandleItem[] }>(`/api/exchange/listings/${sym}/candles`),
      ]);
      setListings(allListings);
      setBids(ob.bids);
      setAsks(ob.asks);
      setTrades(ob.recentTrades);
      setCandles(candleRes.candles);
    } catch {
      // Ignore transient errors
    }
    apiFetch<Portfolio>('/api/exchange/portfolio')
      .then(setPortfolio)
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadMarket(symbol);
    const sock = getSocket();
    sock.emit('join:market', symbol);
    sock.on('market:update', (payload: { symbol: string }) => {
      if (payload.symbol === symbol) {
        loadMarket(symbol);
        window.dispatchEvent(new Event('civsim:refresh-me'));
      }
    });
    return () => {
      sock.emit('leave:market', symbol);
      sock.off('market:update');
    };
  }, [symbol, loadMarket]);

  const activeListing = listings.find((l) => l.symbol === symbol);
  const maxBidQty = Math.max(1, ...bids.slice(0, 6).map((b) => b.quantity));
  const maxAskQty = Math.max(1, ...asks.slice(0, 6).map((a) => a.quantity));

  const estNotionalCents =
    orderType === 'LIMIT'
      ? Math.round(Number(priceDollars || 0) * 100) * Number(quantity || 0)
      : (activeListing?.lastPriceCents ?? 0) * Number(quantity || 0);

  async function submitOrder(e: React.FormEvent) {
    e.preventDefault();
    setStatusMsg(null);
    setSubmitting(true);
    try {
      const payload = {
        symbol,
        side,
        type: orderType,
        quantity: Number(quantity),
        ...(orderType === 'LIMIT' ? { priceCents: Math.round(Number(priceDollars) * 100) } : {}),
      };
      const res = await apiFetch<{ order: { status: string; filledQty: number } }>('/api/exchange/orders', {
        method: 'POST',
        idempotencyKey: `ord-${symbol}-${Date.now()}`,
        body: JSON.stringify(payload),
      });
      setStatusMsg({
        type: 'ok',
        text: `Order ${res.order.status} (filled: ${res.order.filledQty}/${quantity})`,
      });
      window.dispatchEvent(new Event('civsim:refresh-me'));
      await loadMarket(symbol);
    } catch (err) {
      setStatusMsg({ type: 'err', text: (err as Error).message });
    } finally {
      setSubmitting(false);
    }
  }

  async function cancelOrder(orderId: string) {
    try {
      await apiFetch(`/api/exchange/orders/${orderId}`, { method: 'DELETE' });
      window.dispatchEvent(new Event('civsim:refresh-me'));
      await loadMarket(symbol);
    } catch (err) {
      setStatusMsg({ type: 'err', text: (err as Error).message });
    }
  }

  return (
    <div className="space-y-6">
      {/* Sleek Ticker Strip */}
      <div className="flex items-center gap-3 overflow-x-auto pb-1">
        {listings.map((l) => {
          const diff = l.lastPriceCents - l.prevCloseCents;
          const up = diff >= 0;
          const selected = l.symbol === symbol;
          return (
            <button
              key={l.id}
              onClick={() => {
                setSymbol(l.symbol);
                setPriceDollars((l.lastPriceCents / 100).toFixed(2));
              }}
              className={`shrink-0 rounded-2xl px-4 py-3 border text-left transition min-w-[148px] ${
                selected
                  ? 'border-[#ea6d2f]/70 bg-gradient-to-br from-[#ea6d2f]/20 to-[#171310] shadow-lg shadow-[#ea6d2f]/15'
                  : 'border-white/[0.07] bg-[#171310] hover:border-white/20'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-extrabold text-sm tracking-tight">{l.symbol}</span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-bold flex items-center tabular-nums ${
                    up ? 'bg-emerald-500/15 text-emerald-400' : 'bg-rose-500/15 text-rose-400'
                  }`}
                >
                  {up ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
                  {Math.abs((diff / (l.prevCloseCents || 1)) * 100).toFixed(2)}%
                </span>
              </div>
              <div className="text-sm font-bold text-[#f5efe8] mt-1 tabular-nums">
                {formatCents(l.lastPriceCents)}
              </div>
            </button>
          );
        })}
      </div>

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Left 70%: Hybrid Chart + Visual Depth Order Book */}
        <div className="lg:col-span-8 space-y-6">
          <div className="fintech-card rounded-3xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-xs uppercase tracking-widest text-[#ea6d2f] font-semibold flex items-center gap-1.5">
                  <LineChart className="w-3.5 h-3.5" />
                  CivSim Global Exchange
                </div>
                <div className="flex items-baseline gap-3 mt-1">
                  <h1 className="text-2xl font-extrabold tracking-tight">
                    {activeListing ? `${activeListing.company.name} (${activeListing.symbol})` : symbol}
                  </h1>
                  {activeListing && (
                    <span className="text-2xl font-extrabold text-[#f5efe8] tabular-nums">
                      {formatCents(activeListing.lastPriceCents)}
                    </span>
                  )}
                </div>
                <div className="text-xs text-[#8c7f75] mt-1 tabular-nums">
                  {activeListing?.company.sector} • {activeListing?.company.city.name} • 24h Vol:{' '}
                  <strong className="text-[#e7ddd4]">{activeListing?.volume24h ?? 0}</strong> • Range:{' '}
                  {activeListing ? `${formatCents(activeListing.dayLowCents)} – ${formatCents(activeListing.dayHighCents)}` : '—'}
                </div>
              </div>

              {/* Timeframe Switcher Pills (matching Image 3) */}
              <div className="flex items-center gap-1.5 rounded-full bg-black/40 p-1 border border-white/[0.06]">
                {(['15m', '1H', '1D', '1W'] as const).map((tf) => (
                  <button
                    key={tf}
                    type="button"
                    onClick={() => setTimeframe(tf)}
                    className={`px-3.5 py-1 rounded-full text-xs font-semibold transition ${
                      timeframe === tf
                        ? 'bg-[#2a221d] text-white shadow'
                        : 'text-[#8c7f75] hover:text-white'
                    }`}
                  >
                    {tf}
                  </button>
                ))}
              </div>
            </div>

            <HybridCandlestickAreaChart candles={candles} />
          </div>

          {/* Visual Order Book with Depth Bars + Recent Trades */}
          <div className="fintech-card rounded-3xl p-6">
            <div className="grid md:grid-cols-12 gap-5">
              <div className="md:col-span-4">
                <div className="flex items-center justify-between text-xs font-bold text-emerald-400 mb-3">
                  <span>BIDS (BUY)</span>
                  <span className="text-[#8c7f75] font-medium">Qty</span>
                </div>
                <div className="space-y-1.5 text-xs tabular-nums">
                  {bids.slice(0, 6).map((b, i) => {
                    const pct = Math.min(100, Math.round((b.quantity / maxBidQty) * 100));
                    return (
                      <button
                        key={i}
                        onClick={() => setPriceDollars((b.priceCents / 100).toFixed(2))}
                        className="relative w-full overflow-hidden flex justify-between items-center px-3 py-2 rounded-xl bg-black/35 border border-white/[0.04] hover:border-emerald-400/40 transition text-left"
                      >
                        <span
                          className="absolute inset-y-0 left-0 bg-emerald-500/18 pointer-events-none"
                          style={{ width: `${pct}%` }}
                        />
                        <span className="relative z-10 text-emerald-300 font-bold">
                          {formatCents(b.priceCents)}
                        </span>
                        <span className="relative z-10 text-[#f5efe8] font-medium">{b.quantity}</span>
                      </button>
                    );
                  })}
                  {bids.length === 0 && <div className="text-[#786c63] text-xs">No resting bids</div>}
                </div>
              </div>

              <div className="md:col-span-4">
                <div className="flex items-center justify-between text-xs font-bold text-[#fb923c] mb-3">
                  <span>ASKS (SELL)</span>
                  <span className="text-[#8c7f75] font-medium">Qty</span>
                </div>
                <div className="space-y-1.5 text-xs tabular-nums">
                  {asks.slice(0, 6).map((a, i) => {
                    const pct = Math.min(100, Math.round((a.quantity / maxAskQty) * 100));
                    return (
                      <button
                        key={i}
                        onClick={() => setPriceDollars((a.priceCents / 100).toFixed(2))}
                        className="relative w-full overflow-hidden flex justify-between items-center px-3 py-2 rounded-xl bg-black/35 border border-white/[0.04] hover:border-[#ea6d2f]/50 transition text-left"
                      >
                        <span
                          className="absolute inset-y-0 right-0 bg-[#ea6d2f]/20 pointer-events-none"
                          style={{ width: `${pct}%` }}
                        />
                        <span className="relative z-10 text-[#fb923c] font-bold">
                          {formatCents(a.priceCents)}
                        </span>
                        <span className="relative z-10 text-[#f5efe8] font-medium">{a.quantity}</span>
                      </button>
                    );
                  })}
                  {asks.length === 0 && <div className="text-[#786c63] text-xs">No resting asks</div>}
                </div>
              </div>

              <div className="md:col-span-4">
                <div className="flex items-center justify-between text-xs font-bold text-[#b5a99f] mb-3">
                  <span>RECENT TRADES</span>
                  <span className="text-[#8c7f75] font-medium">Size</span>
                </div>
                <div className="space-y-1.5 text-xs max-h-[210px] overflow-y-auto tabular-nums">
                  {trades.slice(0, 7).map((t) => (
                    <div
                      key={t.id}
                      className="flex justify-between items-center px-3 py-2 rounded-xl bg-white/[0.03] border border-white/[0.04]"
                    >
                      <span className="text-[#f5efe8] font-bold">{formatCents(t.priceCents)}</span>
                      <span className="text-emerald-400 font-semibold">{t.quantity} sh</span>
                    </div>
                  ))}
                  {trades.length === 0 && <div className="text-[#786c63]">No trades yet</div>}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right 30%: Copper-Glow Order Ticket & Holdings */}
        <div className="lg:col-span-4 space-y-5">
          <div className="copper-glow-card rounded-3xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs uppercase tracking-widest text-[#e7ddd4] font-bold">
                Order Ticket
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] text-emerald-300">
                <ShieldCheck className="w-3.5 h-3.5" /> Escrow Protected
              </span>
            </div>

            <div className="flex rounded-full bg-black/50 p-1 border border-white/10">
              <button
                type="button"
                onClick={() => setSide('BUY')}
                className={`flex-1 py-2 rounded-full text-xs font-bold transition ${
                  side === 'BUY' ? 'bg-emerald-500 text-slate-950 shadow' : 'text-[#8c7f75]'
                }`}
              >
                BUY
              </button>
              <button
                type="button"
                onClick={() => setSide('SELL')}
                className={`flex-1 py-2 rounded-full text-xs font-bold transition ${
                  side === 'SELL' ? 'bg-[#ea6d2f] text-white shadow' : 'text-[#8c7f75]'
                }`}
              >
                SELL
              </button>
            </div>

            {statusMsg && (
              <div
                className={`rounded-2xl p-3 text-xs ${
                  statusMsg.type === 'ok'
                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                    : 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                }`}
              >
                {statusMsg.text}
              </div>
            )}

            <form onSubmit={submitOrder} className="space-y-3.5">
              <div>
                <label className="block text-xs text-[#b5a99f] mb-1">Order Type</label>
                <select
                  value={orderType}
                  onChange={(e) => setOrderType(e.target.value as 'LIMIT' | 'MARKET')}
                  className="w-full rounded-xl bg-black/50 border border-white/10 px-3.5 py-2.5 text-sm outline-none focus:border-[#ea6d2f]"
                >
                  <option value="LIMIT">LIMIT</option>
                  <option value="MARKET">MARKET</option>
                </select>
              </div>
              {orderType === 'LIMIT' && (
                <div>
                  <label className="block text-xs text-[#b5a99f] mb-1">Limit Price (USD)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={priceDollars}
                    onChange={(e) => setPriceDollars(e.target.value)}
                    className="w-full rounded-xl bg-black/50 border border-white/10 px-3.5 py-2.5 text-sm tabular-nums outline-none focus:border-[#ea6d2f]"
                  />
                </div>
              )}
              <div>
                <label className="block text-xs text-[#b5a99f] mb-1">Quantity (Shares)</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="w-full rounded-xl bg-black/50 border border-white/10 px-3.5 py-2.5 text-sm tabular-nums outline-none focus:border-[#ea6d2f]"
                />
              </div>

              <div className="flex items-center justify-between text-xs bg-black/35 rounded-xl px-3.5 py-2.5 border border-white/[0.06] tabular-nums">
                <span className="text-[#9e9187]">Est. Notional</span>
                <span className="font-bold text-[#f5efe8]">{formatCents(estNotionalCents)}</span>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className={`w-full py-3 rounded-full font-bold text-sm transition disabled:opacity-50 shadow-lg ${
                  side === 'BUY'
                    ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400 shadow-emerald-500/20'
                    : 'bg-[#ea6d2f] text-white hover:bg-[#f47b38] shadow-[#ea6d2f]/25'
                }`}
              >
                {submitting ? 'Executing...' : `Place ${side} ${symbol} Order`}
              </button>
            </form>
          </div>

          {portfolio && (
            <div className="fintech-card rounded-3xl p-5 space-y-4">
              <div className="flex justify-between items-center border-b border-white/[0.07] pb-2.5">
                <span className="font-bold text-sm">Your Holdings</span>
                <span className="text-xs text-[#fb923c] font-bold tabular-nums">
                  {formatCents(portfolio.balanceCents)} Cash
                </span>
              </div>
              <div className="space-y-2 text-xs max-h-44 overflow-y-auto tabular-nums">
                {portfolio.holdings.map((h) => {
                  const pnlPct =
                    h.avgCostCents > 0
                      ? ((h.listing.lastPriceCents - h.avgCostCents) / h.avgCostCents) * 100
                      : 0;
                  return (
                    <div
                      key={h.id}
                      className="flex justify-between items-center bg-white/[0.04] px-3.5 py-2.5 rounded-2xl"
                    >
                      <div>
                        <span className="font-extrabold text-white">{h.listing.symbol}</span>
                        <span className="text-[#8c7f75] ml-2">
                          {h.quantity} sh ({h.lockedQty} locked)
                        </span>
                      </div>
                      <div className="text-right">
                        <div className="text-white font-bold">
                          {formatCents(h.quantity * h.listing.lastPriceCents)}
                        </div>
                        <div className={pnlPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                          {pnlPct >= 0 ? '+' : ''}
                          {pnlPct.toFixed(1)}%
                        </div>
                      </div>
                    </div>
                  );
                })}
                {portfolio.holdings.length === 0 && (
                  <div className="text-[#786c63]">No shares held yet.</div>
                )}
              </div>

              <div className="border-t border-white/[0.07] pt-3">
                <div className="font-semibold text-xs text-[#b5a99f] mb-2">Open Orders</div>
                <div className="space-y-1.5 text-xs max-h-36 overflow-y-auto tabular-nums">
                  {portfolio.openOrders.map((o) => (
                    <div
                      key={o.id}
                      className="flex items-center justify-between bg-white/[0.04] px-3 py-2 rounded-xl"
                    >
                      <span>
                        <strong className={o.side === 'BUY' ? 'text-emerald-400' : 'text-[#fb923c]'}>
                          {o.side}
                        </strong>{' '}
                        {o.listing.symbol} {o.filledQty}/{o.quantity} @ {formatCents(o.priceCents)}
                      </span>
                      <button
                        onClick={() => cancelOrder(o.id)}
                        className="text-[#8c7f75] hover:text-rose-400"
                        title="Cancel Order"
                      >
                        <XCircle className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                  {portfolio.openOrders.length === 0 && (
                    <div className="text-[#786c63]">No open orders</div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function HybridCandlestickAreaChart({ candles }: { candles: CandleItem[] }) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (candles.length === 0) {
    return (
      <div className="h-64 rounded-2xl bg-black/40 border border-white/[0.07] flex items-center justify-center text-xs text-[#786c63]">
        No candle data available yet
      </div>
    );
  }

  const width = 720;
  const height = 240;
  const pad = 22;
  const minLow = Math.min(...candles.map((c) => c.lowCents));
  const maxHigh = Math.max(...candles.map((c) => c.highCents));
  const range = Math.max(100, maxHigh - minLow);
  const stepX = (width - pad * 2) / candles.length;
  const candleW = Math.max(4, stepX * 0.56);

  const xOf = (idx: number) => pad + idx * stepX + stepX / 2;
  const yOf = (cents: number) =>
    height - pad - ((cents - minLow) / range) * (height - pad * 2);

  const linePoints = candles.map((c, idx) => `${xOf(idx)},${yOf(c.closeCents)}`).join(' ');
  const areaPoints = `${xOf(0)},${height - pad} ${linePoints} ${xOf(candles.length - 1)},${height - pad}`;

  const activeIdx = hoverIdx !== null && hoverIdx < candles.length ? hoverIdx : candles.length - 1;
  const activeCandle = candles[activeIdx];
  const tooltipX = Math.min(82, Math.max(18, (xOf(activeIdx) / width) * 100));

  return (
    <div className="relative rounded-2xl bg-[#0e0b09] border border-white/[0.07] p-2">
      {/* Crisp White Floating Price Tooltip Pill (Image 3 style) */}
      <div
        className="pointer-events-none absolute top-3 -translate-x-1/2 z-10 rounded-xl bg-white text-slate-950 px-3 py-1.5 shadow-xl text-xs transition-all duration-150"
        style={{ left: `${tooltipX}%` }}
      >
        <div className="text-[10px] text-slate-500 font-medium">
          {new Date(activeCandle.bucketStart).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} • Vol {activeCandle.volume}
        </div>
        <div className="font-extrabold tabular-nums">{formatCents(activeCandle.closeCents)} USD</div>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-64">
        <defs>
          <linearGradient id="copperAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ea6d2f" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#ea6d2f" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {[0.25, 0.5, 0.75].map((pct) => {
          const y = pad + pct * (height - pad * 2);
          return <line key={pct} x1={pad} y1={y} x2={width - pad} y2={y} stroke="rgba(255,226,200,0.06)" />;
        })}

        {/* Subtle Copper Gradient Area */}
        <polygon points={areaPoints} fill="url(#copperAreaGrad)" />
        <polyline fill="none" stroke="#ea6d2f" strokeWidth="1.5" strokeOpacity="0.55" points={linePoints} />

        {/* Crosshair Line */}
        <line
          x1={xOf(activeIdx)}
          y1={pad}
          x2={xOf(activeIdx)}
          y2={height - pad}
          stroke="rgba(255,255,255,0.22)"
          strokeDasharray="3 3"
        />

        {/* Candlesticks + Hover Hit Targets */}
        {candles.map((c, idx) => {
          const xCenter = xOf(idx);
          const up = c.closeCents >= c.openCents;
          const color = up ? '#34d399' : '#ea6d2f';
          const topBody = yOf(Math.max(c.openCents, c.closeCents));
          const botBody = yOf(Math.min(c.openCents, c.closeCents));
          const bodyH = Math.max(2, botBody - topBody);

          return (
            <g key={c.id} onMouseEnter={() => setHoverIdx(idx)} className="cursor-crosshair">
              <rect x={xCenter - stepX / 2} y={0} width={stepX} height={height} fill="transparent" />
              <line
                x1={xCenter}
                y1={yOf(c.highCents)}
                x2={xCenter}
                y2={yOf(c.lowCents)}
                stroke={color}
                strokeWidth="1.6"
              />
              <rect
                x={xCenter - candleW / 2}
                y={topBody}
                width={candleW}
                height={bodyH}
                fill={color}
                rx="1.5"
              />
            </g>
          );
        })}

        {/* Active Node Highlight */}
        <circle
          cx={xOf(activeIdx)}
          cy={yOf(activeCandle.closeCents)}
          r="4.5"
          fill="#ffffff"
          stroke="#ea6d2f"
          strokeWidth="2.5"
        />
      </svg>
    </div>
  );
}
