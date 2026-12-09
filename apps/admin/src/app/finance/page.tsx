'use client';

import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Download } from 'lucide-react';
import { formatCents } from '@civsim/shared';
import { AdminShell } from '@/components/AdminShell';
import { adminFetch, downloadAdminCsv } from '@/lib/api';

interface LedgerRow {
  id: string;
  txGroupId: string;
  amountCents: number;
  balanceAfter: number;
  referenceType: string;
  description: string;
  createdAt: string;
  account: { label: string; ownerType: string; user: { username: string } | null };
}

interface FraudRow {
  id: string;
  userId: string;
  type: string;
  severity: string;
  details: string;
  status: string;
  createdAt: string;
}

export default function AdminFinancePage() {
  const [entries, setEntries] = useState<LedgerRow[]>([]);
  const [alerts, setAlerts] = useState<FraudRow[]>([]);
  const [err, setErr] = useState('');

  const loadData = useCallback(async () => {
    try {
      const [txs, fr] = await Promise.all([
        adminFetch<LedgerRow[]>('/api/admin/transactions'),
        adminFetch<FraudRow[]>('/api/admin/fraud-alerts'),
      ]);
      setEntries(txs);
      setAlerts(fr);
    } catch (e) {
      setErr((e as Error).message);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function resolveAlert(id: string, status: 'REVIEWED' | 'DISMISSED' | 'ESCALATED') {
    try {
      await adminFetch(`/api/admin/fraud-alerts/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await loadData();
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  return (
    <AdminShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">Ledger Transaction Monitor & Fraud Detection</h1>
            <p className="text-sm text-slate-400">Double-entry ledger audit stream and automated anomaly alerts.</p>
          </div>
          <button
            onClick={() => downloadAdminCsv('transactions').catch((e) => setErr((e as Error).message))}
            className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold flex items-center gap-2 border border-slate-700"
          >
            <Download className="w-4 h-4" /> Export Ledger CSV
          </button>
        </div>

        {err && <div className="rounded-lg bg-rose-500/10 border border-rose-500/40 p-3 text-xs text-rose-300">{err}</div>}

        <div className="rounded-2xl border border-slate-800 bg-[#0b0f18] p-5 space-y-3">
          <h2 className="font-semibold text-sm flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-400" />
            Fraud Alerts ({alerts.length})
          </h2>
          {alerts.length === 0 ? (
            <div className="text-xs text-slate-500">No fraud alerts triggered.</div>
          ) : (
            <div className="space-y-2 text-xs">
              {alerts.map((a) => (
                <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 bg-white/5 p-3 rounded-lg">
                  <div>
                    <span className="font-bold text-rose-300 mr-2">[{a.severity}] {a.type}</span>
                    <span className="text-slate-300">{a.details}</span>
                    <span className="ml-2 text-slate-400">({a.status})</span>
                  </div>
                  {a.status === 'OPEN' && (
                    <div className="flex gap-2">
                      <button onClick={() => resolveAlert(a.id, 'REVIEWED')} className="px-2 py-1 rounded bg-emerald-500/20 text-emerald-300">
                        Mark Reviewed
                      </button>
                      <button onClick={() => resolveAlert(a.id, 'ESCALATED')} className="px-2 py-1 rounded bg-rose-500/20 text-rose-300">
                        Escalate
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-800 bg-[#0b0f18] overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 text-slate-400">
              <tr>
                <th className="p-3">Time</th>
                <th className="p-3">Account</th>
                <th className="p-3">Type</th>
                <th className="p-3">Amount</th>
                <th className="p-3">Balance After</th>
                <th className="p-3">Description</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {entries.map((e) => (
                <tr key={e.id}>
                  <td className="p-3 text-slate-400">{new Date(e.createdAt).toLocaleString()}</td>
                  <td className="p-3 font-medium">{e.account.label}</td>
                  <td className="p-3 text-sky-300">{e.referenceType}</td>
                  <td className={`p-3 font-bold ${e.amountCents >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                    {e.amountCents >= 0 ? '+' : ''}
                    {formatCents(e.amountCents)}
                  </td>
                  <td className="p-3">{formatCents(e.balanceAfter)}</td>
                  <td className="p-3 text-slate-400">{e.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AdminShell>
  );
}
