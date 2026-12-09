import { z } from 'zod';
import { ROLES } from './rbac';

export const registerSchema = z.object({
  email: z.string().trim().email().max(120),
  username: z
    .string()
    .trim()
    .min(3)
    .max(24)
    .regex(/^[a-zA-Z0-9_]+$/, 'Username may only contain letters, numbers, and underscores'),
  password: z.string().min(8).max(128),
});

export const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

export const verifyEmailSchema = z.object({
  token: z.string().min(10),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email(),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(10),
  newPassword: z.string().min(8).max(128),
});

export const avatarConfigSchema = z.object({
  skinTone: z.enum(['porcelain', 'amber', 'bronze', 'obsidian', 'emerald-synth']),
  hairStyle: z.enum(['architect', 'commander', 'cyber-bob', 'crest', 'bald']),
  hairColor: z.enum(['obsidian', 'platinum', 'crimson', 'gold', 'cobalt']),
  outfit: z.enum(['executive-suit', 'exo-jacket', 'senator-robe', 'quant-hoodie']),
  accessory: z.enum(['none', 'visor', 'monocle', 'neural-crown', 'earpiece']),
  backdrop: z.enum(['obsidian-grid', 'gold-citadel', 'emerald-market', 'orbital-ring']),
  lighting: z.enum(['studio-gold', 'neon-cyan', 'crimson-alert', 'emerald-pulse']),
});

export type AvatarConfig = z.infer<typeof avatarConfigSchema>;

export const DEFAULT_AVATAR_CONFIG: AvatarConfig = {
  skinTone: 'amber',
  hairStyle: 'architect',
  hairColor: 'obsidian',
  outfit: 'executive-suit',
  accessory: 'visor',
  backdrop: 'obsidian-grid',
  lighting: 'studio-gold',
};

export const updateProfileSchema = z.object({
  displayName: z.string().trim().min(2).max(40).optional(),
  bio: z.string().trim().max(280).optional(),
  avatarConfig: avatarConfigSchema.optional(),
});

export const investCitySchema = z.object({
  amountCents: z.number().int().min(1000).max(100_000_000),
});

export const createCompanySchema = z.object({
  name: z.string().trim().min(2).max(50),
  symbol: z
    .string()
    .trim()
    .toUpperCase()
    .min(2)
    .max(6)
    .regex(/^[A-Z]+$/, 'Ticker symbol must be 2-6 uppercase letters'),
  sector: z.enum(['TECH', 'ENERGY', 'FINANCE', 'AEROSPACE', 'MANUFACTURING', 'LOGISTICS']),
  cityId: z.string().min(1),
  description: z.string().trim().min(5).max(300),
  ipoPublic: z.boolean().default(true),
  initialPriceCents: z.number().int().min(100).max(1_000_000).default(2500),
  totalShares: z.number().int().min(1000).max(10_000_000).default(10000),
});

export const updateCompanySchema = z.object({
  description: z.string().trim().min(5).max(300).optional(),
  dividendPayoutCents: z.number().int().min(100).max(100_000_000).optional(),
});

export const placeOrderSchema = z.object({
  symbol: z.string().trim().toUpperCase().min(2).max(6),
  side: z.enum(['BUY', 'SELL']),
  type: z.enum(['LIMIT', 'MARKET']),
  quantity: z.number().int().min(1).max(100_000),
  priceCents: z.number().int().min(1).max(10_000_000).optional(),
});

export const sendMessageSchema = z.object({
  content: z.string().trim().min(1).max(1000),
});

export const friendRequestSchema = z.object({
  username: z.string().trim().min(3).max(24),
});

export const respondFriendSchema = z.object({
  action: z.enum(['ACCEPT', 'DECLINE']),
});

export const adminUpdateUserSchema = z.object({
  role: z.enum(ROLES).optional(),
  isSuspended: z.boolean().optional(),
  suspendReason: z.string().trim().max(240).optional(),
});

export const adminFraudActionSchema = z.object({
  status: z.enum(['REVIEWED', 'DISMISSED', 'ESCALATED']),
  notes: z.string().trim().max(300).optional(),
});

export const adminFeatureFlagSchema = z.object({
  enabled: z.boolean(),
  description: z.string().trim().max(240).optional(),
});

export const adminMaintenanceSchema = z.object({
  enabled: z.boolean(),
  message: z.string().trim().max(240).optional(),
});

export const adminAnnouncementSchema = z.object({
  title: z.string().trim().min(3).max(100),
  body: z.string().trim().min(5).max(1000),
  severity: z.enum(['INFO', 'WARNING', 'CRITICAL']).default('INFO'),
});
