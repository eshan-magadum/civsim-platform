'use client';

import { useEffect, useState } from 'react';
import {
  Building2,
  Coins,
  Globe2,
  MapPin,
  Maximize2,
  Minimize2,
  TrendingUp,
  Users,
} from 'lucide-react';
import { formatCents } from '@civsim/shared';
import { apiFetch } from '@/lib/api';
import { getSocket } from '@/lib/socket';

interface City {
  id: string;
  regionId: string;
  name: string;
  population: number;
  gdpCents: number;
  taxRateBps: number;
  infrastructureLvl: number;
  controllingFaction: string;
  mapX: number;
  mapY: number;
  _count?: { companies: number };
}

interface Region {
  id: string;
  code: string;
  name: string;
  biome: string;
  description: string;
  mapColor: string;
  svgPath: string;
  cities: City[];
}

interface WorldData {
  stats: {
    citizens: number;
    onlinePlayers: number;
    companies: number;
    totalTrades: number;
    totalGdpCents: number;
  };
  regions: Region[];
}

const CITY_PIN_COORDS: Record<string, { x: number; y: number }> = {
  'New Veridia': { x: 13.5, y: 31 },
  'Port Solaris': { x: 9.5, y: 47 },
  Ironhold: { x: 49.5, y: 31.5 },
  Skyreach: { x: 55, y: 14.5 },
  'Solara Prime': { x: 29, y: 58 },
  'Kestrel Oasis': { x: 20.5, y: 78 },
  'Verdant Bay': { x: 34, y: 85 },
  Cascadia: { x: 57, y: 79 },
  'Apex Haven': { x: 69.5, y: 24.5 },
  'Port Nyx': { x: 88.5, y: 46 },
  'Aegis Citadel': { x: 87.5, y: 69 },
  Vanguardia: { x: 63, y: 51 },
};

const TRADE_ROUTES: Array<[string, string]> = [
  ['New Veridia', 'Ironhold'],
  ['Ironhold', 'Apex Haven'],
  ['Apex Haven', 'Port Nyx'],
  ['Port Nyx', 'Aegis Citadel'],
  ['Aegis Citadel', 'Cascadia'],
  ['Cascadia', 'Verdant Bay'],
  ['Verdant Bay', 'Solara Prime'],
  ['Solara Prime', 'New Veridia'],
];

function getCityPin(city: City) {
  if (CITY_PIN_COORDS[city.name]) {
    return CITY_PIN_COORDS[city.name];
  }
  return {
    x: Math.min(92, Math.max(8, (city.mapX / 820) * 100)),
    y: Math.min(90, Math.max(10, (city.mapY / 430) * 100)),
  };
}

export default function WorldMapPage() {
  const [data, setData] = useState<WorldData | null>(null);
  const [selectedCity, setSelectedCity] = useState<City | null>(null);
  const [activeRegionCode, setActiveRegionCode] = useState<string>('ALL');
  const [zoomed, setZoomed] = useState(false);
  const [investDollars, setInvestDollars] = useState('500');
  const [loading, setLoading] = useState(true);
  const [investing, setInvesting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  async function loadWorld() {
    try {
      const res = await apiFetch<WorldData>('/api/world/map');
      setData(res);
      if (!selectedCity && res.regions[0]?.cities[0]) {
        setSelectedCity(res.regions[0].cities[0]);
      } else if (selectedCity) {
        const refreshed = res.regions.flatMap((r) => r.cities).find((c) => c.id === selectedCity.id);
        if (refreshed) setSelectedCity(refreshed);
      }
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadWorld();
    const sock = getSocket();
    sock.on('world:cityUpdated', (updated: City) => {
      setData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          regions: prev.regions.map((r) => ({
            ...r,
            cities: r.cities.map((c) => (c.id === updated.id ? { ...c, ...updated } : c)),
          })),
        };
      });
      setSelectedCity((prev) => (prev && prev.id === updated.id ? { ...prev, ...updated } : prev));
    });
    return () => {
      sock.off('world:cityUpdated');
    };
  }, []);

  async function handleInvest(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedCity) return;
    setFeedback(null);
    setInvesting(true);
    try {
      const amountCents = Math.round(Number(investDollars) * 100);
      await apiFetch(`/api/world/cities/${selectedCity.id}/invest`, {
        method: 'POST',
        idempotencyKey: `invest-${selectedCity.id}-${Date.now()}`,
        body: JSON.stringify({ amountCents }),
      });
      setFeedback({
        type: 'ok',
        text: `Invested ${formatCents(amountCents)} into ${selectedCity.name}! (+75 XP)`,
      });
      window.dispatchEvent(new Event('civsim:refresh-me'));
      await loadWorld();
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    } finally {
      setInvesting(false);
    }
  }

  if (loading) {
    return (
      <div className="text-[#8c7f75] py-16 text-center text-sm">
        Loading satellite telemetry & world map...
      </div>
    );
  }

  const visibleRegions =
    data?.regions.filter((r) => activeRegionCode === 'ALL' || r.code === activeRegionCode) ?? [];

  const selectedPin = selectedCity ? getCityPin(selectedCity) : { x: 50, y: 50 };
  const selectedRegion = data?.regions.find((r) => r.cities.some((c) => c.id === selectedCity?.id));

  const biomeStats = (data?.regions ?? []).map((r) => ({
    code: r.code,
    name: r.name.split(' ')[0],
    gdpCents: r.cities.reduce((s, c) => s + c.gdpCents, 0),
    city: r.cities[0],
  }));
  const maxBiomeGdp = Math.max(1, ...biomeStats.map((b) => b.gdpCents));

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-xs uppercase tracking-widest text-[#ea6d2f] font-semibold mb-1">
            Global Command Atlas
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight flex items-center gap-2.5">
            <Globe2 className="w-6 h-6 text-[#ea6d2f]" />
            CivSim Federation World Map
          </h1>
        </div>

        {data && (
          <div className="flex flex-wrap gap-2.5 text-xs tabular-nums">
            <div className="fintech-card px-4 py-2.5 rounded-2xl flex items-center gap-2">
              <span className="text-[#8c7f75]">World GDP</span>
              <span className="font-bold text-[#f5efe8] text-sm">
                {formatCents(data.stats.totalGdpCents)}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 font-semibold">
                ↑ Live
              </span>
            </div>
            <div className="fintech-card px-4 py-2.5 rounded-2xl flex items-center gap-2">
              <span className="text-[#8c7f75]">Active Firms</span>
              <span className="font-bold text-emerald-400 text-sm">{data.stats.companies}</span>
            </div>
          </div>
        )}
      </div>

      {/* Biome Filter Pills + Zoom Control */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <button
            onClick={() => setActiveRegionCode('ALL')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition shrink-0 ${
              activeRegionCode === 'ALL'
                ? 'bg-[#ea6d2f] text-white shadow-md shadow-[#ea6d2f]/30'
                : 'bg-[#171310] text-[#b5a99f] border border-white/[0.07] hover:text-white'
            }`}
          >
            All Biomes
          </button>
          {data?.regions.map((r) => (
            <button
              key={r.id}
              onClick={() => {
                setActiveRegionCode(r.code);
                if (r.cities[0]) setSelectedCity(r.cities[0]);
              }}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition shrink-0 flex items-center gap-1.5 ${
                activeRegionCode === r.code
                  ? 'bg-[#ea6d2f] text-white shadow-md shadow-[#ea6d2f]/30'
                  : 'bg-[#171310] text-[#b5a99f] border border-white/[0.07] hover:text-white'
              }`}
            >
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: r.mapColor }} />
              {r.name}
            </button>
          ))}
        </div>

        <button
          onClick={() => setZoomed(!zoomed)}
          className="px-3.5 py-1.5 rounded-full bg-[#171310] border border-white/[0.08] text-xs font-semibold text-[#f5efe8] hover:border-[#ea6d2f]/50 flex items-center gap-1.5 transition"
        >
          {zoomed ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          {zoomed ? 'Reset View (1x)' : 'Focus Selected City'}
        </button>
      </div>

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* GTA-Style Satellite Interactive Map + Trade Route Arcs */}
        <div className="lg:col-span-8 fintech-card rounded-3xl p-3 overflow-hidden">
          <div className="relative w-full aspect-[16/9] rounded-2xl overflow-hidden bg-[#09121e] border border-white/[0.08]">
            <div
              className="relative w-full h-full transition-transform duration-500 ease-out"
              style={{
                transform: zoomed ? 'scale(1.45)' : 'scale(1)',
                transformOrigin: `${selectedPin.x}% ${selectedPin.y}%`,
              }}
            >
              <img
                src="/images/civsim-world-map.jpg"
                alt="CivSim Satellite World Map"
                className="w-full h-full object-cover select-none"
                draggable={false}
              />

              {/* Subtle Trade Route Arcs Overlay */}
              <svg
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                className="pointer-events-none absolute inset-0 w-full h-full"
              >
                {TRADE_ROUTES.map(([from, to], idx) => {
                  const p1 = CITY_PIN_COORDS[from];
                  const p2 = CITY_PIN_COORDS[to];
                  if (!p1 || !p2) return null;
                  const midX = (p1.x + p2.x) / 2;
                  const midY = (p1.y + p2.y) / 2 - 4;
                  return (
                    <path
                      key={idx}
                      d={`M ${p1.x} ${p1.y} Q ${midX} ${midY} ${p2.x} ${p2.y}`}
                      fill="none"
                      stroke="#fb923c"
                      strokeOpacity="0.45"
                      strokeWidth="0.35"
                      strokeDasharray="1.2 1.2"
                    />
                  );
                })}
              </svg>

              {/* Subtle cinematic edge vignette */}
              <div
                className="pointer-events-none absolute inset-0"
                style={{
                  background:
                    'radial-gradient(circle at 50% 50%, transparent 58%, rgba(13, 11, 9, 0.52) 100%)',
                }}
              />

              {/* Interactive City Pins */}
              {visibleRegions.flatMap((region) =>
                region.cities.map((city) => {
                  const pin = getCityPin(city);
                  const isSel = selectedCity?.id === city.id;
                  return (
                    <button
                      key={city.id}
                      type="button"
                      onClick={() => setSelectedCity(city)}
                      style={{ left: `${pin.x}%`, top: `${pin.y}%` }}
                      className="group absolute -translate-x-1/2 -translate-y-1/2 z-10 focus:outline-none"
                    >
                      {isSel && (
                        <span className="absolute inset-0 -m-2.5 rounded-full border-2 border-[#ea6d2f] animate-ping opacity-75" />
                      )}
                      <span
                        className={`relative flex items-center justify-center rounded-full border-2 transition-transform ${
                          isSel
                            ? 'w-5 h-5 bg-[#ea6d2f] border-white scale-110 shadow-[0_0_22px_rgba(234,109,47,0.95)]'
                            : 'w-3.5 h-3.5 bg-[#f5efe8] border-[#0d0b09] group-hover:scale-125 group-hover:bg-[#ea6d2f]'
                        }`}
                      />
                      <span
                        className={`mt-1.5 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap backdrop-blur-md border transition ${
                          isSel
                            ? 'bg-[#171310]/95 text-[#f5efe8] border-[#ea6d2f]/80 shadow-xl'
                            : 'bg-[#0d0b09]/80 text-[#e7ddd4] border-white/15 group-hover:border-[#ea6d2f]/60'
                        }`}
                      >
                        <span
                          className="w-1.5 h-1.5 rounded-full shrink-0"
                          style={{ backgroundColor: region.mapColor }}
                        />
                        {city.name}
                        {isSel && (
                          <span className="text-[10px] text-emerald-400 font-bold ml-0.5">
                            • Lv.{city.infrastructureLvl}
                          </span>
                        )}
                      </span>
                    </button>
                  );
                })
              )}
            </div>

            <div className="pointer-events-none absolute bottom-3 left-3 px-3.5 py-1.5 rounded-full bg-[#0d0b09]/80 backdrop-blur border border-white/10 text-[11px] text-[#b5a99f]">
              Trade Routes Active • Click any city pin to invest
            </div>
          </div>
        </div>

        {/* Right Column: City Inspector + Biome Activity Bar Chart */}
        <div className="lg:col-span-4 space-y-5">
          {selectedCity && (
            <div className="copper-glow-card rounded-3xl p-6 space-y-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs uppercase tracking-wider text-[#fb923c] font-semibold flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5" />
                    {selectedRegion?.name || selectedCity.controllingFaction}
                  </div>
                  <h2 className="text-2xl font-extrabold tracking-tight mt-1">{selectedCity.name}</h2>
                  <div className="text-xs text-[#b5a99f] mt-0.5">{selectedCity.controllingFaction}</div>
                </div>
                <span className="px-3 py-1 rounded-full mint-glow-pill text-emerald-300 text-xs font-bold tabular-nums shrink-0">
                  Infra Lv.{selectedCity.infrastructureLvl}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 text-sm tabular-nums">
                <div className="rounded-2xl bg-black/35 border border-white/[0.07] p-3.5">
                  <div className="text-xs text-[#9e9187] flex items-center gap-1">
                    <TrendingUp className="w-3.5 h-3.5 text-emerald-400" /> City GDP
                  </div>
                  <div className="font-extrabold text-[#f5efe8] text-base mt-1">
                    {formatCents(selectedCity.gdpCents)}
                  </div>
                </div>
                <div className="rounded-2xl bg-black/35 border border-white/[0.07] p-3.5">
                  <div className="text-xs text-[#9e9187] flex items-center gap-1">
                    <Users className="w-3.5 h-3.5 text-[#ea6d2f]" /> Population
                  </div>
                  <div className="font-extrabold text-base mt-1">
                    {selectedCity.population.toLocaleString()}
                  </div>
                </div>
                <div className="rounded-2xl bg-black/35 border border-white/[0.07] p-3.5">
                  <div className="text-xs text-[#9e9187]">Tax Policy</div>
                  <div className="font-bold mt-1">{(selectedCity.taxRateBps / 100).toFixed(2)}%</div>
                </div>
                <div className="rounded-2xl bg-black/35 border border-white/[0.07] p-3.5">
                  <div className="text-xs text-[#9e9187] flex items-center gap-1">
                    <Building2 className="w-3.5 h-3.5 text-amber-400" /> Firms
                  </div>
                  <div className="font-bold mt-1">{selectedCity._count?.companies ?? 0}</div>
                </div>
              </div>

              {feedback && (
                <div
                  className={`rounded-2xl p-3 text-xs ${
                    feedback.type === 'ok'
                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                      : 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                  }`}
                >
                  {feedback.text}
                </div>
              )}

              <form onSubmit={handleInvest} className="space-y-3 pt-3 border-t border-white/10">
                <label className="block text-xs text-[#e7ddd4] font-semibold">
                  Invest in Municipal Infrastructure (USD)
                </label>
                <div className="flex gap-2">
                  <input
                    type="number"
                    min={10}
                    max={1000000}
                    step={10}
                    value={investDollars}
                    onChange={(e) => setInvestDollars(e.target.value)}
                    className="flex-1 rounded-full bg-black/50 border border-white/15 px-4 py-2.5 text-sm tabular-nums outline-none focus:border-[#ea6d2f]"
                  />
                  <button
                    type="submit"
                    disabled={investing}
                    className="px-5 py-2.5 rounded-full bg-[#ea6d2f] text-white font-bold text-sm hover:bg-[#f47b38] disabled:opacity-50 flex items-center gap-1.5 shadow-lg shadow-[#ea6d2f]/25 transition"
                  >
                    <Coins className="w-4 h-4" />
                    {investing ? 'Sending...' : 'Invest'}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Biome Activity Bar Chart (Image 3 Mint Highlight Bar Style) */}
          <div className="fintech-card rounded-3xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm font-bold">Biome Activity</div>
                <div className="text-xs text-[#8c7f75]">Regional GDP distribution</div>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-400 text-[11px] font-bold">
                6 Biomes
              </span>
            </div>

            <div className="grid grid-cols-6 gap-2 items-end h-36 pt-6">
              {biomeStats.map((b) => {
                const heightPct = Math.max(22, Math.round((b.gdpCents / maxBiomeGdp) * 100));
                const isPeak = b.gdpCents === maxBiomeGdp;
                return (
                  <button
                    key={b.code}
                    type="button"
                    onClick={() => {
                      setActiveRegionCode(b.code);
                      if (b.city) setSelectedCity(b.city);
                    }}
                    className="flex flex-col items-center justify-end h-full group focus:outline-none"
                  >
                    {isPeak && (
                      <span className="mb-1 px-1.5 py-0.5 rounded-full bg-emerald-400 text-slate-950 text-[9px] font-extrabold tabular-nums">
                        Peak
                      </span>
                    )}
                    <div
                      className={`w-full rounded-t-xl transition-all ${
                        isPeak
                          ? 'bg-gradient-to-t from-emerald-600 to-emerald-400 shadow-[0_0_20px_rgba(52,211,153,0.45)]'
                          : 'bg-gradient-to-t from-[#241d18] to-[#3a2d24] group-hover:from-[#ea6d2f]/40 group-hover:to-[#ea6d2f]/70'
                      }`}
                      style={{ height: `${heightPct}%` }}
                    />
                    <span className="mt-1.5 text-[10px] text-[#8c7f75] group-hover:text-white truncate max-w-full">
                      {b.name}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
