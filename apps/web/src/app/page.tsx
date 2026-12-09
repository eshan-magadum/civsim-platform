'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Building2,
  Globe2,
  LineChart,
  MessageSquare,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Users,
} from 'lucide-react';
import { formatCents } from '@civsim/shared';
import { apiFetch } from '@/lib/api';

interface WorldSummary {
  stats: {
    citizens: number;
    onlinePlayers: number;
    companies: number;
    totalTrades: number;
    totalGdpCents: number;
  };
  announcements: Array<{ id: string; title: string; body: string; severity: string }>;
}

export default function LandingPage() {
  const [world, setWorld] = useState<WorldSummary | null>(null);

  useEffect(() => {
    apiFetch<WorldSummary>('/api/world/map')
      .then(setWorld)
      .catch(() => {});
  }, []);

  return (
    <div className="min-h-screen bg-[#0d0b09] text-[#f5efe8] relative overflow-hidden">
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 18% 12%, rgba(234,109,47,0.22), transparent 44%), radial-gradient(circle at 82% 24%, rgba(52,211,153,0.14), transparent 45%)',
        }}
      />

      <header className="relative z-10 max-w-7xl mx-auto px-6 py-5 flex items-center justify-between border-b border-white/[0.07]">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-emerald-400 to-emerald-600 flex items-center justify-center font-extrabold text-[#0d0b09] shadow-lg shadow-emerald-500/20">
            C
          </div>
          <div>
            <span className="font-extrabold tracking-tight text-lg">CIVSIM</span>
            <span className="ml-2 text-xs uppercase tracking-widest text-[#ea6d2f] font-semibold">
              Federation
            </span>
          </div>
        </div>
        <nav className="flex items-center gap-3">
          <Link href="/play/world" className="text-sm text-[#b5a99f] hover:text-white px-3 py-2">
            World Map
          </Link>
          <Link href="/play/exchange" className="text-sm text-[#b5a99f] hover:text-white px-3 py-2">
            Exchange
          </Link>
          <Link
            href="/login"
            className="text-sm px-4 py-2 rounded-full border border-white/15 hover:bg-white/5 transition"
          >
            Sign In
          </Link>
          <Link
            href="/register"
            className="text-sm font-semibold px-5 py-2 rounded-full bg-[#ea6d2f] text-white hover:bg-[#f47b38] transition shadow-lg shadow-[#ea6d2f]/25"
          >
            Join Federation
          </Link>
        </nav>
      </header>

      <main className="relative z-10 max-w-7xl mx-auto px-6 pt-14 pb-24">
        {world?.announcements?.[0] && (
          <div className="mb-8 rounded-2xl border border-[#ea6d2f]/30 bg-[#ea6d2f]/10 px-4 py-3 flex items-center justify-between gap-4 text-sm">
            <div>
              <span className="font-semibold text-[#fb923c] mr-2">
                [{world.announcements[0].title}]
              </span>
              <span className="text-[#f5efe8]">{world.announcements[0].body}</span>
            </div>
            <span className="text-xs uppercase tracking-wider text-emerald-400 shrink-0 font-semibold">
              Live
            </span>
          </div>
        )}

        <div className="grid lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full mint-glow-pill text-emerald-300 text-xs font-semibold">
              <Sparkles className="w-3.5 h-3.5" />
              Persistent Digital Civilization & Real-Time Economy
            </div>
            <h1 className="text-4xl sm:text-6xl font-extrabold tracking-tight leading-[1.08]">
              Build Empires. <br />
              <span className="bg-gradient-to-r from-[#fb923c] via-[#ea6d2f] to-emerald-400 bg-clip-text text-transparent">
                Command Markets.
              </span>
              <br />
              Shape the World.
            </h1>
            <p className="text-lg text-[#b5a99f] max-w-2xl leading-relaxed">
              Incorporate public enterprises, invest in sprawling coastal and alpine cities,
              trade live shares on an order-book exchange, and govern a persistent double-entry
              digital economy.
            </p>
            <div className="flex flex-wrap gap-3.5 pt-2">
              <Link
                href="/register"
                className="px-6 py-3.5 rounded-full bg-[#ea6d2f] text-white font-bold hover:bg-[#f47b38] transition shadow-lg shadow-[#ea6d2f]/30 flex items-center gap-2"
              >
                Create Citizen ($25,000 Grant)
                <ArrowUpRight className="w-4 h-4" />
              </Link>
              <Link
                href="/play/world"
                className="px-6 py-3.5 rounded-full fintech-card font-semibold text-[#f5efe8] hover:border-[#ea6d2f]/50 transition"
              >
                Explore World Map
              </Link>
              <a
                href="http://localhost:3001"
                target="_blank"
                rel="noreferrer"
                className="px-5 py-3.5 rounded-full border border-white/15 text-[#b5a99f] hover:text-white hover:bg-white/5 transition text-sm flex items-center gap-2"
              >
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                Admin Portal
              </a>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="copper-glow-card rounded-3xl p-6 space-y-5">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <span className="text-xs uppercase tracking-widest text-[#b5a99f] font-semibold">
                  Live World Telemetry
                </span>
                <span className="inline-flex items-center gap-1.5 text-xs text-emerald-400 font-semibold">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  Synced
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3.5">
                <StatCard
                  label="Global GDP"
                  value={world ? formatCents(world.stats.totalGdpCents) : 'Loading...'}
                />
                <StatCard
                  label="Registered Citizens"
                  value={world ? String(world.stats.citizens) : '—'}
                />
                <StatCard
                  label="Listed Enterprises"
                  value={world ? String(world.stats.companies) : '—'}
                />
                <StatCard
                  label="Online Now"
                  value={world ? String(world.stats.onlinePlayers) : '—'}
                />
              </div>
              <div className="rounded-2xl bg-black/40 border border-white/[0.07] p-4 text-xs text-[#9e9187] space-y-1">
                <div className="text-[#f5efe8] font-semibold">Demo Citizen Account</div>
                <div>Email: <code className="text-[#fb923c]">alice@civsim.io</code></div>
                <div>Password: <code className="text-[#fb923c]">CivSim!2026</code></div>
              </div>
            </div>
          </div>
        </div>

        <section className="mt-20 grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
          <FeatureCard
            icon={<Globe2 className="w-5 h-5 text-[#ea6d2f]" />}
            title="Satellite World Map"
            desc="Explore 6 biomes and 12 cities. Invest capital to boost GDP, population, and infrastructure."
          />
          <FeatureCard
            icon={<LineChart className="w-5 h-5 text-emerald-400" />}
            title="Order-Book Exchange"
            desc="Limit & market orders, live candlestick charts, escrow protection, and WebSocket trade tape."
          />
          <FeatureCard
            icon={<Building2 className="w-5 h-5 text-amber-400" />}
            title="Corporate Founding & IPO"
            desc="Incorporate firms in any city, fund treasuries, issue shares, and distribute dividends."
          />
          <FeatureCard
            icon={<MessageSquare className="w-5 h-5 text-sky-400" />}
            title="Live Social & 3D Avatars"
            desc="Real-time regional chat, private DMs, friend networks, XP levels, and 3D-inspired avatars."
          />
        </section>

        <section className="mt-10 grid sm:grid-cols-2 gap-5">
          <div className="fintech-card rounded-3xl p-6 flex items-start gap-4">
            <TrendingUp className="w-6 h-6 text-emerald-400 shrink-0 mt-1" />
            <div>
              <h3 className="font-bold text-lg">Double-Entry Financial Integrity</h3>
              <p className="text-sm text-[#9e9187] mt-1">
                Every transfer, escrow lock, and trade settlement executes atomically with idempotency keys
                and concurrency protection.
              </p>
            </div>
          </div>
          <div className="fintech-card rounded-3xl p-6 flex items-start gap-4">
            <Users className="w-6 h-6 text-[#ea6d2f] shrink-0 mt-1" />
            <div>
              <h3 className="font-bold text-lg">Role-Based Admin Operations</h3>
              <p className="text-sm text-[#9e9187] mt-1">
                Dedicated Admin Portal at port 3001 with RBAC permissions, audit logs, fraud alerts,
                feature flags, maintenance mode, and CSV exports.
              </p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-black/35 border border-white/[0.08] p-3.5">
      <div className="text-xs text-[#9e9187]">{label}</div>
      <div className="text-lg font-bold text-[#f5efe8] mt-1 truncate tabular-nums">{value}</div>
    </div>
  );
}

function FeatureCard({
  icon,
  title,
  desc,
}: {
  icon: React.ReactNode;
  title: string;
  desc: string;
}) {
  return (
    <div className="fintech-card rounded-3xl p-5 space-y-2.5">
      <div className="w-10 h-10 rounded-2xl bg-white/[0.05] flex items-center justify-center">{icon}</div>
      <h3 className="font-semibold text-base">{title}</h3>
      <p className="text-sm text-[#9e9187] leading-relaxed">{desc}</p>
    </div>
  );
}
