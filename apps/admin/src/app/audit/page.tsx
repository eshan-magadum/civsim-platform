'use client';

import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { adminFetch, downloadAdminCsv } from '@/lib/api';

interface AuditRow {
  id: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  metadata: string;
  createdAt: string;
}

export default function AdminAuditPage() {
  const [logs, setLogs] = useState<AuditRow[]>([]);
  const [err, setErr] = useState('');

  useEffect(() => {
    adminFetch<AuditRow[]>('/api/admin/audit-logs')
      .then(setLogs)
      .catch((e) => setErr((e as Error).message));
  }, []);

  return (
    <AdminShell>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">Immutable Admin Audit Logs</h1>
            <p className="text-sm text-slate-400">Every administrative mutation is logged with actor, role, target, and timestamp.</p>
          </div>
          <button
            onClick={() => downloadAdminCsv('audit-logs').catch((e) => setErr((e as Error).message))}
            className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold flex items-center gap-2 border border-slate-700"
          >
            <Download className="w-4 h-4" /> Export Audit CSV
          </button>
        </div>

        {err && <div className="rounded-lg bg-rose-500/10 border border-rose-500/40 p-3 text-xs text-rose-300">{err}</div>}

        <div className="rounded-2xl border border-slate-800 bg-[#0b0f18] overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 text-slate-400">
              <tr>
                <th className="p-3">Timestamp</th>
                <th className="p-3">Actor</th>
                <th className="p-3">Action</th>
                <th className="p-3">Target</th>
                <th className="p-3">Metadata</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="p-3 text-slate-400">{new Date(l.createdAt).toLocaleString()}</td>
                  <td className="p-3">
                    <span className="font-semibold text-white">{l.actorEmail}</span>{' '}
                    <span className="text-sky-300">({l.actorRole})</span>
                  </td>
                  <td className="p-3 font-bold text-amber-300">{l.action}</td>
                  <td className="p-3">{l.targetType}:{l.targetId}</td>
                  <td className="p-3 text-slate-400 font-mono">{l.metadata}</td>
                </tr>
              ))}
              {logs.length === 0 && (
                <tr>
                  <td colSpan={5} className="p-6 text-center text-slate-500">
                    No admin actions recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </AdminShell>
  );
}
