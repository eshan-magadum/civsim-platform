'use client';

import { AvatarConfig, DEFAULT_AVATAR_CONFIG } from '@civsim/shared';

const BACKDROPS: Record<AvatarConfig['backdrop'], string> = {
  'obsidian-grid': 'from-[#1a1512] via-[#120e0c] to-[#0b0908]',
  'gold-citadel': 'from-[#3a2414] via-[#1a120d] to-[#0c0907]',
  'emerald-market': 'from-[#0d2a22] via-[#101815] to-[#0a0c0b]',
  'orbital-ring': 'from-[#132238] via-[#101521] to-[#0a0c12]',
};

const LIGHTING_GLOW: Record<AvatarConfig['lighting'], { glow: string; border: string }> = {
  'studio-gold': { glow: 'rgba(234, 109, 47, 0.42)', border: 'rgba(234, 109, 47, 0.55)' },
  'neon-cyan': { glow: 'rgba(56, 189, 248, 0.42)', border: 'rgba(56, 189, 248, 0.55)' },
  'crimson-alert': { glow: 'rgba(244, 63, 94, 0.42)', border: 'rgba(244, 63, 94, 0.55)' },
  'emerald-pulse': { glow: 'rgba(52, 211, 153, 0.42)', border: 'rgba(52, 211, 153, 0.55)' },
};

const TONE_FILTER: Record<AvatarConfig['skinTone'], string> = {
  porcelain: 'brightness(1.06) contrast(1.02)',
  amber: 'saturate(1.06) sepia(0.08)',
  bronze: 'saturate(1.14) contrast(1.05) brightness(0.95)',
  obsidian: 'contrast(1.1) brightness(0.9)',
  'emerald-synth': 'hue-rotate(25deg) saturate(1.15)',
};

export function AvatarCanvas({
  config = DEFAULT_AVATAR_CONFIG,
  size = 'lg',
  xpProgressPct,
  level,
}: {
  config?: AvatarConfig;
  size?: 'sm' | 'md' | 'lg';
  xpProgressPct?: number;
  level?: number;
}) {
  const backdrop = BACKDROPS[config.backdrop] ?? BACKDROPS['obsidian-grid'];
  const light = LIGHTING_GLOW[config.lighting] ?? LIGHTING_GLOW['studio-gold'];
  const toneFilter = TONE_FILTER[config.skinTone] ?? '';
  const portraitSrc =
    config.outfit === 'exo-jacket' || config.outfit === 'quant-hoodie'
      ? '/images/avatar-commander.jpg'
      : '/images/avatar-executive.jpg';

  if (size === 'sm') {
    return (
      <div
        className={`relative w-full h-full rounded-full overflow-hidden bg-gradient-to-br ${backdrop} border`}
        style={{ borderColor: light.border }}
      >
        <img
          src={portraitSrc}
          alt="Citizen Avatar"
          className="w-full h-full object-cover"
          style={{ filter: toneFilter }}
        />
      </div>
    );
  }

  const dims = size === 'md' ? 'w-24 h-24' : 'w-64 h-64';
  const showRing = size === 'lg' && xpProgressPct !== undefined;
  const radius = 122;
  const circ = 2 * Math.PI * radius;
  const dashOffset = circ - ((xpProgressPct ?? 0) / 100) * circ;

  return (
    <div className="relative flex items-center justify-center">
      {showRing && (
        <svg className="w-[272px] h-[272px] -rotate-90 absolute pointer-events-none" viewBox="0 0 264 264">
          <circle
            cx="132"
            cy="132"
            r={radius}
            fill="none"
            stroke="rgba(255,255,255,0.08)"
            strokeWidth="5"
          />
          <circle
            cx="132"
            cy="132"
            r={radius}
            fill="none"
            stroke="url(#xpRingGrad)"
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray={circ}
            strokeDashoffset={dashOffset}
          />
          <defs>
            <linearGradient id="xpRingGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#ea6d2f" />
              <stop offset="100%" stopColor="#34d399" />
            </linearGradient>
          </defs>
        </svg>
      )}

      <div className={`avatar-stage ${dims}`}>
        <div
          className={`avatar-card-3d relative w-full h-full rounded-full overflow-hidden bg-gradient-to-br ${backdrop} border-2`}
          style={{
            borderColor: light.border,
            boxShadow: `0 24px 60px -10px ${light.glow}, inset 0 1px 0 rgba(255,255,255,0.2)`,
          }}
        >
          <img
            src={portraitSrc}
            alt="3D Citizen Avatar"
            className="w-full h-full object-cover select-none"
            style={{ filter: toneFilter }}
            draggable={false}
          />
          {/* Dynamic Rim Lighting Overlay */}
          <div
            className="pointer-events-none absolute inset-0 mix-blend-screen opacity-70"
            style={{
              background: `radial-gradient(circle at 78% 22%, ${light.glow}, transparent 60%)`,
            }}
          />
        </div>
      </div>

      {level !== undefined && size === 'lg' && (
        <div className="absolute -bottom-3 px-3.5 py-1 rounded-full bg-[#171310] border border-[#ea6d2f]/60 text-xs font-extrabold text-[#f5efe8] shadow-xl tabular-nums">
          Level {level}
        </div>
      )}
    </div>
  );
}
