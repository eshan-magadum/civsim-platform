'use client';

import Link from 'next/link';
import { useState } from 'react';
import { apiFetch } from '@/lib/api';

export default function RegisterPage() {
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [devToken, setDevToken] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{ devVerificationToken: string }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ email, username, password }),
      });
      setDevToken(res.devVerificationToken);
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
          <h1 className="text-2xl font-extrabold tracking-tight mt-2">Register Citizen</h1>
          <p className="text-sm text-[#9e9187] mt-1">
            Receive a $25,000.00 starter capital grant upon registration.
          </p>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-sm text-rose-300">
            {error}
          </div>
        )}

        {devToken ? (
          <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-4 space-y-3 text-sm">
            <div className="font-semibold text-emerald-300">Citizen Created!</div>
            <p className="text-[#e7ddd4]">
              In local dev mode, use this verification token to verify your email:
            </p>
            <code className="block break-all rounded-xl bg-black/60 p-2.5 text-xs text-[#fb923c]">
              {devToken}
            </code>
            <Link
              href={`/verify?token=${encodeURIComponent(devToken)}`}
              className="block text-center rounded-full bg-emerald-500 text-slate-950 font-bold py-2.5 hover:bg-emerald-400 transition"
            >
              Verify Email Now →
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs text-[#b5a99f] mb-1">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl bg-black/50 border border-white/10 px-3.5 py-2.5 text-sm focus:border-[#ea6d2f] outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-[#b5a99f] mb-1">Username (letters, numbers, _)</label>
              <input
                type="text"
                required
                minLength={3}
                maxLength={24}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="nova_founder"
                className="w-full rounded-xl bg-black/50 border border-white/10 px-3.5 py-2.5 text-sm focus:border-[#ea6d2f] outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-[#b5a99f] mb-1">Password (min 8 chars)</label>
              <input
                type="password"
                required
                minLength={8}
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
              {loading ? 'Creating Citizen...' : 'Register'}
            </button>
          </form>
        )}

        <div className="text-xs text-[#9e9187] pt-3 border-t border-white/10 text-center">
          Already registered?{' '}
          <Link href="/login" className="text-[#fb923c] hover:underline">
            Sign In
          </Link>
        </div>
      </div>
    </div>
  );
}
