'use client';

import Link from 'next/link';
import { useState } from 'react';
import { apiFetch } from '@/lib/api';

export default function ResetPasswordPage() {
  const [email, setEmail] = useState('');
  const [token, setToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [devToken, setDevToken] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function requestReset(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      const res = await apiFetch<{ message: string; devResetToken?: string }>(
        '/api/auth/forgot-password',
        {
          method: 'POST',
          body: JSON.stringify({ email }),
        }
      );
      setMessage(res.message);
      if (res.devResetToken) {
        setDevToken(res.devResetToken);
        setToken(res.devResetToken);
      }
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function submitReset(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token, newPassword }),
      });
      setMessage(res.message);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="min-h-screen bg-[#0d0b09] flex items-center justify-center px-4">
      <div className="w-full max-w-md copper-glow-card rounded-3xl p-8 space-y-6">
        <div>
          <Link href="/login" className="text-xs text-[#fb923c] font-semibold">
            ← Back to Sign In
          </Link>
          <h1 className="text-2xl font-extrabold tracking-tight mt-2">Password Recovery</h1>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-300">
            {error}
          </div>
        )}
        {message && (
          <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm text-emerald-300">
            {message}
          </div>
        )}

        <form onSubmit={requestReset} className="space-y-3">
          <label className="block text-xs text-[#b5a99f]">1. Request Reset Token</label>
          <input
            type="email"
            required
            placeholder="Your registered email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded-xl bg-black/50 border border-white/10 px-3.5 py-2 text-sm"
          />
          <button
            type="submit"
            className="w-full rounded-full border border-[#ea6d2f]/50 text-[#fb923c] font-semibold py-2 text-sm hover:bg-[#ea6d2f]/10"
          >
            Generate Reset Token
          </button>
        </form>

        {devToken && (
          <div className="text-xs bg-black/50 p-2.5 rounded-xl border border-white/10 break-all text-[#fb923c]">
            Dev Token: {devToken}
          </div>
        )}

        <form onSubmit={submitReset} className="space-y-3 pt-3 border-t border-white/10">
          <label className="block text-xs text-[#b5a99f]">2. Set New Password</label>
          <input
            type="text"
            required
            placeholder="Reset token"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            className="w-full rounded-xl bg-black/50 border border-white/10 px-3.5 py-2 text-sm"
          />
          <input
            type="password"
            required
            minLength={8}
            placeholder="New password (min 8 chars)"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="w-full rounded-xl bg-black/50 border border-white/10 px-3.5 py-2 text-sm"
          />
          <button
            type="submit"
            className="w-full rounded-full bg-[#ea6d2f] text-white font-bold py-2 text-sm hover:bg-[#f47b38]"
          >
            Reset Password
          </button>
        </form>
      </div>
    </div>
  );
}
