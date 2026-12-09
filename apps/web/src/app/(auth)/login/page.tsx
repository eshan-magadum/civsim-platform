'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { apiFetch, setAuthTokens } from '@/lib/api';
import { resetSocket } from '@/lib/socket';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('alice@civsim.io');
  const [password, setPassword] = useState('CivSim!2026');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{ accessToken: string; refreshToken: string }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setAuthTokens(res.accessToken, res.refreshToken);
      resetSocket();
      router.push('/play/world');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#0d0b09] flex items-center justify-center px-4">
      <div className="w-full max-w-md copper-glow-card rounded-3xl p-8 space-y-6">
        <div>
          <Link href="/" className="text-xs uppercase tracking-widest text-[#fb923c] font-semibold">
            ← CivSim Federation
          </Link>
          <h1 className="text-2xl font-extrabold tracking-tight mt-2">Citizen Sign In</h1>
          <p className="text-sm text-[#9e9187] mt-1">
            Access your wallet, companies, stock portfolio, and live chat.
          </p>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-sm text-rose-300">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs text-[#b5a99f] mb-1">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-xl bg-black/50 border border-white/10 px-3.5 py-2.5 text-sm focus:border-[#ea6d2f] outline-none"
            />
          </div>
          <div>
            <label className="block text-xs text-[#b5a99f] mb-1">Password</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl bg-black/50 border border-white/10 px-3.5 py-2.5 text-sm focus:border-[#ea6d2f] outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-full bg-[#ea6d2f] text-white font-bold py-2.5 hover:bg-[#f47b38] disabled:opacity-50 transition"
          >
            {loading ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        <div className="flex items-center justify-between text-xs text-[#9e9187] pt-3 border-t border-white/10">
          <Link href="/register" className="hover:text-[#fb923c]">
            Create Citizen Account
          </Link>
          <Link href="/reset-password" className="hover:text-[#fb923c]">
            Forgot Password?
          </Link>
        </div>
      </div>
    </div>
  );
}
