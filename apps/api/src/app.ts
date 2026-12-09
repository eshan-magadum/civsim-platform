import Fastify from 'fastify';
import cors from '@fastify/cors';
import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import { ZodError } from 'zod';
import { InsufficientFundsError, prisma } from '@civsim/db';
import { authRoutes } from './modules/auth/routes';
import { profileRoutes } from './modules/profile/routes';
import { worldRoutes } from './modules/world/routes';
import { companyRoutes } from './modules/companies/routes';
import { exchangeRoutes } from './modules/exchange/routes';
import { socialRoutes } from './modules/social/routes';
import { adminRoutes } from './modules/admin/routes';
import { attachSocketIO } from './realtime/socket';
import { startBackgroundWorker, stopBackgroundWorker } from './jobs/worker';
import { AppError } from './utils/errors';

export async function buildApp(options: { enableWorker?: boolean } = {}) {
  const app = Fastify({ logger: false });

  const extraOrigins = (process.env.CORS_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  const allowedOrigins = Array.from(
    new Set([
      process.env.WEB_ORIGIN || 'http://localhost:3000',
      process.env.ADMIN_ORIGIN || 'http://localhost:3001',
      ...extraOrigins,
    ])
  );

  await app.register(helmet, { contentSecurityPolicy: false });
  await app.register(cors, {
    origin: allowedOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  });
  await app.register(cookie, {
    secret: process.env.COOKIE_SECRET || 'civsim-dev-cookie-secret',
  });
  await app.register(rateLimit, {
    max: 300,
    timeWindow: '1 minute',
  });

  await app.register(swagger, {
    openapi: {
      info: {
        title: 'CivSim Federation API',
        description: 'Multiplayer strategy, persistent economy, stock exchange, and RBAC admin API.',
        version: '1.0.0',
      },
      components: {
        securitySchemes: {
          bearerAuth: {
            type: 'http',
            scheme: 'bearer',
            bearerFormat: 'JWT',
          },
        },
      },
    },
  });
  await app.register(swaggerUi, { routePrefix: '/docs' });

  // Maintenance mode guard: blocks player write mutations when enabled (admin & auth endpoints stay open)
  app.addHook('preHandler', async (req, reply) => {
    const isMutation = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method);
    if (!isMutation) return;
    if (req.url.startsWith('/api/admin') || req.url.startsWith('/api/auth')) return;

    const maint = await prisma.systemSetting.findUnique({ where: { key: 'maintenance_mode' } });
    if (maint?.value === 'true') {
      const msg = await prisma.systemSetting.findUnique({ where: { key: 'maintenance_message' } });
      return reply.status(503).send({
        error: msg?.value || 'Platform is currently in maintenance mode.',
        maintenanceMode: true,
      });
    }
  });

  app.get('/health', async () => {
    await prisma.$queryRaw`SELECT 1`;
    return { status: 'ok', service: 'civsim-api', timestamp: new Date().toISOString() };
  });

  await app.register(authRoutes);
  await app.register(profileRoutes);
  await app.register(worldRoutes);
  await app.register(companyRoutes);
  await app.register(exchangeRoutes);
  await app.register(socialRoutes);
  await app.register(adminRoutes);

  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof ZodError) {
      return reply.status(400).send({
        error: 'Validation failed',
        issues: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      });
    }
    if (err instanceof AppError || err instanceof InsufficientFundsError) {
      return reply.status(err.statusCode).send({ error: err.message });
    }
    const statusCode = (err as { statusCode?: number }).statusCode ?? 500;
    const message = err instanceof Error ? err.message : 'Request failed';
    return reply.status(statusCode).send({
      error: statusCode >= 500 ? 'Internal server error' : message,
    });
  });

  attachSocketIO(app.server, allowedOrigins);

  if (options.enableWorker) {
    startBackgroundWorker();
  }

  app.addHook('onClose', async () => {
    stopBackgroundWorker();
  });

  return app;
}
