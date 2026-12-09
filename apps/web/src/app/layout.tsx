import type { Metadata } from 'next';
import { Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-jakarta',
});

export const metadata: Metadata = {
  title: 'CivSim Federation — Persistent Multiplayer Strategy & Digital Economy',
  description:
    'Found corporations, build cities, trade on a live order-book stock exchange, and shape a persistent global civilization.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`dark ${jakarta.variable}`}>
      <body className="min-h-screen bg-[#0d0b09] text-[#f5efe8] font-sans antialiased selection:bg-[#ea6d2f]/30 selection:text-white">
        {children}
      </body>
    </html>
  );
}
