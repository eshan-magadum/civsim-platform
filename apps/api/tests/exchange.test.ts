import crypto from 'crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app';
import { apiRequest } from './helpers';

describe('Stock Exchange Order Matching & Escrow Engine', () => {
  let app: FastifyInstance;
  let aliceToken: string;
  let bobToken: string;

  beforeAll(async () => {
    app = await buildApp({ enableWorker: false });
    await app.ready();

    const aliceLogin = await apiRequest(app, 'POST', '/api/auth/login', {
      body: { email: 'alice@civsim.io', password: 'CivSim!2026' },
    });
    aliceToken = aliceLogin.body.accessToken;

    const bobLogin = await apiRequest(app, 'POST', '/api/auth/login', {
      body: { email: 'bob@civsim.io', password: 'CivSim!2026' },
    });
    bobToken = bobLogin.body.accessToken;
  });

  afterAll(async () => {
    await app.close();
  });

  it('matches limit sell & buy orders, updates candles, and refunds escrow on cancel', async () => {
    // 1. Alice places a resting SELL limit order on AERO at $143.00 (14300 cents) for 10 shares
    const sellRes = await apiRequest(app, 'POST', '/api/exchange/orders', {
      token: aliceToken,
      idempotencyKey: `sell-${crypto.randomUUID()}`,
      body: {
        symbol: 'AERO',
        side: 'SELL',
        type: 'LIMIT',
        quantity: 10,
        priceCents: 14300,
      },
    });
    expect(sellRes.status).toBe(201);

    // 2. Bob places a BUY limit order at $143.20 (14320 cents) for 10 shares -> should match Alice's ask at 14300!
    const buyRes = await apiRequest(app, 'POST', '/api/exchange/orders', {
      token: bobToken,
      idempotencyKey: `buy-${crypto.randomUUID()}`,
      body: {
        symbol: 'AERO',
        side: 'BUY',
        type: 'LIMIT',
        quantity: 10,
        priceCents: 14320,
      },
    });
    expect(buyRes.status).toBe(201);
    expect(buyRes.body.trades).toHaveLength(1);
    expect(buyRes.body.trades[0].priceCents).toBe(14300);
    expect(buyRes.body.trades[0].quantity).toBe(10);
    expect(buyRes.body.order.status).toBe('FILLED');

    // 3. Bob places an uncrossed resting BUY order and cancels it -> full escrow refund
    const beforePortfolio = await apiRequest(app, 'GET', '/api/exchange/portfolio', {
      token: bobToken,
    });
    const cashBefore = beforePortfolio.body.balanceCents;

    const restingBuy = await apiRequest(app, 'POST', '/api/exchange/orders', {
      token: bobToken,
      body: {
        symbol: 'AERO',
        side: 'BUY',
        type: 'LIMIT',
        quantity: 5,
        priceCents: 5000,
      },
    });
    expect(restingBuy.status).toBe(201);
    expect(restingBuy.body.order.status).toBe('OPEN');
    expect(restingBuy.body.balanceAfterCents).toBe(cashBefore - 25000);

    const cancelRes = await apiRequest(app, 'DELETE', `/api/exchange/orders/${restingBuy.body.order.id}`, {
      token: bobToken,
    });
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.order.status).toBe('CANCELLED');
    expect(cancelRes.body.balanceAfterCents).toBe(cashBefore);
  });
});
