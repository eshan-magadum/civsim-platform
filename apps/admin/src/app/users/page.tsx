'use client';

import { useCallback, useEffect, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { formatCents, ROLES } from '@civsim/shared';
import { AdminShell } from '@/components/AdminShell';
import { adminFetch, downloadAdminCsv } from '@/lib/api';

interface AdminUserRow {
  id: string;
  email: string;
  username: string;
  role: string;
  emailVerified: boolean;
  isSuspended: boolean;
  suspendReason: string | null;
  balanceCents: number;
  createdAt: string;
}

export default function AdminUsersPage() {
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [query, setQuery] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const loadUsers = useCallback(async (q = '') => {
    try {
      const data = await adminFetch<AdminUserRow[]>(`/api/admin/users?q=${encodeURIComponent(q)}`);
      setUsers(data);
    } catch (e) {
      setErr((e as Error).message);
    }
  }, []);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  async function updateUser(id: string, body: { role?: string; isSuspended?: boolean; suspendReason?: string }) {
    setErr('');
    setMsg('');
    try {
      await adminFetch(`/api/admin/users/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      });
      setMsg('User updated and recorded in audit log.');
      await loadUsers(query);
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  return (
    <AdminShell>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">User Management & RBAC</h1>
            <p className="text-sm text-slate-400">Assign administrative roles, suspend accounts, and export reports.</p>
          </div>
          <button
            onClick={() => downloadAdminCsv('users').catch((e) => setErr((e as Error).message))}
            className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold flex items-center gap-2 border border-slate-700"
          >
            <Download className="w-4 h-4" /> Export Users CSV
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadUsers(query);
          }}
          className="flex gap-2"
        >
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by email or username..."
              className="w-full rounded-lg bg-[#0b0f18] border border-slate-800 pl-9 pr-3 py-2 text-sm"
            />
          </div>
          <button type="submit" className="px-4 py-2 rounded-lg bg-sky-500 text-slate-950 font-semibold text-sm">
            Search
          </button>
        </form>

        {err && <div className="rounded-lg bg-rose-500/10 border border-rose-500/40 p-3 text-xs text-rose-300">{err}</div>}
        {msg && <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/40 p-3 text-xs text-emerald-300">{msg}</div>}

        <div className="rounded-2xl border border-slate-800 bg-[#0b0f18] overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 text-slate-400">
              <tr>
                <th className="p-3">User</th>
                <th className="p-3">Role</th>
                <th className="p-3">Wallet</th>
                <th className="p-3">Status</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {users.map((u) => (
                <tr key={u.id} className="hover:bg-slate-900/40">
                  <td className="p-3">
                    <div className="font-semibold text-white">{u.username}</div>
                    <div className="text-slate-400">{u.email}</div>
                  </td>
                  <td className="p-3">
                    <select
                      value={u.role}
                      onChange={(e) => updateUser(u.id, { role: e.target.value })}
                      className="rounded bg-black/50 border border-slate-700 px-2 py-1 text-xs"
                    >
                      {ROLES.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="p-3 font-semibold text-emerald-300">{formatCents(u.balanceCents)}</td>
                  <td className="p-3">
                    {u.isSuspended ? (
                      <span className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-300">Suspended</span>
                    ) : (
                      <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300">Active</span>
                    )}
                  </td>
                  <td className="p-3 text-right">
                    <button
                      onClick={() =>
                        updateUser(u.id, {
                          isSuspended: !u.isSuspended,
                          suspendReason: !u.isSuspended ? 'Suspended by admin portal' : undefined,
                        })
                      }
                      className={`px-3 py-1 rounded font-semibold ${
                        u.isSuspended
                          ? 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30'
                          : 'bg-rose-500/20 text-rose-300 hover:bg-rose-500/30'
                      }`}
                    >
                      {u.isSuspended ? 'Unsuspend' : 'Suspend'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AdminShell>
  );
}
