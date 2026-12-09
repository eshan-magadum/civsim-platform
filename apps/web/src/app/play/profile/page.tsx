'use client';

import { useEffect, useState } from 'react';
import { Award, Save, Sparkles, Trophy, Wallet } from 'lucide-react';
import { AvatarConfig, DEFAULT_AVATAR_CONFIG, formatCents } from '@civsim/shared';
import { apiFetch } from '@/lib/api';
import { AvatarCanvas } from '@/components/AvatarCanvas';

interface ProfileData {
  username: string;
  email: string;
  balanceCents: number;
  profile: {
    displayName: string;
    bio: string;
    xp: number;
    level: number;
    avatarConfig: AvatarConfig;
  };
  achievements: Array<{ id: string; code: string; title: string; description: string; xpReward: number }>;
  allAchievements: Array<{ id: string; code: string; title: string; description: string; xpReward: number }>;
}

interface Leaderboards {
  byNetWorth: Array<{
    userId: string;
    username: string;
    displayName: string;
    cashCents: number;
    equityCents: number;
    netWorthCents: number;
    level: number;
    avatarConfig?: AvatarConfig;
  }>;
}

export default function ProfilePage() {
  const [data, setData] = useState<ProfileData | null>(null);
  const [leaders, setLeaders] = useState<Leaderboards | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [avatar, setAvatar] = useState<AvatarConfig>(DEFAULT_AVATAR_CONFIG);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');

  async function loadAll() {
    const [prof, lb] = await Promise.all([
      apiFetch<ProfileData>('/api/profile/me'),
      apiFetch<Leaderboards>('/api/leaderboards'),
    ]);
    setData(prof);
    setLeaders(lb);
    setDisplayName(prof.profile.displayName);
    setBio(prof.profile.bio);
    setAvatar(prof.profile.avatarConfig);
  }

  useEffect(() => {
    loadAll().catch(() => {});
  }, []);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg('');
    try {
      await apiFetch('/api/profile/me', {
        method: 'PATCH',
        body: JSON.stringify({ displayName, bio, avatarConfig: avatar }),
      });
      setMsg('Profile & 3D Avatar saved!');
      window.dispatchEvent(new Event('civsim:refresh-me'));
      await loadAll();
    } catch (err) {
      setMsg((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  if (!data) {
    return (
      <div className="text-[#8c7f75] py-16 text-center text-sm">
        Sign in to view and customize your Citizen Profile & 3D Avatar.
      </div>
    );
  }

  const unlockedCodes = new Set(data.achievements.map((a) => a.code));
  const xpProgressPct = Math.min(100, Math.round(((data.profile.xp % 500) / 500) * 100));
  const myLeaderRow = leaders?.byNetWorth.find((l) => l.username === data.username);
  const cashCents = myLeaderRow?.cashCents ?? data.balanceCents;
  const equityCents = myLeaderRow?.equityCents ?? 0;
  const netWorthCents = cashCents + equityCents;
  const cashPct = netWorthCents > 0 ? Math.round((cashCents / netWorthCents) * 100) : 100;

  return (
    <div className="space-y-6">
      <div>
        <div className="text-xs uppercase tracking-widest text-[#ea6d2f] font-semibold mb-1">
          Identity & Progression
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
          Citizen Profile & 3D Avatar Studio
        </h1>
      </div>

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Left 42%: 3D Avatar Showcase + Swatch Controls */}
        <div className="lg:col-span-5 copper-glow-card rounded-3xl p-6 flex flex-col items-center space-y-6">
          <div className="w-full flex items-center justify-between text-xs">
            <span className="uppercase tracking-widest text-[#fb923c] font-bold flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" /> 3D Portrait Studio
            </span>
            <span className="text-[#b5a99f] tabular-nums">{data.profile.xp.toLocaleString()} XP</span>
          </div>

          <div className="py-3">
            <AvatarCanvas
              config={avatar}
              size="lg"
              xpProgressPct={xpProgressPct}
              level={data.profile.level}
            />
          </div>

          {/* Swatch Selectors */}
          <div className="w-full space-y-3 pt-2 border-t border-white/10 text-xs">
            <div>
              <div className="text-[#b5a99f] mb-1.5 font-semibold">Archetype & Outfit</div>
              <div className="grid grid-cols-2 gap-2">
                {([
                  ['executive-suit', 'Executive Suit'],
                  ['exo-jacket', 'Exo Commander'],
                  ['senator-robe', 'Senator Robe'],
                  ['quant-hoodie', 'Quant Strategist'],
                ] as const).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setAvatar({ ...avatar, outfit: val })}
                    className={`py-2 px-3 rounded-xl border text-left font-semibold transition ${
                      avatar.outfit === val
                        ? 'border-[#ea6d2f] bg-[#ea6d2f]/20 text-white'
                        : 'border-white/10 bg-black/35 text-[#b5a99f] hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="text-[#b5a99f] mb-1.5 font-semibold">Studio Rim Lighting</div>
              <div className="grid grid-cols-4 gap-2">
                {([
                  ['studio-gold', 'Copper', '#ea6d2f'],
                  ['neon-cyan', 'Cyan', '#38bdf8'],
                  ['emerald-pulse', 'Mint', '#34d399'],
                  ['crimson-alert', 'Crimson', '#f43f5e'],
                ] as const).map(([val, label, hex]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setAvatar({ ...avatar, lighting: val })}
                    className={`py-1.5 px-2 rounded-xl border flex items-center justify-center gap-1.5 font-semibold transition ${
                      avatar.lighting === val
                        ? 'border-white/50 bg-white/10 text-white'
                        : 'border-white/10 bg-black/35 text-[#9e9187]'
                    }`}
                  >
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: hex }} />
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[#b5a99f] mb-1 font-semibold">Tone</label>
                <select
                  value={avatar.skinTone}
                  onChange={(e) => setAvatar({ ...avatar, skinTone: e.target.value as AvatarConfig['skinTone'] })}
                  className="w-full rounded-xl bg-black/50 border border-white/10 px-2.5 py-2"
                >
                  <option value="porcelain">Porcelain</option>
                  <option value="amber">Amber</option>
                  <option value="bronze">Bronze</option>
                  <option value="obsidian">Obsidian</option>
                  <option value="emerald-synth">Emerald Synth</option>
                </select>
              </div>
              <div>
                <label className="block text-[#b5a99f] mb-1 font-semibold">Backdrop</label>
                <select
                  value={avatar.backdrop}
                  onChange={(e) => setAvatar({ ...avatar, backdrop: e.target.value as AvatarConfig['backdrop'] })}
                  className="w-full rounded-xl bg-black/50 border border-white/10 px-2.5 py-2"
                >
                  <option value="obsidian-grid">Obsidian Grid</option>
                  <option value="gold-citadel">Gold Citadel</option>
                  <option value="emerald-market">Emerald Market</option>
                  <option value="orbital-ring">Orbital Ring</option>
                </select>
              </div>
            </div>
          </div>
        </div>

        {/* Right 58%: Net Worth + Profile Form + Achievements + Leaderboard */}
        <div className="lg:col-span-7 space-y-6">
          {/* Identity & Net Worth Split Card */}
          <form onSubmit={saveProfile} className="fintech-card rounded-3xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.07] pb-4">
              <div>
                <div className="text-xs text-[#9e9187] flex items-center gap-1.5">
                  <Wallet className="w-3.5 h-3.5 text-[#ea6d2f]" />
                  Total Citizen Net Worth
                </div>
                <div className="flex items-center gap-3 mt-1">
                  <span className="text-3xl font-extrabold tabular-nums">
                    {formatCents(netWorthCents)}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 text-xs font-bold">
                    Lv.{data.profile.level}
                  </span>
                </div>
              </div>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2.5 rounded-full bg-[#ea6d2f] text-white font-bold text-xs flex items-center gap-1.5 hover:bg-[#f47b38] shadow-lg shadow-[#ea6d2f]/25 transition"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>

            {/* Cash vs Equity Split Bar */}
            <div className="space-y-1.5 text-xs tabular-nums">
              <div className="flex justify-between text-[#b5a99f]">
                <span>Liquid Cash: <strong className="text-white">{formatCents(cashCents)}</strong> ({cashPct}%)</span>
                <span>Stock Equity: <strong className="text-emerald-400">{formatCents(equityCents)}</strong> ({100 - cashPct}%)</span>
              </div>
              <div className="h-2.5 rounded-full bg-emerald-500/30 overflow-hidden flex">
                <div className="h-full bg-[#ea6d2f]" style={{ width: `${cashPct}%` }} />
              </div>
            </div>

            {msg && (
              <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/30 px-3 py-2 text-xs text-emerald-300">
                {msg}
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-3 text-sm">
              <div>
                <label className="block text-xs text-[#b5a99f] mb-1">Display Name</label>
                <input
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full rounded-xl bg-black/50 border border-white/10 px-3.5 py-2"
                />
              </div>
              <div>
                <label className="block text-xs text-[#b5a99f] mb-1">Bio</label>
                <input
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  className="w-full rounded-xl bg-black/50 border border-white/10 px-3.5 py-2"
                />
              </div>
            </div>
          </form>

          {/* Federation Achievements */}
          <div className="fintech-card rounded-3xl p-6 space-y-3.5">
            <h2 className="font-bold text-base flex items-center gap-2">
              <Award className="w-5 h-5 text-[#ea6d2f]" />
              Federation Achievements
            </h2>
            <div className="grid sm:grid-cols-2 gap-2.5">
              {data.allAchievements.map((a) => {
                const unlocked = unlockedCodes.has(a.code);
                return (
                  <div
                    key={a.id}
                    className={`rounded-2xl p-3 border text-xs flex justify-between items-center gap-2 ${
                      unlocked
                        ? 'border-emerald-500/40 bg-emerald-500/10'
                        : 'border-white/[0.06] bg-white/[0.03] opacity-55'
                    }`}
                  >
                    <div>
                      <div className="font-bold text-white">{a.title}</div>
                      <div className="text-[#9e9187] mt-0.5">{a.description}</div>
                    </div>
                    <span className="font-bold text-[#fb923c] shrink-0 tabular-nums">+{a.xpReward}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Global Net Worth Leaderboard */}
          <div className="fintech-card rounded-3xl p-6 space-y-3.5">
            <h2 className="font-bold text-base flex items-center gap-2">
              <Trophy className="w-5 h-5 text-emerald-400" />
              Global Net Worth Leaderboard
            </h2>
            <div className="space-y-2">
              {leaders?.byNetWorth.slice(0, 6).map((c, idx) => (
                <div
                  key={c.userId}
                  className="flex items-center justify-between rounded-2xl bg-white/[0.04] px-3.5 py-2.5 text-xs"
                >
                  <div className="flex items-center gap-3">
                    <span className="font-extrabold text-[#ea6d2f] w-5 tabular-nums">#{idx + 1}</span>
                    <div className="w-7 h-7 rounded-full overflow-hidden shrink-0">
                      <AvatarCanvas config={c.avatarConfig || DEFAULT_AVATAR_CONFIG} size="sm" />
                    </div>
                    <span className="font-bold text-white">{c.displayName}</span>
                    <span className="px-2 py-0.5 rounded-full bg-white/[0.06] text-[#b5a99f]">
                      Lv.{c.level}
                    </span>
                  </div>
                  <span className="font-extrabold text-emerald-400 tabular-nums">
                    {formatCents(c.netWorthCents)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
