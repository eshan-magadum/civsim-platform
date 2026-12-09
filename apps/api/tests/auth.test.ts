import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app';
import { apiRequest } from './helpers';

describe('Auth & Account Lifecycle', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    app = await buildApp({ enableWorker: false });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it('registers, verifies email, logs in, refreshes token, and resets password', async () => {
    const email = `citizen_${Date.now()}@civsim.io`;
    const username = `cit_${Date.now().toString().slice(-6)}`;

    // 1. Register
    const regRes = await apiRequest(app, 'POST', '/api/auth/register', {
      body: { email, username, password: 'StrongPassword123!' },
    });
    expect(regRes.status).toBe(201);
    expect(regRes.body.devVerificationToken).toBeTruthy();

    // 2. Verify email
    const verRes = await apiRequest(app, 'POST', '/api/auth/verify-email', {
      body: { token: regRes.body.devVerificationToken },
    });
    expect(verRes.status).toBe(200);

    // 3. Login
    const loginRes = await apiRequest(app, 'POST', '/api/auth/login', {
      body: { email, password: 'StrongPassword123!' },
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.accessToken).toBeTruthy();
    expect(loginRes.body.refreshToken).toBeTruthy();
    expect(loginRes.body.user.emailVerified).toBe(true);
    expect(loginRes.body.user.balanceCents).toBe(2_500_000);

    // 4. Fetch /api/auth/me
    const meRes = await apiRequest(app, 'GET', '/api/auth/me', {
      token: loginRes.body.accessToken,
    });
    expect(meRes.status).toBe(200);
    expect(meRes.body.username).toBe(username);

    // 5. Refresh token rotation
    const refRes = await apiRequest(app, 'POST', '/api/auth/refresh', {
      body: { refreshToken: loginRes.body.refreshToken },
    });
    expect(refRes.status).toBe(200);
    expect(refRes.body.accessToken).toBeTruthy();
    expect(refRes.body.refreshToken).not.toBe(loginRes.body.refreshToken);

    // Old refresh token must be rejected (revoked)
    const replayRefRes = await apiRequest(app, 'POST', '/api/auth/refresh', {
      body: { refreshToken: loginRes.body.refreshToken },
    });
    expect(replayRefRes.status).toBe(401);

    // 6. Forgot & reset password
    const forgotRes = await apiRequest(app, 'POST', '/api/auth/forgot-password', {
      body: { email },
    });
    expect(forgotRes.status).toBe(200);
    expect(forgotRes.body.devResetToken).toBeTruthy();

    const resetRes = await apiRequest(app, 'POST', '/api/auth/reset-password', {
      body: { token: forgotRes.body.devResetToken, newPassword: 'NewPassword456!' },
    });
    expect(resetRes.status).toBe(200);

    // Old password rejected, new password works
    const badLogin = await apiRequest(app, 'POST', '/api/auth/login', {
      body: { email, password: 'StrongPassword123!' },
    });
    expect(badLogin.status).toBe(401);

    const goodLogin = await apiRequest(app, 'POST', '/api/auth/login', {
      body: { email, password: 'NewPassword456!' },
    });
    expect(goodLogin.status).toBe(200);
  });
});
