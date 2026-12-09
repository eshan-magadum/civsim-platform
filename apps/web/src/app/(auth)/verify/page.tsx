'use client';

import Link from 'next/link';
import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { apiFetch } from '@/lib/api';

function VerifyInner() {
  const params = useSearchParams();
  const [token, setToken] = useState(params.get('token') || '');
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [message, setMessage] = useState('');

  async function verify(tok: string) {
    setStatus('loading');
    setMessage('');
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/verify-email', {
        method: 'POST',
        body: JSON.stringify({ token: tok }),
      });
      setStatus('success');
      setMessage(res.message);
    } catch (err) {
      setStatus('error');
      setMessage((err as Error).message);
    }
  }

  useEffect(() => {
    const initial = params.get('token');
    if (initial) {
      setToken(initial);
      verify(initial);
    }
  }, [params]);

  return (
    <div className="min-h-screen bg-[#0d0b09] flex items-center justify-center px-4">
      <div className="w-full max-w-md copper-glow-card rounded-3xl p-8 space-y-5">
        <h1 className="text-2xl font-extrabold tracking-tight">Email Verification</h1>
        {status === 'success' && (
          <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm text-emerald-300">
            {message} (+150 XP Verified Citizen achievement!)
          </div>
        )}
        {status === 'error' && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-300">
            {message}
          </div>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            verify(token);
          }}
          className="space-y-3"
        >
          <input
            type="text"
            required
            placeholder="Paste verification token"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            className="w-full rounded-xl bg-black/50 border border-white/10 px-3.5 py-2.5 text-sm"
          />
          <button
            type="submit"
            disabled={status === 'loading'}
            className="w-full rounded-full bg-[#ea6d2f] text-white font-bold py-2.5 hover:bg-[#f47b38]"
          >
            {status === 'loading' ? 'Verifying...' : 'Verify Token'}
          </button>
        </form>
        <Link href="/login" className="block text-center text-sm text-[#fb923c] hover:underline">
          Go to Sign In →
        </Link>
      </div>
    </div>
  );
}

export default function VerifyPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-obsidian" />}>
      <VerifyInner />
    </Suspense>
  );
}
