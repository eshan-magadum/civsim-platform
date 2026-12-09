import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'CivSim Command — High-Security Admin Portal',
  description: 'RBAC governance, audit logs, transaction monitoring, and platform operations.',
};

export default function AdminRootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#07090e] text-slate-100 antialiased">{children}</body>
    </html>
  );
}
