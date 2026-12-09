'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bell,
  Building2,
  Globe2,
  LineChart,
  LogOut,
  MessageSquare,
  RefreshCw,
  Search,
  UserCircle2,
  Wallet,
} from 'lucide-react';
import { AvatarConfig, DEFAULT_AVATAR_CONFIG, formatCents } from '@civsim/shared';
import { apiFetch, clearAuthTokens, getAccessToken } from '@/lib/api';
import { getSocket, resetSocket } from '@/lib/socket';
import { AvatarCanvas } from '@/components/AvatarCanvas';

interface MeResponse {
  id: string;
  username: string;
  role: string;
  balanceCents: number;
  escrowCents: number;
  profile: {
    displayName: string;
    level: number;
    xp: number;
    avatarConfig?: AvatarConfig;
  } | null;
}

interface NotificationItem {
  id: string;
  title: string;
  body: string;
  isRead: boolean;
  createdAt: string;
}

export default function PlayLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [me, setMe] = useState<MeResponse | null>(null);
  const [online, setOnline] = useState(0);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [showNotif, setShowNotif] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);

  const loadMe = useCallback(() => {
    if (!getAccessToken()) return;
    apiFetch<MeResponse>('/api/auth/me')
      .then(setMe)
      .catch(() => {});
    apiFetch<NotificationItem[]>('/api/social/notifications')
      .then(setNotifications)
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadMe();
    const handler = () => loadMe();
    window.addEventListener('civsim:refresh-me', handler);

    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.code === 'Space') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    const sock = getSocket();
    sock.on('presence:count', (d: { online: number }) => setOnline(d.online));
    sock.on('notification:new', () => loadMe());

    return () => {
      window.removeEventListener('civsim:refresh-me', handler);
      window.removeEventListener('keydown', onKeyDown);
      sock.off('presence:count');
      sock.off('notification:new');
    };
  }, [loadMe]);

  async function logout() {
    await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    clearAuthTokens();
    resetSocket();
    router.push('/login');
  }

  async function markAllRead() {
    await apiFetch('/api/social/notifications/read-all', { method: 'PATCH' }).catch(() => {});
    loadMe();
  }

  function handleQuickSearch(e: React.FormEvent) {
    e.preventDefault();
    const q = searchQuery.trim().toLowerCase();
    if (!q) return;
    if (q.includes('exch') || q.includes('stock') || q.includes('aero') || q.includes('nova') || q.includes('omni')) {
      router.push('/play/exchange');
    } else if (q.includes('comp') || q.includes('ipo') || q.includes('corp')) {
      router.push('/play/companies');
    } else if (q.includes('chat') || q.includes('dm') || q.includes('friend')) {
      router.push('/play/social');
    } else if (q.includes('prof') || q.includes('avatar') || q.includes('xp')) {
      router.push('/play/profile');
    } else {
      router.push('/play/world');
    }
    setSearchQuery('');
  }

  const navItems = [
    { href: '/play/world', label: 'World Map', icon: Globe2 },
    { href: '/play/exchange', label: 'Exchange', icon: LineChart },
    { href: '/play/companies', label: 'Companies', icon: Building2 },
    { href: '/play/social', label: 'Social', icon: MessageSquare },
    { href: '/play/profile', label: 'Profile', icon: UserCircle2 },
  ];

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <div className="min-h-screen bg-[#0d0b09] text-[#f5efe8] flex flex-col md:flex-row">
      {/* Slim Fintech Icon-Rail Sidebar (Image 3 style) */}
      <aside className="hidden md:flex md:w-[78px] md:flex-col border-r border-white/[0.06] bg-[#110e0c] py-5 px-3 items-center justify-between shrink-0">
        <div className="flex flex-col items-center gap-7 w-full">
          <Link
            href="/"
            title="CivSim Federation Home"
            className="w-11 h-11 rounded-2xl bg-gradient-to-br from-emerald-400 to-emerald-600 flex items-center justify-center font-extrabold text-[#0d0b09] shadow-lg shadow-emerald-500/20 text-lg"
          >
            C
          </Link>

          <nav className="flex flex-col items-center gap-3 w-full">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  title={item.label}
                  className={`group relative w-11 h-11 rounded-2xl flex items-center justify-center transition-all ${
                    active
                      ? 'bg-[#ea6d2f] text-white shadow-lg shadow-[#ea6d2f]/35'
                      : 'text-[#8c7f75] hover:text-[#f5efe8] hover:bg-white/[0.06]'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute left-14 px-2.5 py-1 rounded-lg bg-[#1c1612] border border-white/10 text-xs font-medium text-white whitespace-nowrap z-50 shadow-xl">
                    {item.label}
                  </span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex flex-col items-center gap-3 w-full">
          <div
            title={`Online Citizens: ${online || 1}`}
            className="w-10 h-6 rounded-full bg-white/[0.05] border border-white/[0.08] flex items-center justify-center gap-1 text-[10px] text-emerald-400 font-semibold tabular-nums"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            {online || 1}
          </div>
          {me ? (
            <button
              onClick={logout}
              title="Sign Out"
              className="w-11 h-11 rounded-2xl flex items-center justify-center text-[#8c7f75] hover:text-rose-400 hover:bg-white/[0.06] transition"
            >
              <LogOut className="w-5 h-5" />
            </button>
          ) : (
            <Link
              href="/login"
              title="Sign In"
              className="w-11 h-11 rounded-2xl flex items-center justify-center bg-[#ea6d2f] text-white font-bold text-xs"
            >
              In
            </Link>
          )}
        </div>
      </aside>

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col min-w-0 pb-16 md:pb-0">
        {/* Top Command Bar (Image 3 style) */}
        <header className="h-[72px] px-4 md:px-7 flex items-center justify-between gap-4 border-b border-white/[0.05] bg-[#0d0b09]/90 backdrop-blur sticky top-0 z-30">
          <form
            onSubmit={handleQuickSearch}
            className="flex items-center gap-3 flex-1 max-w-md rounded-full bg-[#171310] border border-white/[0.07] px-4 py-2 focus-within:border-[#ea6d2f]/60 transition"
          >
            <Search className="w-4 h-4 text-[#8c7f75] shrink-0" />
            <input
              ref={searchInputRef}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search cities, tickers, citizens..."
              className="bg-transparent text-sm text-[#f5efe8] placeholder:text-[#786c63] outline-none flex-1 min-w-0"
            />
            <span className="hidden sm:inline-flex items-center px-2.5 py-0.5 rounded-full bg-white/[0.06] text-[11px] font-medium text-[#b5a99f]">
              ⌘ + Space
            </span>
          </form>

          <div className="flex items-center gap-2.5 sm:gap-3">
            {me && (
              <div className="hidden sm:flex items-center gap-2 rounded-full bg-[#171310] border border-white/[0.08] px-3.5 py-1.5 text-xs">
                <Wallet className="w-3.5 h-3.5 text-[#ea6d2f]" />
                <span className="font-bold text-[#f5efe8] tabular-nums">
                  {formatCents(me.balanceCents)}
                </span>
              </div>
            )}

            <button
              onClick={loadMe}
              title="Refresh Telemetry"
              className="w-9 h-9 rounded-full bg-[#171310] border border-white/[0.07] flex items-center justify-center text-[#9e9187] hover:text-white transition"
            >
              <RefreshCw className="w-4 h-4" />
            </button>

            {me && (
              <div className="relative">
                <button
                  onClick={() => setShowNotif(!showNotif)}
                  className="relative w-9 h-9 rounded-full bg-[#171310] border border-white/[0.07] flex items-center justify-center text-[#9e9187] hover:text-white transition"
                  aria-label="Notifications"
                >
                  <Bell className="w-4 h-4" />
                  {unreadCount > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-[#ea6d2f] text-white text-[10px] font-bold flex items-center justify-center">
                      {unreadCount}
                    </span>
                  )}
                </button>
                {showNotif && (
                  <div className="absolute right-0 top-12 w-80 fintech-card rounded-2xl p-3.5 z-50 space-y-2">
                    <div className="flex items-center justify-between text-xs border-b border-white/10 pb-2">
                      <span className="font-semibold">Notifications</span>
                      <button onClick={markAllRead} className="text-[#ea6d2f] hover:underline">
                        Mark all read
                      </button>
                    </div>
                    <div className="max-h-60 overflow-y-auto space-y-2">
                      {notifications.length === 0 ? (
                        <div className="text-xs text-[#8c7f75] py-2">No notifications yet.</div>
                      ) : (
                        notifications.map((n) => (
                          <div
                            key={n.id}
                            className={`p-2.5 rounded-xl text-xs ${
                              n.isRead ? 'bg-white/[0.03] text-[#8c7f75]' : 'bg-[#ea6d2f]/15 text-[#f5efe8]'
                            }`}
                          >
                            <div className="font-semibold">{n.title}</div>
                            <div className="mt-0.5 opacity-90">{n.body}</div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {me ? (
              <Link
                href="/play/profile"
                className="flex items-center gap-2.5 pl-1.5 pr-3 py-1 rounded-full bg-[#171310] border border-white/[0.07] hover:border-[#ea6d2f]/40 transition"
              >
                <div className="w-8 h-8 rounded-full overflow-hidden shrink-0">
                  <AvatarCanvas
                    config={me.profile?.avatarConfig || DEFAULT_AVATAR_CONFIG}
                    size="sm"
                  />
                </div>
                <div className="hidden sm:block text-left leading-tight">
                  <div className="text-xs font-semibold text-[#f5efe8] truncate max-w-[110px]">
                    {me.profile?.displayName || me.username}
                  </div>
                  <div className="text-[11px] text-[#8c7f75]">@{me.username}</div>
                </div>
              </Link>
            ) : (
              <Link
                href="/login"
                className="px-4 py-2 rounded-full bg-[#ea6d2f] text-white text-xs font-semibold hover:bg-[#f47b38] transition"
              >
                Sign In
              </Link>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 md:p-7 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>

      {/* Mobile Bottom Nav */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 bg-[#110e0c] border-t border-white/10 flex justify-around py-2 z-40">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex flex-col items-center gap-0.5 text-[10px] ${
                active ? 'text-[#ea6d2f] font-semibold' : 'text-[#8c7f75]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.label.split(' ')[0]}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
