'use client';

import { useCallback, useEffect, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Building2, PlusCircle, Sparkles, X } from 'lucide-react';
import { formatCents } from '@civsim/shared';
import { apiFetch } from '@/lib/api';

interface CompanyItem {
  id: string;
  name: string;
  symbol: string;
  sector: string;
  description: string;
  isPublic: boolean;
  ownerId: string;
  city: { id: string; name: string };
  owner: { id: string; username: string };
  stockListing: { lastPriceCents: number; totalShares: number } | null;
}

interface CompanyDetail extends CompanyItem {
  treasuryBalanceCents: number;
}

interface CityOption {
  id: string;
  name: string;
}

export default function CompaniesPage() {
  const [companies, setCompanies] = useState<CompanyItem[]>([]);
  const [cities, setCities] = useState<CityOption[]>([]);
  const [myId, setMyId] = useState<string>('');
  const [selectedDetail, setSelectedDetail] = useState<CompanyDetail | null>(null);
  const [showIncorpModal, setShowIncorpModal] = useState(false);

  const [name, setName] = useState('');
  const [symbol, setSymbol] = useState('');
  const [sector, setSector] = useState('TECH');
  const [cityId, setCityId] = useState('');
  const [description, setDescription] = useState('');
  const [ipoPublic, setIpoPublic] = useState(true);
  const [initialPriceDollars, setInitialPriceDollars] = useState('25');
  const [submitting, setSubmitting] = useState(false);
  const [payingDiv, setPayingDiv] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadData = useCallback(async () => {
    const [compList, world] = await Promise.all([
      apiFetch<CompanyItem[]>('/api/companies'),
      apiFetch<{ regions: Array<{ cities: CityOption[] }> }>('/api/world/map'),
    ]);
    setCompanies(compList);
    const allCities = world.regions.flatMap((r) => r.cities);
    setCities(allCities);
    if (!cityId && allCities[0]) {
      setCityId(allCities[0].id);
    }

    const me = await apiFetch<{ id: string }>('/api/auth/me').catch(() => null);
    if (me) setMyId(me.id);

    const preferred =
      (me && compList.find((c) => c.ownerId === me.id)) || compList[0];
    if (preferred) {
      const detail = await apiFetch<CompanyDetail>(`/api/companies/${preferred.id}`).catch(() => null);
      if (detail) setSelectedDetail(detail);
    }
  }, [cityId]);

  useEffect(() => {
    loadData().catch(() => {});
  }, []);

  async function selectCompany(id: string) {
    const detail = await apiFetch<CompanyDetail>(`/api/companies/${id}`).catch(() => null);
    if (detail) setSelectedDetail(detail);
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    setSubmitting(true);
    try {
      await apiFetch('/api/companies', {
        method: 'POST',
        idempotencyKey: `comp-${symbol}-${Date.now()}`,
        body: JSON.stringify({
          name,
          symbol: symbol.toUpperCase(),
          sector,
          cityId,
          description,
          ipoPublic,
          initialPriceCents: Math.round(Number(initialPriceDollars) * 100),
          totalShares: 10000,
        }),
      });
      setMsg({ type: 'ok', text: `Incorporated ${name} (${symbol.toUpperCase()})! (+400 XP)` });
      setName('');
      setSymbol('');
      setDescription('');
      setShowIncorpModal(false);
      window.dispatchEvent(new Event('civsim:refresh-me'));
      await loadData();
    } catch (err) {
      setMsg({ type: 'err', text: (err as Error).message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePayDividend() {
    if (!selectedDetail) return;
    setMsg(null);
    setPayingDiv(true);
    try {
      await apiFetch(`/api/companies/${selectedDetail.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ dividendPayoutCents: 25_000 }), // $250.00 dividend
      });
      setMsg({
        type: 'ok',
        text: `Distributed $250.00 founder dividend from ${selectedDetail.symbol} treasury!`,
      });
      window.dispatchEvent(new Event('civsim:refresh-me'));
      await selectCompany(selectedDetail.id);
    } catch (err) {
      setMsg({ type: 'err', text: (err as Error).message });
    } finally {
      setPayingDiv(false);
    }
  }

  const totalMarketCapCents = companies.reduce(
    (sum, c) => sum + (c.stockListing ? c.stockListing.lastPriceCents * c.stockListing.totalShares : 0),
    0
  );

  // Aggregate market cap by sector for Bar Chart
  const sectorTotals = new Map<string, number>();
  for (const c of companies) {
    const cap = c.stockListing ? c.stockListing.lastPriceCents * c.stockListing.totalShares : 250_000;
    sectorTotals.set(c.sector, (sectorTotals.get(c.sector) ?? 0) + cap);
  }
  const sectorBars = Array.from(sectorTotals.entries()).map(([sec, cap]) => ({ sector: sec, cap }));
  const maxSectorCap = Math.max(1, ...sectorBars.map((s) => s.cap));

  const valuationPoints = [
    Math.round(totalMarketCapCents * 0.72),
    Math.round(totalMarketCapCents * 0.78),
    Math.round(totalMarketCapCents * 0.75),
    Math.round(totalMarketCapCents * 0.86),
    Math.round(totalMarketCapCents * 0.91),
    Math.round(totalMarketCapCents * 0.89),
    totalMarketCapCents,
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-xs uppercase tracking-widest text-[#ea6d2f] font-semibold mb-1">
            Corporate HQ & Treasury
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight flex items-center gap-2.5">
            <Building2 className="w-6 h-6 text-[#ea6d2f]" />
            Global Corporations & IPO Registry
          </h1>
        </div>
        <button
          onClick={() => setShowIncorpModal(true)}
          className="px-5 py-2.5 rounded-full bg-[#ea6d2f] text-white font-bold text-sm hover:bg-[#f47b38] transition flex items-center gap-2 shadow-lg shadow-[#ea6d2f]/25"
        >
          <PlusCircle className="w-4 h-4" />
          Incorporate IPO ($2,500)
        </button>
      </div>

      {msg && (
        <div
          className={`rounded-2xl p-3.5 text-xs ${
            msg.type === 'ok'
              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
              : 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
          }`}
        >
          {msg.text}
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Left 65% */}
        <div className="lg:col-span-8 space-y-6">
          {/* Corporate Valuation Area Chart (Image 3 style) */}
          <div className="fintech-card rounded-3xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs text-[#9e9187]">Total Listed Market Valuation</div>
                <div className="flex items-center gap-3 mt-1">
                  <span className="text-3xl font-extrabold tracking-tight tabular-nums">
                    {formatCents(totalMarketCapCents)}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 text-xs font-bold tabular-nums">
                    ↑ 4.12%
                  </span>
                </div>
              </div>
              <span className="px-3 py-1 rounded-full bg-white/[0.05] text-xs text-[#b5a99f]">
                {companies.length} Incorporated Firms
              </span>
            </div>

            <CopperAreaChart values={valuationPoints} />
          </div>

          {/* Bottom Row: Sector Bar Chart + Subsidiary Cards */}
          <div className="grid md:grid-cols-12 gap-6">
            <div className="md:col-span-5 fintech-card rounded-3xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-bold text-sm">Sector Valuation</div>
                  <div className="text-xs text-[#8c7f75]">Market cap share</div>
                </div>
                <Sparkles className="w-4 h-4 text-emerald-400" />
              </div>

              <div className="grid grid-cols-4 gap-2.5 items-end h-44 pt-6">
                {sectorBars.slice(0, 4).map((s) => {
                  const pct = Math.max(24, Math.round((s.cap / maxSectorCap) * 100));
                  const isPeak = s.cap === maxSectorCap;
                  return (
                    <div key={s.sector} className="flex flex-col items-center justify-end h-full">
                      {isPeak && (
                        <span className="mb-1 px-1.5 py-0.5 rounded-full bg-emerald-400 text-slate-950 text-[9px] font-extrabold">
                          Top
                        </span>
                      )}
                      <div
                        className={`w-full rounded-t-xl ${
                          isPeak
                            ? 'bg-gradient-to-t from-emerald-600 to-emerald-400 shadow-[0_0_20px_rgba(52,211,153,0.45)]'
                            : 'bg-gradient-to-t from-[#241d18] to-[#3a2d24]'
                        }`}
                        style={{ height: `${pct}%` }}
                      />
                      <span className="mt-1.5 text-[10px] text-[#8c7f75] truncate max-w-full">
                        {s.sector.slice(0, 5)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="md:col-span-7 grid sm:grid-cols-2 gap-3.5">
              {companies.slice(0, 6).map((c) => {
                const isSelected = selectedDetail?.id === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => selectCompany(c.id)}
                    className={`text-left rounded-3xl p-4 border transition space-y-2 ${
                      isSelected
                        ? 'copper-glow-card border-[#ea6d2f]/60'
                        : 'fintech-card hover:border-white/20'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold px-2.5 py-0.5 rounded-full bg-[#ea6d2f]/20 text-[#fb923c]">
                        {c.symbol}
                      </span>
                      <span className="text-[11px] text-[#8c7f75]">{c.sector}</span>
                    </div>
                    <div className="font-bold text-sm truncate">{c.name}</div>
                    <div className="flex items-center justify-between text-xs pt-1 border-t border-white/[0.06]">
                      <span className="text-[#8c7f75] truncate">{c.city.name}</span>
                      {c.stockListing && (
                        <span className="text-emerald-400 font-bold tabular-nums">
                          {formatCents(c.stockListing.lastPriceCents)}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right 35%: Stacked Metallic Treasury Cards + Recent Activity */}
        <div className="lg:col-span-4 space-y-5">
          <div className="copper-glow-card rounded-3xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-base">Corporate Treasuries</h2>
              <button
                onClick={() => setShowIncorpModal(true)}
                className="px-3 py-1 rounded-full bg-white/10 hover:bg-white/20 text-xs font-semibold transition"
              >
                + Add new
              </button>
            </div>

            {/* Stacked Metallic Card Deck (Image 3 style) */}
            <div className="relative pt-10">
              <div className="absolute top-0 inset-x-4 h-14 rounded-2xl bg-gradient-to-r from-[#5a3b2a] to-[#3c271d] border border-white/10 px-4 py-2 flex justify-between text-[11px] text-[#e7ddd4]/80">
                <span className="font-bold">NOVA</span>
                <span className="tabular-nums">$50,000.00</span>
              </div>
              <div className="absolute top-5 inset-x-2 h-14 rounded-2xl bg-gradient-to-r from-[#31241c] to-[#231914] border border-white/10 px-4 py-2 flex justify-between text-[11px] text-[#e7ddd4]/90">
                <span className="font-bold">OMNI</span>
                <span className="tabular-nums">$50,000.00</span>
              </div>

              <div className="relative rounded-2xl bg-gradient-to-br from-[#231c18] via-[#171310] to-[#0f0c0a] border border-white/15 p-5 shadow-2xl space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-extrabold tracking-wider text-white">
                    {selectedDetail ? `${selectedDetail.symbol} TREASURY` : 'TREASURY'}
                  </span>
                  <div className="w-8 h-6 rounded-md bg-gradient-to-br from-slate-300 to-slate-500 opacity-85" />
                </div>
                <div>
                  <div className="text-xs text-[#9e9187]">Treasury Balance</div>
                  <div className="flex items-center justify-between mt-1">
                    <span className="text-2xl font-extrabold text-white tabular-nums">
                      {selectedDetail ? formatCents(selectedDetail.treasuryBalanceCents) : '$0.00'}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-xs font-bold">
                      ↑ 3.52%
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={!selectedDetail || payingDiv || selectedDetail.ownerId !== myId}
                onClick={handlePayDividend}
                title={
                  selectedDetail && selectedDetail.ownerId !== myId
                    ? 'Only the company founder can pay dividends'
                    : 'Distribute $250 dividend to founder wallet'
                }
                className="py-2.5 px-3 rounded-full bg-white/10 hover:bg-white/15 disabled:opacity-45 text-xs font-bold flex items-center justify-center gap-1.5 transition"
              >
                <ArrowDownLeft className="w-3.5 h-3.5" />
                {payingDiv ? 'Paying...' : 'Pay Dividend'}
              </button>
              <button
                type="button"
                onClick={() => setShowIncorpModal(true)}
                className="py-2.5 px-3 rounded-full bg-[#ea6d2f] hover:bg-[#f47b38] text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-lg shadow-[#ea6d2f]/25 transition"
              >
                <ArrowUpRight className="w-3.5 h-3.5" />
                Incorporate IPO
              </button>
            </div>
          </div>

          <div className="fintech-card rounded-3xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-sm">Recent Corporate Listings</span>
              <span className="text-xs text-[#8c7f75]">{companies.length} total</span>
            </div>
            <div className="space-y-2.5 text-xs max-h-60 overflow-y-auto">
              {companies.map((c) => (
                <div
                  key={c.id}
                  onClick={() => selectCompany(c.id)}
                  className="cursor-pointer flex items-center justify-between rounded-2xl bg-white/[0.04] hover:bg-white/[0.07] p-3 transition"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-full bg-[#ea6d2f]/20 text-[#fb923c] font-extrabold flex items-center justify-center shrink-0">
                      {c.symbol.slice(0, 2)}
                    </div>
                    <div className="min-w-0">
                      <div className="font-bold text-white truncate">{c.name}</div>
                      <div className="text-[#8c7f75]">
                        {c.city.name} • @{c.owner.username}
                      </div>
                    </div>
                  </div>
                  <span className="text-emerald-400 font-bold tabular-nums shrink-0">
                    {c.stockListing ? formatCents(c.stockListing.lastPriceCents) : 'Private'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Incorporation Modal */}
      {showIncorpModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md copper-glow-card rounded-3xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-lg flex items-center gap-2">
                <PlusCircle className="w-5 h-5 text-[#ea6d2f]" />
                Incorporate New Company
              </h2>
              <button onClick={() => setShowIncorpModal(false)} className="text-[#8c7f75] hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="space-y-3 text-sm">
              <div>
                <label className="block text-xs text-[#b5a99f] mb-1">Company Name</label>
                <input
                  required
                  minLength={2}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Helios Quantum Labs"
                  className="w-full rounded-xl bg-black/50 border border-white/10 px-3 py-2"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[#b5a99f] mb-1">Ticker (2-6 letters)</label>
                  <input
                    required
                    minLength={2}
                    maxLength={6}
                    value={symbol}
                    onChange={(e) => setSymbol(e.target.value.toUpperCase())}
                    placeholder="HQL"
                    className="w-full rounded-xl bg-black/50 border border-white/10 px-3 py-2 uppercase"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#b5a99f] mb-1">Sector</label>
                  <select
                    value={sector}
                    onChange={(e) => setSector(e.target.value)}
                    className="w-full rounded-xl bg-black/50 border border-white/10 px-3 py-2"
                  >
                    <option value="TECH">TECH</option>
                    <option value="ENERGY">ENERGY</option>
                    <option value="FINANCE">FINANCE</option>
                    <option value="AEROSPACE">AEROSPACE</option>
                    <option value="MANUFACTURING">MANUFACTURING</option>
                    <option value="LOGISTICS">LOGISTICS</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs text-[#b5a99f] mb-1">Headquarters City</label>
                <select
                  value={cityId}
                  onChange={(e) => setCityId(e.target.value)}
                  className="w-full rounded-xl bg-black/50 border border-white/10 px-3 py-2"
                >
                  {cities.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-[#b5a99f] mb-1">Mission / Description</label>
                <textarea
                  required
                  minLength={5}
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Autonomous orbital manufacturing..."
                  className="w-full rounded-xl bg-black/50 border border-white/10 px-3 py-2"
                />
              </div>
              <div className="flex items-center justify-between pt-1">
                <label className="flex items-center gap-2 text-xs text-[#b5a99f]">
                  <input
                    type="checkbox"
                    checked={ipoPublic}
                    onChange={(e) => setIpoPublic(e.target.checked)}
                  />
                  Public IPO on Exchange
                </label>
                {ipoPublic && (
                  <input
                    type="number"
                    min={1}
                    step="0.5"
                    value={initialPriceDollars}
                    onChange={(e) => setInitialPriceDollars(e.target.value)}
                    className="w-24 rounded-xl bg-black/50 border border-white/10 px-2 py-1 text-xs tabular-nums"
                    title="Initial Share Price (USD)"
                  />
                )}
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-full bg-[#ea6d2f] text-white font-bold py-2.5 hover:bg-[#f47b38] disabled:opacity-50"
              >
                {submitting ? 'Incorporating...' : 'Incorporate ($2,500 Fee)'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function CopperAreaChart({ values }: { values: number[] }) {
  const width = 680;
  const height = 165;
  const pad = 16;
  const min = Math.min(...values) * 0.9;
  const max = Math.max(100, Math.max(...values) * 1.05);
  const stepX = (width - pad * 2) / Math.max(1, values.length - 1);
  const xOf = (i: number) => pad + i * stepX;
  const yOf = (v: number) => height - pad - ((v - min) / (max - min)) * (height - pad * 2);

  const pts = values.map((v, i) => `${xOf(i)},${yOf(v)}`).join(' ');
  const area = `${xOf(0)},${height - pad} ${pts} ${xOf(values.length - 1)},${height - pad}`;
  const lastIdx = values.length - 1;

  return (
    <div className="relative rounded-2xl bg-[#0e0b09] border border-white/[0.06] p-2">
      <div className="pointer-events-none absolute top-3 right-6 rounded-xl bg-white text-slate-950 px-3 py-1.5 shadow-xl text-xs">
        <div className="text-[10px] text-slate-500 font-medium">Current Cap</div>
        <div className="font-extrabold tabular-nums">{formatCents(values[lastIdx] ?? 0)}</div>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-40">
        <defs>
          <linearGradient id="corpArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ea6d2f" stopOpacity="0.48" />
            <stop offset="100%" stopColor="#ea6d2f" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        <polygon points={area} fill="url(#corpArea)" />
        <polyline fill="none" stroke="#fb923c" strokeWidth="2.4" points={pts} />
        <circle
          cx={xOf(lastIdx)}
          cy={yOf(values[lastIdx] ?? 0)}
          r="5"
          fill="#ffffff"
          stroke="#ea6d2f"
          strokeWidth="2.5"
        />
      </svg>
    </div>
  );
}
