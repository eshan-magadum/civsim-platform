'use client';

import { useEffect, useState } from 'react';
import { formatCents } from '@civsim/shared';
import { AdminShell } from '@/components/AdminShell';
import { adminFetch } from '@/lib/api';

interface OverviewResponse {
  kpis: {
    totalUsers: number;
    suspendedUsers: number;
    onlinePlayers: number;
    totalCompanies: number;
    totalTrades: number;
    tradeVolumeCents: number;
    openFraudAlerts: number;
    ledgerEntriesCount: number;
  };
  maintenance: { enabled: boolean; message: string };
  health: {
    status: string;
    uptimeSeconds: number;
    rssMb: number;
    heapUsedMb: number;
    nodeVersion: string;
  };
}

export default function AdminOverviewPage() {
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    adminFetch<OverviewResponse>('/api/admin/overview')
      .then(setData)
      .catch((err) => setError((err as Error).message));
  }, []);

  return (
    <AdminShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">Platform Overview & Server Health</h1>
            <p className="text-sm text-slate-400">Real-time database telemetry, economy volume, and node health.</p>
          </div>
          {data && (
            <span
              className={`px-3 py-1.5 rounded-full text-xs font-bold ${
                data.maintenance.enabled
                  ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                  : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
              }`}
            >
              {data.maintenance.enabled ? 'MAINTENANCE MODE ON' : 'PLATFORM OPERATIONAL'}
            </span>
          )}
        </div>

        {error && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-300">
            {error}
          </div>
        )}

        {data && (
          <>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <Kpi label="Total Users" value={String(data.kpis.totalUsers)} sub={`${data.kpis.suspendedUsers} suspended`} />
              <Kpi label="Online Sockets" value={String(data.kpis.onlinePlayers)} sub={`${data.kpis.totalCompanies} companies`} />
              <Kpi label="Trade Volume" value={formatCents(data.kpis.tradeVolumeCents)} sub={`${data.kpis.totalTrades} trades executed`} />
              <Kpi label="Open Fraud Alerts" value={String(data.kpis.openFraudAlerts)} sub={`${data.kpis.ledgerEntriesCount} ledger entries`} />
            </div>

            <div className="rounded-2xl border border-slate-800 bg-[#0b0f18] p-5 space-y-3">
              <h2 className="font-semibold text-sm uppercase tracking-wider text-slate-400">API Node Health</h2>
              <div className="grid sm:grid-cols-4 gap-4 text-sm">
                <div>
                  <div className="text-xs text-slate-400">Status</div>
                  <div className="font-bold text-emerald-400 uppercase">{data.health.status}</div>
                </div>
                <div>
                  <div className="text-xs text-slate-400">Uptime</div>
                  <div className="font-bold">{data.health.uptimeSeconds}s</div>
                </div>
                <div>
                  <div className="text-xs text-slate-400">Memory (RSS / Heap)</div>
                  <div className="font-bold">{data.health.rssMb} MB / {data.health.heapUsedMb} MB</div>
                </div>
                <div>
                  <div className="text-xs text-slate-400">Runtime</div>
                  <div className="font-bold">{data.health.nodeVersion}</div>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </AdminShell>
  );
}

function Kpi({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-2xl border border-slate-800 bg-[#0b0f18] p-5">
      <div className="text-xs text-slate-400">{label}</div>
      <div className="text-2xl font-extrabold mt-1">{value}</div>
      <div className="text-xs text-slate-500 mt-1">{sub}</div>
    </div>
  );
}
