'use client';

import { useCallback, useEffect, useState } from 'react';
import { Megaphone, Power, ToggleRight } from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { adminFetch } from '@/lib/api';

interface FlagItem {
  id: string;
  key: string;
  enabled: boolean;
  description: string;
}

interface AnnouncementItem {
  id: string;
  title: string;
  body: string;
  severity: string;
  active: boolean;
  createdAt: string;
}

export default function AdminOperationsPage() {
  const [flags, setFlags] = useState<FlagItem[]>([]);
  const [maintEnabled, setMaintEnabled] = useState(false);
  const [maintMsg, setMaintMsg] = useState('');
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annSeverity, setAnnSeverity] = useState<'INFO' | 'WARNING' | 'CRITICAL'>('INFO');
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');

  const loadAll = useCallback(async () => {
    try {
      const [fl, maint, anns] = await Promise.all([
        adminFetch<FlagItem[]>('/api/admin/feature-flags'),
        adminFetch<{ enabled: boolean; message: string }>('/api/admin/maintenance'),
        adminFetch<AnnouncementItem[]>('/api/admin/announcements'),
      ]);
      setFlags(fl);
      setMaintEnabled(maint.enabled);
      setMaintMsg(maint.message);
      setAnnouncements(anns);
    } catch (e) {
      setErr((e as Error).message);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function toggleFlag(key: string, enabled: boolean) {
    setErr('');
    setOk('');
    try {
      await adminFetch(`/api/admin/feature-flags/${key}`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled }),
      });
      setOk(`Feature flag "${key}" set to ${enabled}`);
      await loadAll();
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  async function saveMaintenance(enabled: boolean) {
    setErr('');
    setOk('');
    try {
      await adminFetch('/api/admin/maintenance', {
        method: 'PUT',
        body: JSON.stringify({ enabled, message: maintMsg }),
      });
      setMaintEnabled(enabled);
      setOk(`Maintenance mode ${enabled ? 'ENABLED' : 'DISABLED'}`);
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  async function postAnnouncement(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    setOk('');
    try {
      await adminFetch('/api/admin/announcements', {
        method: 'POST',
        body: JSON.stringify({ title: annTitle, body: annBody, severity: annSeverity }),
      });
      setAnnTitle('');
      setAnnBody('');
      setOk('Announcement broadcast published.');
      await loadAll();
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  return (
    <AdminShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold">Feature Flags, Maintenance & Announcements</h1>
          <p className="text-sm text-slate-400">Live runtime controls across the CivSim platform.</p>
        </div>

        {err && <div className="rounded-lg bg-rose-500/10 border border-rose-500/40 p-3 text-xs text-rose-300">{err}</div>}
        {ok && <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/40 p-3 text-xs text-emerald-300">{ok}</div>}

        <div className="grid lg:grid-cols-2 gap-6">
          {/* Feature Flags */}
          <div className="rounded-2xl border border-slate-800 bg-[#0b0f18] p-5 space-y-4">
            <h2 className="font-semibold flex items-center gap-2">
              <ToggleRight className="w-5 h-5 text-sky-400" />
              Feature Flags
            </h2>
            <div className="space-y-3">
              {flags.map((f) => (
                <div key={f.id} className="flex items-center justify-between bg-white/5 p-3 rounded-xl text-xs">
                  <div>
                    <div className="font-bold text-white">{f.key}</div>
                    <div className="text-slate-400">{f.description}</div>
                  </div>
                  <button
                    onClick={() => toggleFlag(f.key, !f.enabled)}
                    className={`px-3 py-1.5 rounded-lg font-bold ${
                      f.enabled ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-700 text-slate-300'
                    }`}
                  >
                    {f.enabled ? 'ENABLED' : 'DISABLED'}
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Maintenance Mode */}
          <div className="rounded-2xl border border-slate-800 bg-[#0b0f18] p-5 space-y-4">
            <h2 className="font-semibold flex items-center gap-2">
              <Power className="w-5 h-5 text-rose-400" />
              Maintenance Mode (Blocks Player Mutations)
            </h2>
            <textarea
              rows={2}
              value={maintMsg}
              onChange={(e) => setMaintMsg(e.target.value)}
              className="w-full rounded-lg bg-black/50 border border-slate-700 px-3 py-2 text-sm"
            />
            <div className="flex gap-3">
              <button
                onClick={() => saveMaintenance(true)}
                className={`px-4 py-2 rounded-lg text-xs font-bold ${
                  maintEnabled ? 'bg-rose-500 text-white' : 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                }`}
              >
                Enable Maintenance Mode
              </button>
              <button
                onClick={() => saveMaintenance(false)}
                className={`px-4 py-2 rounded-lg text-xs font-bold ${
                  !maintEnabled ? 'bg-emerald-500 text-slate-950' : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                }`}
              >
                Disable (Go Live)
              </button>
            </div>
          </div>
        </div>

        {/* Announcements */}
        <div className="rounded-2xl border border-slate-800 bg-[#0b0f18] p-5 space-y-4">
          <h2 className="font-semibold flex items-center gap-2">
            <Megaphone className="w-5 h-5 text-amber-400" />
            Global Announcements
          </h2>
          <form onSubmit={postAnnouncement} className="grid sm:grid-cols-12 gap-3 text-sm">
            <input
              required
              placeholder="Title"
              value={annTitle}
              onChange={(e) => setAnnTitle(e.target.value)}
              className="sm:col-span-3 rounded-lg bg-black/50 border border-slate-700 px-3 py-2"
            />
            <input
              required
              placeholder="Broadcast message..."
              value={annBody}
              onChange={(e) => setAnnBody(e.target.value)}
              className="sm:col-span-5 rounded-lg bg-black/50 border border-slate-700 px-3 py-2"
            />
            <select
              value={annSeverity}
              onChange={(e) => setAnnSeverity(e.target.value as 'INFO' | 'WARNING' | 'CRITICAL')}
              className="sm:col-span-2 rounded-lg bg-black/50 border border-slate-700 px-3 py-2"
            >
              <option value="INFO">INFO</option>
              <option value="WARNING">WARNING</option>
              <option value="CRITICAL">CRITICAL</option>
            </select>
            <button type="submit" className="sm:col-span-2 rounded-lg bg-amber-400 text-slate-950 font-bold py-2">
              Publish
            </button>
          </form>

          <div className="space-y-2 text-xs">
            {announcements.map((a) => (
              <div key={a.id} className="flex justify-between items-center bg-white/5 px-3 py-2 rounded-lg">
                <div>
                  <span className="font-bold text-amber-300 mr-2">[{a.severity}] {a.title}</span>
                  <span className="text-slate-300">{a.body}</span>
                </div>
                <span className={a.active ? 'text-emerald-400' : 'text-slate-500'}>
                  {a.active ? 'Active' : 'Archived'}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </AdminShell>
  );
}
