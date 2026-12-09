'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  Activity,
  FileText,
  Landmark,
  LogOut,
  Settings2,
  ShieldAlert,
  Users,
} from 'lucide-react';
import {
  AdminUserSession,
  clearAdminSession,
  getAdminToken,
  getAdminUser,
} from '@/lib/api';

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<AdminUserSession | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const tok = getAdminToken();
    const u = getAdminUser();
    if (!tok || !u || u.role === 'USER') {
      router.replace('/login');
      return;
    }
    setUser(u);
    setReady(true);
  }, [router]);

  function logout() {
    clearAdminSession();
    router.push('/login');
  }

  if (!ready || !user) {
    return (
      <div className="min-h-screen bg-[#07090e] flex items-center justify-center text-sm text-slate-400">
        Verifying administrator clearance...
      </div>
    );
  }

  const nav = [
    { href: '/', label: 'Overview & Health', icon: Activity },
    { href: '/users', label: 'Users & Roles', icon: Users },
    { href: '/finance', label: 'Finance & Fraud', icon: Landmark },
    { href: '/audit', label: 'Audit Logs', icon: FileText },
    { href: '/operations', label: 'Flags & Maintenance', icon: Settings2 },
  ];

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-[#07090e] text-slate-100">
      <aside className="md:w-64 border-b md:border-b-0 md:border-r border-slate-800 bg-[#0b0f18] p-4 flex flex-col justify-between">
        <div className="space-y-6">
          <div className="flex items-center gap-2.5 px-2">
            <ShieldAlert className="w-6 h-6 text-rose-400" />
            <div>
              <div className="font-bold text-sm tracking-wider">CIVSIM ADMIN</div>
              <div className="text-[10px] uppercase tracking-widest text-rose-400">
                Clearance: {user.role}
              </div>
            </div>
          </div>

          <nav className="flex md:flex-col gap-1 overflow-x-auto">
            {nav.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`shrink-0 flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition ${
                    active
                      ? 'bg-sky-500/15 text-sky-300 border border-sky-500/30 font-medium'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="hidden md:block space-y-3 border-t border-slate-800 pt-4">
          <div className="text-xs px-2">
            <div className="font-semibold text-white truncate">{user.email}</div>
            <div className="text-slate-400 mt-0.5">{user.permissions.length} permissions active</div>
          </div>
          <button
            onClick={logout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-slate-700 text-xs text-slate-300 hover:bg-slate-800"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      <main className="flex-1 p-5 md:p-8 max-w-7xl w-full mx-auto">{children}</main>
    </div>
  );
}
