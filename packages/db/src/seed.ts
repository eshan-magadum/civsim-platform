import crypto from 'crypto';
import { DEFAULT_AVATAR_CONFIG } from '@civsim/shared';
import { prisma } from './client';
import { transferInTx } from './ledger';

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export async function seedDatabase() {
  // 1. System Treasury Account
  let treasury = await prisma.ledgerAccount.findFirst({
    where: { ownerType: 'SYSTEM_TREASURY' },
  });
  if (!treasury) {
    treasury = await prisma.ledgerAccount.create({
      data: {
        ownerType: 'SYSTEM_TREASURY',
        label: 'Global Central Reserve',
        balanceCents: 1_000_000_000, // $10,000,000.00
      },
    });
  }

  // 2. System Settings & Feature Flags
  await prisma.systemSetting.upsert({
    where: { key: 'maintenance_mode' },
    update: {},
    create: { key: 'maintenance_mode', value: 'false' },
  });
  await prisma.systemSetting.upsert({
    where: { key: 'maintenance_message' },
    update: {},
    create: {
      key: 'maintenance_message',
      value: 'CivSim is undergoing scheduled economic calibration. Back shortly.',
    },
  });

  const flags = [
    { key: 'exchange_trading', enabled: true, description: 'Enable live Stock Exchange order matching' },
    { key: 'company_incorporation', enabled: true, description: 'Allow players to incorporate new companies' },
    { key: 'city_investments', enabled: true, description: 'Allow direct municipal infrastructure investments' },
    { key: 'public_registration', enabled: true, description: 'Allow new citizen registrations' },
  ];
  for (const f of flags) {
    await prisma.featureFlag.upsert({
      where: { key: f.key },
      update: {},
      create: f,
    });
  }

  // 3. Seed Users across RBAC roles
  const defaultPasswordHash = hashPassword('CivSim!2026');
  const seedUsers = [
    { email: 'superadmin@civsim.io', username: 'architect_prime', role: 'SUPERADMIN', displayName: 'Architect Prime', balanceCents: 5_000_000, xp: 4800 },
    { email: 'moderator@civsim.io', username: 'sentinel_mod', role: 'MODERATOR', displayName: 'Sentinel Mod', balanceCents: 2_500_000, xp: 2100 },
    { email: 'finance@civsim.io', username: 'vault_director', role: 'FINANCE', displayName: 'Vault Director', balanceCents: 3_000_000, xp: 2900 },
    { email: 'analyst@civsim.io', username: 'macro_oracle', role: 'ANALYST', displayName: 'Macro Oracle', balanceCents: 1_500_000, xp: 1600 },
    { email: 'support@civsim.io', username: 'citizen_desk', role: 'SUPPORT', displayName: 'Citizen Desk', balanceCents: 1_200_000, xp: 1200 },
    { email: 'alice@civsim.io', username: 'alice_vance', role: 'USER', displayName: 'Alice Vance', balanceCents: 10_000_000, xp: 3400 },
    { email: 'bob@civsim.io', username: 'bob_mercer', role: 'USER', displayName: 'Bob Mercer', balanceCents: 10_000_000, xp: 2650 },
  ];

  const createdUsers: Record<string, string> = {};
  for (const u of seedUsers) {
    let user = await prisma.user.findUnique({ where: { email: u.email } });
    if (!user) {
      user = await prisma.user.create({
        data: {
          email: u.email,
          username: u.username,
          passwordHash: defaultPasswordHash,
          role: u.role,
          emailVerified: true,
          profile: {
            create: {
              displayName: u.displayName,
              bio: `Citizen of the CivSim global federation (${u.role}).`,
              xp: u.xp,
              level: Math.floor(u.xp / 500) + 1,
              avatarConfig: JSON.stringify(DEFAULT_AVATAR_CONFIG),
            },
          },
          ledgerAccounts: {
            create: {
              ownerType: 'USER_WALLET',
              label: `${u.username} Wallet`,
              balanceCents: 0,
            },
          },
        },
      });
      const wallet = await prisma.ledgerAccount.findFirstOrThrow({
        where: { userId: user.id, ownerType: 'USER_WALLET' },
      });
      await prisma.$transaction(async (tx) => {
        await transferInTx(tx, {
          fromAccountId: treasury!.id,
          toAccountId: wallet.id,
          amountCents: u.balanceCents,
          description: 'Initial Federation Citizen Grant',
          referenceType: 'STARTER_GRANT',
          referenceId: user!.id,
          allowNegativeSource: true,
        });
      });
    }
    createdUsers[u.username] = user.id;
  }

  // 4. World Regions & Cities
  const regionsData = [
    {
      code: 'AURELIA',
      name: 'Aurelia Meridian',
      biome: 'Coastal Metropolis',
      description: 'Global financial hub and high-speed maritime trade corridor.',
      mapColor: '#d4af37',
      svgPath: 'M 70 80 L 240 60 L 280 175 L 150 220 L 65 160 Z',
      cities: [
        { name: 'New Veridia', population: 4250000, gdpCents: 84_000_000, taxRateBps: 850, infrastructureLvl: 4, controllingFaction: 'Meridian League', mapX: 150, mapY: 130 },
        { name: 'Port Solaris', population: 2180000, gdpCents: 49_000_000, taxRateBps: 700, infrastructureLvl: 3, controllingFaction: 'Free Trade Compact', mapX: 225, mapY: 155 },
      ],
    },
    {
      code: 'VALKYR',
      name: 'Valkyr Highlands',
      biome: 'Alpine Industrial',
      description: 'Rare-earth mining, orbital launch pads, and automated foundries.',
      mapColor: '#38bdf8',
      svgPath: 'M 255 55 L 470 45 L 510 165 L 300 185 Z',
      cities: [
        { name: 'Ironhold', population: 1940000, gdpCents: 52_000_000, taxRateBps: 900, infrastructureLvl: 4, controllingFaction: 'Northern Forge', mapX: 350, mapY: 105 },
        { name: 'Skyreach', population: 1120000, gdpCents: 38_000_000, taxRateBps: 650, infrastructureLvl: 3, controllingFaction: 'Aero Coalition', mapX: 445, mapY: 120 },
      ],
    },
    {
      code: 'HELIOS',
      name: 'Helios Basin',
      biome: 'Arid Solar Grid',
      description: 'Continental solar arrays, semiconductor fabs, and desert logistics.',
      mapColor: '#f59e0b',
      svgPath: 'M 155 230 L 315 195 L 365 320 L 180 350 Z',
      cities: [
        { name: 'Solara Prime', population: 3100000, gdpCents: 63_000_000, taxRateBps: 750, infrastructureLvl: 4, controllingFaction: 'Helios Syndicate', mapX: 245, mapY: 265 },
        { name: 'Kestrel Oasis', population: 980000, gdpCents: 24_000_000, taxRateBps: 600, infrastructureLvl: 2, controllingFaction: 'Independent Syndicate', mapX: 315, mapY: 295 },
      ],
    },
    {
      code: 'EMERALD',
      name: 'Emerald Canopy',
      biome: 'River Delta & Biotech',
      description: 'Bio-engineering campuses, clean water reserves, and agricultural exports.',
      mapColor: '#10b981',
      svgPath: 'M 330 190 L 535 175 L 580 310 L 380 330 Z',
      cities: [
        { name: 'Verdant Bay', population: 2740000, gdpCents: 58_000_000, taxRateBps: 800, infrastructureLvl: 3, controllingFaction: 'BioSphere Union', mapX: 430, mapY: 245 },
        { name: 'Cascadia', population: 1560000, gdpCents: 33_000_000, taxRateBps: 725, infrastructureLvl: 3, controllingFaction: 'BioSphere Union', mapX: 520, mapY: 265 },
      ],
    },
    {
      code: 'OBSIDIAN',
      name: 'Obsidian Archipelago',
      biome: 'Deepwater Freeports',
      description: 'Low-tax offshore clearinghouses, subsea cables, and naval shipyards.',
      mapColor: '#a855f7',
      svgPath: 'M 555 70 L 740 85 L 750 230 L 575 210 Z',
      cities: [
        { name: 'Apex Haven', population: 1850000, gdpCents: 71_000_000, taxRateBps: 450, infrastructureLvl: 5, controllingFaction: 'Apex Clearing', mapX: 650, mapY: 135 },
        { name: 'Port Nyx', population: 890000, gdpCents: 29_000_000, taxRateBps: 500, infrastructureLvl: 3, controllingFaction: 'Freeport Guild', mapX: 695, mapY: 190 },
      ],
    },
    {
      code: 'ZEPHYR',
      name: 'Zephyr Steppes',
      biome: 'Temperate Heartland',
      description: 'Transcontinental rail nexus, heavy robotics, and sovereign reserves.',
      mapColor: '#f43f5e',
      svgPath: 'M 540 245 L 735 250 L 710 385 L 495 370 Z',
      cities: [
        { name: 'Aegis Citadel', population: 2410000, gdpCents: 51_000_000, taxRateBps: 875, infrastructureLvl: 4, controllingFaction: 'Zephyr Directorate', mapX: 625, mapY: 310 },
        { name: 'Vanguardia', population: 1350000, gdpCents: 31_000_000, taxRateBps: 775, infrastructureLvl: 3, controllingFaction: 'Zephyr Directorate', mapX: 550, mapY: 340 },
      ],
    },
  ];

  const cityMap: Record<string, string> = {};
  for (const r of regionsData) {
    const region = await prisma.worldRegion.upsert({
      where: { code: r.code },
      update: {},
      create: {
        code: r.code,
        name: r.name,
        biome: r.biome,
        description: r.description,
        mapColor: r.mapColor,
        svgPath: r.svgPath,
      },
    });
    for (const c of r.cities) {
      const city = await prisma.city.upsert({
        where: { name: c.name },
        update: {},
        create: {
          regionId: region.id,
          ...c,
        },
      });
      cityMap[c.name] = city.id;
    }
  }

  // 5. Public Companies, Stock Listings, Candles & Resting Order Book Liquidity
  const aliceId = createdUsers['alice_vance'];
  const bobId = createdUsers['bob_mercer'];
  const companiesData = [
    { name: 'AeroDyn Orbital', symbol: 'AERO', sector: 'AEROSPACE', city: 'Skyreach', ownerId: aliceId, priceCents: 14250, description: 'Heavy orbital cargo launchers and satellite constellations.' },
    { name: 'Nova Semiconductor', symbol: 'NOVA', sector: 'TECH', city: 'Solara Prime', ownerId: bobId, priceCents: 21800, description: 'Next-generation photonic compute fabrics and AI accelerators.' },
    { name: 'OmniGrid Energy', symbol: 'OMNI', sector: 'ENERGY', city: 'New Veridia', ownerId: aliceId, priceCents: 8450, description: 'Continental HVDC transmission grids and utility storage.' },
    { name: 'Vortex Clearing', symbol: 'VRTX', sector: 'FINANCE', city: 'Apex Haven', ownerId: bobId, priceCents: 11200, description: 'Institutional clearinghouses and sovereign bond liquidity.' },
    { name: 'Solaris Renewables', symbol: 'SOLR', sector: 'ENERGY', city: 'Port Solaris', ownerId: aliceId, priceCents: 6320, description: 'Offshore wind turbines and concentrated solar arrays.' },
    { name: 'Ironclad Robotics', symbol: 'IRON', sector: 'MANUFACTURING', city: 'Ironhold', ownerId: bobId, priceCents: 9740, description: 'Autonomous foundry robotics and heavy industrial chassis.' },
  ];

  const now = Date.now();
  const bucketMs = 5 * 60 * 1000;
  const currentBucket = Math.floor(now / bucketMs) * bucketMs;

  for (const comp of companiesData) {
    const existing = await prisma.company.findUnique({ where: { symbol: comp.symbol } });
    if (existing) continue;

    const companyTreasury = await prisma.ledgerAccount.create({
      data: {
        ownerType: 'COMPANY_TREASURY',
        label: `${comp.symbol} Treasury`,
        balanceCents: 5_000_000,
      },
    });

    const company = await prisma.company.create({
      data: {
        ownerId: comp.ownerId,
        cityId: cityMap[comp.city],
        name: comp.name,
        symbol: comp.symbol,
        sector: comp.sector,
        description: comp.description,
        treasuryAccountId: companyTreasury.id,
        isPublic: true,
      },
    });

    const listing = await prisma.stockListing.create({
      data: {
        companyId: company.id,
        symbol: comp.symbol,
        totalShares: 100_000,
        lastPriceCents: comp.priceCents,
        prevCloseCents: Math.round(comp.priceCents * 0.98),
        dayHighCents: Math.round(comp.priceCents * 1.03),
        dayLowCents: Math.round(comp.priceCents * 0.96),
        volume24h: 1450,
      },
    });

    // Give both Alice and Bob initial share holdings so they can trade immediately
    await prisma.holding.createMany({
      data: [
        { userId: aliceId, listingId: listing.id, quantity: 2000, lockedQty: 300, avgCostCents: comp.priceCents },
        { userId: bobId, listingId: listing.id, quantity: 2000, lockedQty: 300, avgCostCents: comp.priceCents },
      ],
    });

    // 24 historical 5m candles
    let price = Math.round(comp.priceCents * 0.95);
    const candles = [];
    for (let i = 23; i >= 0; i--) {
      const ts = new Date(currentBucket - i * bucketMs);
      const drift = Math.round(comp.priceCents * (((i % 5) - 2) * 0.008));
      const open = price;
      const close = i === 0 ? comp.priceCents : Math.max(500, open + drift);
      const high = Math.max(open, close) + Math.round(comp.priceCents * 0.012);
      const low = Math.max(400, Math.min(open, close) - Math.round(comp.priceCents * 0.011));
      candles.push({
        listingId: listing.id,
        interval: '5m',
        bucketStart: ts,
        openCents: open,
        highCents: high,
        lowCents: low,
        closeCents: close,
        volume: 80 + (i * 17) % 140,
      });
      price = close;
    }
    await prisma.candle.createMany({ data: candles });

    // Seed resting bids & asks in the order book
    const buyerWallet = await prisma.ledgerAccount.findFirstOrThrow({
      where: { userId: bobId, ownerType: 'USER_WALLET' },
    });
    let buyerEscrow = await prisma.ledgerAccount.findFirst({
      where: { userId: bobId, ownerType: 'USER_ESCROW' },
    });
    if (!buyerEscrow) {
      buyerEscrow = await prisma.ledgerAccount.create({
        data: { userId: bobId, ownerType: 'USER_ESCROW', label: 'bob_mercer Escrow', balanceCents: 0 },
      });
    }
    const askPrices = [comp.priceCents + 100, comp.priceCents + 250, comp.priceCents + 450];
    const bidPrices = [comp.priceCents - 100, comp.priceCents - 250, comp.priceCents - 450];

    for (const p of askPrices) {
      await prisma.order.create({
        data: {
          userId: aliceId,
          listingId: listing.id,
          side: 'SELL',
          type: 'LIMIT',
          priceCents: p,
          quantity: 100,
          status: 'OPEN',
        },
      });
    }
    for (const p of bidPrices) {
      const escrow = p * 50;
      const currentBuyerWallet = await prisma.ledgerAccount.findUniqueOrThrow({ where: { id: buyerWallet.id } });
      if (currentBuyerWallet.balanceCents >= escrow) {
        const order = await prisma.order.create({
          data: {
            userId: bobId,
            listingId: listing.id,
            side: 'BUY',
            type: 'LIMIT',
            priceCents: p,
            quantity: 50,
            escrowCents: escrow,
            status: 'OPEN',
          },
        });
        await prisma.$transaction(async (tx) => {
          await transferInTx(tx, {
            fromAccountId: buyerWallet.id,
            toAccountId: buyerEscrow!.id,
            amountCents: escrow,
            description: `Seeded BUY order escrow for ${comp.symbol}`,
            referenceType: 'ORDER_ESCROW',
            referenceId: order.id,
          });
        });
      }
    }
  }

  // 6. Chat Channels & Initial Messages
  const channels = [
    { slug: 'global', name: '#global', description: 'Federation-wide citizen assembly and real-time world chatter.' },
    { slug: 'markets', name: '#markets', description: 'Live stock exchange order flow, IPO alerts, and macro commentary.' },
    { slug: 'politics', name: '#politics', description: 'Diplomatic alliances, municipal tax debates, and regional strategy.' },
  ];
  for (const ch of channels) {
    const channel = await prisma.chatChannel.upsert({
      where: { slug: ch.slug },
      update: {},
      create: ch,
    });
    const msgCount = await prisma.chatMessage.count({ where: { channelId: channel.id } });
    if (msgCount === 0) {
      await prisma.chatMessage.create({
        data: {
          channelId: channel.id,
          userId: createdUsers['architect_prime'],
          content: `Welcome to ${ch.name}! The global CivSim economy is live.`,
        },
      });
    }
  }

  // 7. Achievements
  const achievements = [
    { code: 'CITIZEN_VERIFIED', title: 'Verified Citizen', description: 'Completed identity verification in the CivSim Federation.', xpReward: 150, icon: 'shield' },
    { code: 'FIRST_INVESTMENT', title: 'Civic Patron', description: 'Funded municipal infrastructure in a world city.', xpReward: 250, icon: 'building' },
    { code: 'FOUNDER', title: 'Corporate Founder', description: 'Incorporated an enterprise in the global economy.', xpReward: 400, icon: 'briefcase' },
    { code: 'MARKET_MAKER', title: 'Market Maker', description: 'Placed an order on the CivSim Stock Exchange.', xpReward: 200, icon: 'trending-up' },
    { code: 'AVATAR_ARCHITECT', title: 'Identity Architect', description: 'Customized your 3D-inspired citizen avatar.', xpReward: 100, icon: 'sparkles' },
  ];
  for (const ach of achievements) {
    await prisma.achievement.upsert({
      where: { code: ach.code },
      update: {},
      create: ach,
    });
  }

  // 8. Initial Welcome Announcement
  const annCount = await prisma.announcement.count();
  if (annCount === 0) {
    await prisma.announcement.create({
      data: {
        title: 'CivSim Federation Season 1 Live',
        body: 'All 6 regions, 12 cities, and the live Stock Exchange order book are open. Incorporate companies, invest in cities, and climb the leaderboards.',
        severity: 'INFO',
        active: true,
      },
    });
  }
}

if (require.main === module) {
  seedDatabase()
    .then(() => {
      console.log('CivSim database seeded successfully.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    });
}
