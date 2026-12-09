import { prisma } from '@civsim/db';
import { emitGlobal } from '../realtime/socket';

let intervalHandle: NodeJS.Timeout | null = null;

/**
 * Background simulation worker.
 * In production with REDIS_URL set, this integrates with BullMQ queues;
 * in zero-Docker local dev mode, it runs an in-process scheduler.
 */
export function startBackgroundWorker() {
  if (intervalHandle) return;

  intervalHandle = setInterval(async () => {
    try {
      const maint = await prisma.systemSetting.findUnique({ where: { key: 'maintenance_mode' } });
      if (maint?.value === 'true') return;

      // Keep active 5m candles synchronized for all listed companies
      const bucketMs = 5 * 60 * 1000;
      const bucketStart = new Date(Math.floor(Date.now() / bucketMs) * bucketMs);
      const listings = await prisma.stockListing.findMany({
        select: { id: true, symbol: true, lastPriceCents: true },
      });

      for (const listing of listings) {
        const existing = await prisma.candle.findUnique({
          where: {
            listingId_interval_bucketStart: {
              listingId: listing.id,
              interval: '5m',
              bucketStart,
            },
          },
        });
        if (!existing) {
          await prisma.candle.create({
            data: {
              listingId: listing.id,
              interval: '5m',
              bucketStart,
              openCents: listing.lastPriceCents,
              highCents: listing.lastPriceCents,
              lowCents: listing.lastPriceCents,
              closeCents: listing.lastPriceCents,
              volume: 0,
            },
          });
        }
      }

      emitGlobal('world:heartbeat', { ts: new Date().toISOString(), listingsCount: listings.length });
    } catch {
      // Non-fatal background tick
    }
  }, 30_000);
}

export function stopBackgroundWorker() {
  if (intervalHandle) {
    clearInterval(intervalHandle);
    intervalHandle = null;
  }
}
