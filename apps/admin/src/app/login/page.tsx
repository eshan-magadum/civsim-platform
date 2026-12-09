'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { isAdminRole } from '@civsim/shared';
import { adminFetch, setAdminSession } from '@/lib/api';

export default function AdminLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('superadmin@civsim.io');
  const [password, setPassword] = useState('CivSim!2026');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await adminFetch<{
        accessToken: string;
        user: { id: string; email: string; username: string; role: string; permissions: string[] };
      }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });

      if (!isAdminRole(res.user.role)) {
        setError('Access denied: standard USER accounts cannot access the Admin Portal.');
        setLoading(false);
        return;
      }

      setAdminSession(res.accessToken, res.user);
      router.push('/');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#07090e] flex items-center justify-center px-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#0b0f18] p-8 space-y-6 shadow-2xl">
        <div className="flex items-center gap-3">
          <ShieldAlert className="w-8 h-8 text-rose-400" />
          <div>
            <h1 className="text-xl font-bold">CivSim Admin Portal</h1>
            <p className="text-xs text-slate-400">Restricted RBAC Command Interface</p>
          </div>
        </div>

        {error && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-300">
            {error}
          </div>
        )}

        <form onSubmit={handleLogin} className="space-y-4">
          <div>
            <label className="block text-xs text-slate-400 mb-1">Admin Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg bg-black/50 border border-slate-700 px-3 py-2.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Password</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg bg-black/50 border border-slate-700 px-3 py-2.5 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-sky-500 text-slate-950 font-bold py-2.5 hover:bg-sky-400 disabled:opacity-50"
          >
            {loading ? 'Authenticating...' : 'Authenticate Admin Session'}
          </button>
        </form>

        <div className="rounded-xl bg-black/40 border border-slate-800 p-3 text-[11px] text-slate-400 space-y-1">
          <div className="font-semibold text-slate-300">Seeded RBAC Accounts (Pass: CivSim!2026)</div>
          <div>superadmin@civsim.io • moderator@civsim.io • finance@civsim.io • analyst@civsim.io • support@civsim.io</div>
        </div>
      </div>
    </div>
  );
}
