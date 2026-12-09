import { FastifyInstance } from 'fastify';
import { placeOrderSchema } from '@civsim/shared';
import {
  getOrCreateAccountInTx,
  prisma,
  runSerializedTx,
  transferInTx,
} from '@civsim/db';
import { authenticate } from '../../utils/auth';
import { AppError, awardXpInTx } from '../../utils/errors';
import { emitToMarket } from '../../realtime/socket';

export async function exchangeRoutes(app: FastifyInstance) {
  app.get('/api/exchange/listings', async () => {
    return prisma.stockListing.findMany({
      include: {
        company: {
          select: { id: true, name: true, sector: true, city: { select: { name: true } } },
        },
      },
      orderBy: { symbol: 'asc' },
    });
  });

  app.get('/api/exchange/listings/:symbol/orderbook', async (req, reply) => {
    const { symbol } = req.params as { symbol: string };
    const listing = await prisma.stockListing.findUnique({
      where: { symbol: symbol.toUpperCase() },
      include: { company: true },
    });
    if (!listing) return reply.status(404).send({ error: 'Listing not found' });

    const [bidsRaw, asksRaw, recentTrades] = await Promise.all([
      prisma.order.findMany({
        where: { listingId: listing.id, side: 'BUY', status: { in: ['OPEN', 'PARTIAL'] } },
        orderBy: [{ priceCents: 'desc' }, { createdAt: 'asc' }],
        take: 40,
      }),
      prisma.order.findMany({
        where: { listingId: listing.id, side: 'SELL', status: { in: ['OPEN', 'PARTIAL'] } },
        orderBy: [{ priceCents: 'asc' }, { createdAt: 'asc' }],
        take: 40,
      }),
      prisma.trade.findMany({
        where: { listingId: listing.id },
        orderBy: { executedAt: 'desc' },
        take: 25,
      }),
    ]);

    const aggregateLevels = (orders: typeof bidsRaw) => {
      const levels = new Map<number, { priceCents: number; quantity: number; orders: number }>();
      for (const o of orders) {
        const rem = o.quantity - o.filledQty;
        if (rem <= 0) continue;
        const curr = levels.get(o.priceCents) ?? { priceCents: o.priceCents, quantity: 0, orders: 0 };
        curr.quantity += rem;
        curr.orders += 1;
        levels.set(o.priceCents, curr);
      }
      return Array.from(levels.values());
    };

    return {
      listing,
      bids: aggregateLevels(bidsRaw),
      asks: aggregateLevels(asksRaw),
      recentTrades,
    };
  });

  app.get('/api/exchange/listings/:symbol/candles', async (req, reply) => {
    const { symbol } = req.params as { symbol: string };
    const listing = await prisma.stockListing.findUnique({
      where: { symbol: symbol.toUpperCase() },
    });
    if (!listing) return reply.status(404).send({ error: 'Listing not found' });

    const candles = await prisma.candle.findMany({
      where: { listingId: listing.id, interval: '5m' },
      orderBy: { bucketStart: 'asc' },
      take: 60,
    });
    return { symbol: listing.symbol, candles };
  });

  app.get('/api/exchange/portfolio', { preHandler: [authenticate] }, async (req) => {
    const userId = req.authUser!.sub;
    const [wallet, escrow, holdings, openOrders] = await Promise.all([
      prisma.ledgerAccount.findFirst({ where: { userId, ownerType: 'USER_WALLET' } }),
      prisma.ledgerAccount.findFirst({ where: { userId, ownerType: 'USER_ESCROW' } }),
      prisma.holding.findMany({
        where: { userId, quantity: { gt: 0 } },
        include: { listing: { include: { company: true } } },
      }),
      prisma.order.findMany({
        where: { userId, status: { in: ['OPEN', 'PARTIAL'] } },
        include: { listing: { select: { symbol: true } } },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    return {
      balanceCents: wallet?.balanceCents ?? 0,
      escrowCents: escrow?.balanceCents ?? 0,
      holdings,
      openOrders,
    };
  });

  app.post('/api/exchange/orders', {
    preHandler: [authenticate],
    config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
  }, async (req, reply) => {
    const flag = await prisma.featureFlag.findUnique({ where: { key: 'exchange_trading' } });
    if (flag && !flag.enabled) {
      return reply.status(503).send({ error: 'Stock Exchange trading is temporarily halted' });
    }

    const body = placeOrderSchema.parse(req.body);
    if (body.type === 'LIMIT' && (!body.priceCents || body.priceCents <= 0)) {
      return reply.status(400).send({ error: 'Limit orders require a positive priceCents' });
    }

    const userId = req.authUser!.sub;
    const idempotencyKey = req.headers['idempotency-key'] as string | undefined;

    const result = await runSerializedTx(() =>
      prisma.$transaction(async (tx) => {
        if (idempotencyKey) {
          const existing = await tx.idempotencyRecord.findUnique({ where: { key: idempotencyKey } });
          if (existing) {
            return { replayed: true, data: JSON.parse(existing.responseBody) };
          }
        }

        const listing = await tx.stockListing.findUnique({ where: { symbol: body.symbol } });
        if (!listing) throw new AppError(404, `Ticker ${body.symbol} not found`);

        const buyerOrSellerWallet = await getOrCreateAccountInTx(tx, userId, 'USER_WALLET', 'User Wallet');
        const buyerOrSellerEscrow = await getOrCreateAccountInTx(tx, userId, 'USER_ESCROW', 'User Escrow');

        let orderPrice = body.type === 'LIMIT' ? body.priceCents! : listing.lastPriceCents;
        let initialEscrow = 0;

        if (body.side === 'BUY') {
          if (body.type === 'LIMIT') {
            initialEscrow = orderPrice * body.quantity;
            await transferInTx(tx, {
              fromAccountId: buyerOrSellerWallet.id,
              toAccountId: buyerOrSellerEscrow.id,
              amountCents: initialEscrow,
              description: `Escrow for BUY ${body.quantity} ${listing.symbol} @ ${orderPrice}`,
              referenceType: 'ORDER_ESCROW',
              referenceId: listing.symbol,
            });
          }
        } else {
          // SELL: verify available shares and lock them
          const holding = await tx.holding.findUnique({
            where: { userId_listingId: { userId, listingId: listing.id } },
          });
          const available = (holding?.quantity ?? 0) - (holding?.lockedQty ?? 0);
          if (!holding || available < body.quantity) {
            throw new AppError(400, `Insufficient available shares of ${listing.symbol} (available: ${available})`);
          }
          await tx.holding.update({
            where: { id: holding.id },
            data: { lockedQty: { increment: body.quantity } },
          });
        }

        const incomingOrder = await tx.order.create({
          data: {
            userId,
            listingId: listing.id,
            side: body.side,
            type: body.type,
            priceCents: orderPrice,
            quantity: body.quantity,
            escrowCents: initialEscrow,
            status: 'OPEN',
          },
        });

        let remainingQty = body.quantity;
        let remainingEscrow = initialEscrow;
        let lastTradePrice = listing.lastPriceCents;
        const executedTrades: Array<{ id: string; priceCents: number; quantity: number; executedAt: Date }> = [];

        if (body.side === 'BUY') {
          const counterOrders = await tx.order.findMany({
            where: {
              listingId: listing.id,
              side: 'SELL',
              status: { in: ['OPEN', 'PARTIAL'] },
              userId: { not: userId },
              ...(body.type === 'LIMIT' ? { priceCents: { lte: orderPrice } } : {}),
            },
            orderBy: [{ priceCents: 'asc' }, { createdAt: 'asc' }],
          });

          if (body.type === 'MARKET' && counterOrders.length === 0) {
            throw new AppError(400, 'No resting sell liquidity available for market buy order');
          }

          for (const sellOrder of counterOrders) {
            if (remainingQty <= 0) break;
            const sellRem = sellOrder.quantity - sellOrder.filledQty;
            if (sellRem <= 0) continue;

            const execQty = Math.min(remainingQty, sellRem);
            const execPrice = sellOrder.priceCents;
            const tradeTotal = execQty * execPrice;

            const sellerWallet = await getOrCreateAccountInTx(tx, sellOrder.userId, 'USER_WALLET', 'Seller Wallet');
            const sourceAccId = body.type === 'LIMIT' ? buyerOrSellerEscrow.id : buyerOrSellerWallet.id;

            await transferInTx(tx, {
              fromAccountId: sourceAccId,
              toAccountId: sellerWallet.id,
              amountCents: tradeTotal,
              description: `Trade settlement: ${execQty} ${listing.symbol} @ ${execPrice}`,
              referenceType: 'TRADE_SETTLE',
              referenceId: listing.symbol,
            });

            if (body.type === 'LIMIT') {
              const reservedForFill = orderPrice * execQty;
              const refund = reservedForFill - tradeTotal;
              if (refund > 0) {
                await transferInTx(tx, {
                  fromAccountId: buyerOrSellerEscrow.id,
                  toAccountId: buyerOrSellerWallet.id,
                  amountCents: refund,
                  description: `Price improvement refund on ${listing.symbol}`,
                  referenceType: 'ORDER_REFUND',
                  referenceId: incomingOrder.id,
                });
              }
              remainingEscrow -= reservedForFill;
            }

            // Transfer shares from seller holding to buyer holding
            await tx.holding.update({
              where: { userId_listingId: { userId: sellOrder.userId, listingId: listing.id } },
              data: {
                quantity: { decrement: execQty },
                lockedQty: { decrement: execQty },
              },
            });

            const buyerHolding = await tx.holding.findUnique({
              where: { userId_listingId: { userId, listingId: listing.id } },
            });
            if (!buyerHolding) {
              await tx.holding.create({
                data: {
                  userId,
                  listingId: listing.id,
                  quantity: execQty,
                  lockedQty: 0,
                  avgCostCents: execPrice,
                },
              });
            } else {
              const newQty = buyerHolding.quantity + execQty;
              const newAvg = Math.round(
                (buyerHolding.quantity * buyerHolding.avgCostCents + execQty * execPrice) / newQty
              );
              await tx.holding.update({
                where: { id: buyerHolding.id },
                data: { quantity: newQty, avgCostCents: newAvg },
              });
            }

            const sellFilled = sellOrder.filledQty + execQty;
            await tx.order.update({
              where: { id: sellOrder.id },
              data: {
                filledQty: sellFilled,
                status: sellFilled >= sellOrder.quantity ? 'FILLED' : 'PARTIAL',
              },
            });

            const trade = await tx.trade.create({
              data: {
                listingId: listing.id,
                buyOrderId: incomingOrder.id,
                sellOrderId: sellOrder.id,
                buyerId: userId,
                sellerId: sellOrder.userId,
                priceCents: execPrice,
                quantity: execQty,
                totalCents: tradeTotal,
              },
            });
            executedTrades.push({
              id: trade.id,
              priceCents: trade.priceCents,
              quantity: trade.quantity,
              executedAt: trade.executedAt,
            });
            lastTradePrice = execPrice;
            remainingQty -= execQty;
          }
        } else {
          // SELL incoming order matching against resting BUY orders
          const counterOrders = await tx.order.findMany({
            where: {
              listingId: listing.id,
              side: 'BUY',
              status: { in: ['OPEN', 'PARTIAL'] },
              userId: { not: userId },
              ...(body.type === 'LIMIT' ? { priceCents: { gte: orderPrice } } : {}),
            },
            orderBy: [{ priceCents: 'desc' }, { createdAt: 'asc' }],
          });

          if (body.type === 'MARKET' && counterOrders.length === 0) {
            throw new AppError(400, 'No resting buy liquidity available for market sell order');
          }

          for (const buyOrder of counterOrders) {
            if (remainingQty <= 0) break;
            const buyRem = buyOrder.quantity - buyOrder.filledQty;
            if (buyRem <= 0) continue;

            const execQty = Math.min(remainingQty, buyRem);
            const execPrice = buyOrder.priceCents;
            const tradeTotal = execQty * execPrice;

            const buyerEscrow = await getOrCreateAccountInTx(tx, buyOrder.userId, 'USER_ESCROW', 'Buyer Escrow');

            await transferInTx(tx, {
              fromAccountId: buyerEscrow.id,
              toAccountId: buyerOrSellerWallet.id,
              amountCents: tradeTotal,
              description: `Trade settlement: ${execQty} ${listing.symbol} @ ${execPrice}`,
              referenceType: 'TRADE_SETTLE',
              referenceId: listing.symbol,
            });

            await tx.holding.update({
              where: { userId_listingId: { userId, listingId: listing.id } },
              data: {
                quantity: { decrement: execQty },
                lockedQty: { decrement: execQty },
              },
            });

            const buyerHolding = await tx.holding.findUnique({
              where: { userId_listingId: { userId: buyOrder.userId, listingId: listing.id } },
            });
            if (!buyerHolding) {
              await tx.holding.create({
                data: {
                  userId: buyOrder.userId,
                  listingId: listing.id,
                  quantity: execQty,
                  lockedQty: 0,
                  avgCostCents: execPrice,
                },
              });
            } else {
              const newQty = buyerHolding.quantity + execQty;
              const newAvg = Math.round(
                (buyerHolding.quantity * buyerHolding.avgCostCents + execQty * execPrice) / newQty
              );
              await tx.holding.update({
                where: { id: buyerHolding.id },
                data: { quantity: newQty, avgCostCents: newAvg },
              });
            }

            const buyFilled = buyOrder.filledQty + execQty;
            await tx.order.update({
              where: { id: buyOrder.id },
              data: {
                filledQty: buyFilled,
                escrowCents: Math.max(0, buyOrder.escrowCents - tradeTotal),
                status: buyFilled >= buyOrder.quantity ? 'FILLED' : 'PARTIAL',
              },
            });

            const trade = await tx.trade.create({
              data: {
                listingId: listing.id,
                buyOrderId: buyOrder.id,
                sellOrderId: incomingOrder.id,
                buyerId: buyOrder.userId,
                sellerId: userId,
                priceCents: execPrice,
                quantity: execQty,
                totalCents: tradeTotal,
              },
            });
            executedTrades.push({
              id: trade.id,
              priceCents: trade.priceCents,
              quantity: trade.quantity,
              executedAt: trade.executedAt,
            });
            lastTradePrice = execPrice;
            remainingQty -= execQty;
          }

          // Unlock unfilled shares for MARKET sell orders
          if (body.type === 'MARKET' && remainingQty > 0) {
            await tx.holding.update({
              where: { userId_listingId: { userId, listingId: listing.id } },
              data: { lockedQty: { decrement: remainingQty } },
            });
          }
        }

        const filledQty = body.quantity - remainingQty;
        const finalStatus =
          filledQty >= body.quantity
            ? 'FILLED'
            : body.type === 'MARKET'
            ? filledQty > 0
              ? 'PARTIAL'
              : 'CANCELLED'
            : filledQty > 0
            ? 'PARTIAL'
            : 'OPEN';

        const finalOrder = await tx.order.update({
          where: { id: incomingOrder.id },
          data: {
            filledQty,
            escrowCents: Math.max(0, remainingEscrow),
            status: finalStatus,
            priceCents: body.type === 'MARKET' ? lastTradePrice : orderPrice,
          },
        });

        // Update StockListing & 5m Candle if trades executed
        if (executedTrades.length > 0) {
          const totalTradedQty = executedTrades.reduce((s, t) => s + t.quantity, 0);
          const maxExec = Math.max(...executedTrades.map((t) => t.priceCents));
          const minExec = Math.min(...executedTrades.map((t) => t.priceCents));

          await tx.stockListing.update({
            where: { id: listing.id },
            data: {
              lastPriceCents: lastTradePrice,
              dayHighCents: Math.max(listing.dayHighCents, maxExec),
              dayLowCents: Math.min(listing.dayLowCents, minExec),
              volume24h: { increment: totalTradedQty },
            },
          });

          const bucketMs = 5 * 60 * 1000;
          const bucketStart = new Date(Math.floor(Date.now() / bucketMs) * bucketMs);
          const existingCandle = await tx.candle.findUnique({
            where: {
              listingId_interval_bucketStart: {
                listingId: listing.id,
                interval: '5m',
                bucketStart,
              },
            },
          });
          if (!existingCandle) {
            await tx.candle.create({
              data: {
                listingId: listing.id,
                interval: '5m',
                bucketStart,
                openCents: executedTrades[0].priceCents,
                highCents: maxExec,
                lowCents: minExec,
                closeCents: lastTradePrice,
                volume: totalTradedQty,
              },
            });
          } else {
            await tx.candle.update({
              where: { id: existingCandle.id },
              data: {
                highCents: Math.max(existingCandle.highCents, maxExec),
                lowCents: Math.min(existingCandle.lowCents, minExec),
                closeCents: lastTradePrice,
                volume: { increment: totalTradedQty },
              },
            });
          }
        }

        // Fraud detection alert on abnormally large order notional (>= $500,000)
        const orderNotional = orderPrice * body.quantity;
        if (orderNotional >= 50_000_000) {
          await tx.fraudAlert.create({
            data: {
              userId,
              type: 'LARGE_ORDER',
              severity: 'HIGH',
              details: `Order ${finalOrder.id} (${body.side} ${body.quantity} ${listing.symbol}) notional $${(orderNotional / 100).toFixed(2)}`,
            },
          });
        }

        await awardXpInTx(tx, userId, 30, 'MARKET_MAKER');

        const updatedWallet = await tx.ledgerAccount.findUniqueOrThrow({
          where: { id: buyerOrSellerWallet.id },
        });
        const payload = {
          order: finalOrder,
          trades: executedTrades,
          balanceAfterCents: updatedWallet.balanceCents,
        };

        if (idempotencyKey) {
          await tx.idempotencyRecord.create({
            data: {
              key: idempotencyKey,
              scope: 'exchange:order',
              responseStatus: 201,
              responseBody: JSON.stringify(payload),
            },
          });
        }

        return { replayed: false, symbol: listing.symbol, data: payload };
      })
    );

    if (!result.replayed && result.symbol) {
      emitToMarket(result.symbol, 'market:update', {
        symbol: result.symbol,
        trades: result.data.trades,
      });
    }

    return reply.status(result.replayed ? 200 : 201).send(result.data);
  });

  app.delete('/api/exchange/orders/:id', { preHandler: [authenticate] }, async (req) => {
    const { id } = req.params as { id: string };
    const userId = req.authUser!.sub;

    const cancelled = await runSerializedTx(() =>
      prisma.$transaction(async (tx) => {
        const order = await tx.order.findUnique({
          where: { id },
          include: { listing: { select: { symbol: true } } },
        });
        if (!order) throw new AppError(404, 'Order not found');
        if (order.userId !== userId) throw new AppError(403, 'Cannot cancel another user order');
        if (order.status !== 'OPEN' && order.status !== 'PARTIAL') {
          throw new AppError(400, `Order is already ${order.status}`);
        }

        if (order.side === 'BUY' && order.escrowCents > 0) {
          const wallet = await getOrCreateAccountInTx(tx, userId, 'USER_WALLET', 'User Wallet');
          const escrow = await getOrCreateAccountInTx(tx, userId, 'USER_ESCROW', 'User Escrow');
          await transferInTx(tx, {
            fromAccountId: escrow.id,
            toAccountId: wallet.id,
            amountCents: order.escrowCents,
            description: `Cancelled BUY order escrow refund for ${order.listing.symbol}`,
            referenceType: 'ORDER_REFUND',
            referenceId: order.id,
          });
        } else if (order.side === 'SELL') {
          const unfilled = order.quantity - order.filledQty;
          if (unfilled > 0) {
            await tx.holding.update({
              where: { userId_listingId: { userId, listingId: order.listingId } },
              data: { lockedQty: { decrement: unfilled } },
            });
          }
        }

        const updated = await tx.order.update({
          where: { id: order.id },
          data: { status: 'CANCELLED', escrowCents: 0 },
        });

        const wallet = await tx.ledgerAccount.findFirst({ where: { userId, ownerType: 'USER_WALLET' } });
        return {
          symbol: order.listing.symbol,
          order: updated,
          balanceAfterCents: wallet?.balanceCents ?? 0,
        };
      })
    );

    emitToMarket(cancelled.symbol, 'market:update', { symbol: cancelled.symbol, cancelledOrderId: id });
    return cancelled;
  });
}
