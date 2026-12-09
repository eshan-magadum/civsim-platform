import { buildApp } from './app';

async function start() {
  const port = Number(process.env.PORT || 4000);
  const app = await buildApp({ enableWorker: true });

  await app.listen({ port, host: '0.0.0.0' });
  console.log(`CivSim API listening on http://localhost:${port}`);
  console.log(`OpenAPI Docs available at http://localhost:${port}/docs`);
}

start().catch((err) => {
  console.error('Failed to start CivSim API:', err);
  process.exit(1);
});
