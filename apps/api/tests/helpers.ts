import { FastifyInstance } from 'fastify';

export async function apiRequest(
  app: FastifyInstance,
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  url: string,
  opts: {
    token?: string;
    idempotencyKey?: string;
    body?: unknown;
  } = {}
) {
  const headers: Record<string, string> = {};
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  if (opts.idempotencyKey) headers['idempotency-key'] = opts.idempotencyKey;
  if (opts.body !== undefined) headers['content-type'] = 'application/json';

  const res = await app.inject({
    method,
    url,
    headers,
    payload: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });

  let json: any = null;
  try {
    json = res.body ? JSON.parse(res.body) : null;
  } catch {
    json = null;
  }

  return {
    status: res.statusCode,
    headers: res.headers,
    text: res.body,
    body: json,
  };
}
