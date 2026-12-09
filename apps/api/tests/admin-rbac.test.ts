import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app';
import { apiRequest } from './helpers';

describe('Admin Portal RBAC, Audit Logging, CSV Export & Maintenance Mode', () => {
  let app: FastifyInstance;
  let userToken: string;
  let analystToken: string;
  let superadminToken: string;

  beforeAll(async () => {
    app = await buildApp({ enableWorker: false });
    await app.ready();

    const [u, a, s] = await Promise.all([
      apiRequest(app, 'POST', '/api/auth/login', {
        body: { email: 'alice@civsim.io', password: 'CivSim!2026' },
      }),
      apiRequest(app, 'POST', '/api/auth/login', {
        body: { email: 'analyst@civsim.io', password: 'CivSim!2026' },
      }),
      apiRequest(app, 'POST', '/api/auth/login', {
        body: { email: 'superadmin@civsim.io', password: 'CivSim!2026' },
      }),
    ]);

    userToken = u.body.accessToken;
    analystToken = a.body.accessToken;
    superadminToken = s.body.accessToken;
  });

  afterAll(async () => {
    await app.close();
  });

  it('blocks regular USER from admin routes and blocks ANALYST from mutations', async () => {
    const userOverview = await apiRequest(app, 'GET', '/api/admin/overview', {
      token: userToken,
    });
    expect(userOverview.status).toBe(403);

    const analystOverview = await apiRequest(app, 'GET', '/api/admin/overview', {
      token: analystToken,
    });
    expect(analystOverview.status).toBe(200);

    const analystCsv = await apiRequest(app, 'GET', '/api/admin/export/users', {
      token: analystToken,
    });
    expect(analystCsv.status).toBe(200);
    expect(String(analystCsv.headers['content-type'])).toContain('text/csv');
    expect(analystCsv.text).toContain('superadmin@civsim.io');

    const analystMutateFlag = await apiRequest(app, 'PATCH', '/api/admin/feature-flags/exchange_trading', {
      token: analystToken,
      body: { enabled: false },
    });
    expect(analystMutateFlag.status).toBe(403);
  });

  it('allows SUPERADMIN to toggle maintenance mode, writes audit log, and blocks player mutations', async () => {
    const enableMaint = await apiRequest(app, 'PUT', '/api/admin/maintenance', {
      token: superadminToken,
      body: { enabled: true, message: 'Testing maintenance window' },
    });
    expect(enableMaint.status).toBe(200);

    // Player mutation must return 503 during maintenance
    const blockedOrder = await apiRequest(app, 'POST', '/api/exchange/orders', {
      token: userToken,
      body: { symbol: 'AERO', side: 'BUY', type: 'LIMIT', quantity: 1, priceCents: 1000 },
    });
    expect(blockedOrder.status).toBe(503);

    // Disable maintenance mode back
    const disableMaint = await apiRequest(app, 'PUT', '/api/admin/maintenance', {
      token: superadminToken,
      body: { enabled: false },
    });
    expect(disableMaint.status).toBe(200);

    // Audit log recorded
    const auditRes = await apiRequest(app, 'GET', '/api/admin/audit-logs', {
      token: superadminToken,
    });
    expect(auditRes.status).toBe(200);
    const hasMaintLog = auditRes.body.some((l: { action: string }) => l.action === 'MAINTENANCE_MODE_UPDATED');
    expect(hasMaintLog).toBe(true);
  });
});
