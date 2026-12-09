import crypto from 'crypto';
import { describe, expect, it } from 'vitest';
import { InsufficientFundsError, prisma, transferFunds } from '@civsim/db';

describe('Double-Entry Ledger, Idempotency & Race-Condition Protection', () => {
  it('enforces balanced double-entry entries and prevents duplicate idempotency execution', async () => {
    const suffix = Date.now();
    const src = await prisma.ledgerAccount.create({
      data: { ownerType: 'USER_WALLET', label: `Src_${suffix}`, balanceCents: 100_000 },
    });
    const dst = await prisma.ledgerAccount.create({
      data: { ownerType: 'USER_WALLET', label: `Dst_${suffix}`, balanceCents: 0 },
    });

    const idemKey = `idem_${crypto.randomUUID()}`;

    const first = await transferFunds({
      fromAccountId: src.id,
      toAccountId: dst.id,
      amountCents: 40_000,
      description: 'Test transfer',
      referenceType: 'TEST',
      referenceId: 't1',
      idempotencyKey: idemKey,
    });
    expect(first.replayed).toBe(false);
    expect(first.fromBalanceAfter).toBe(60_000);
    expect(first.toBalanceAfter).toBe(40_000);

    // Replay same idempotency key -> must NOT debit again
    const second = await transferFunds({
      fromAccountId: src.id,
      toAccountId: dst.id,
      amountCents: 40_000,
      description: 'Test transfer duplicate',
      referenceType: 'TEST',
      referenceId: 't1',
      idempotencyKey: idemKey,
    });
    expect(second.replayed).toBe(true);
    expect(second.txGroupId).toBe(first.txGroupId);

    const updatedSrc = await prisma.ledgerAccount.findUniqueOrThrow({ where: { id: src.id } });
    const updatedDst = await prisma.ledgerAccount.findUniqueOrThrow({ where: { id: dst.id } });
    expect(updatedSrc.balanceCents).toBe(60_000);
    expect(updatedDst.balanceCents).toBe(40_000);

    // Verify double-entry sum == 0 for this txGroupId
    const entries = await prisma.ledgerEntry.findMany({ where: { txGroupId: first.txGroupId } });
    expect(entries).toHaveLength(2);
    expect(entries.reduce((s, e) => s + e.amountCents, 0)).toBe(0);
  });

  it('prevents overdraft under 10 concurrent withdrawals when balance covers only 1', async () => {
    const suffix = Date.now();
    const src = await prisma.ledgerAccount.create({
      data: { ownerType: 'USER_WALLET', label: `RaceSrc_${suffix}`, balanceCents: 50_000 },
    });
    const dst = await prisma.ledgerAccount.create({
      data: { ownerType: 'USER_WALLET', label: `RaceDst_${suffix}`, balanceCents: 0 },
    });

    const attempts = Array.from({ length: 10 }, (_, idx) =>
      transferFunds({
        fromAccountId: src.id,
        toAccountId: dst.id,
        amountCents: 40_000,
        description: `Concurrent attempt ${idx}`,
        referenceType: 'RACE_TEST',
        referenceId: `r_${idx}`,
      })
    );

    const results = await Promise.allSettled(attempts);
    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(9);
    for (const r of rejected) {
      if (r.status === 'rejected') {
        expect(r.reason).toBeInstanceOf(InsufficientFundsError);
      }
    }

    const finalSrc = await prisma.ledgerAccount.findUniqueOrThrow({ where: { id: src.id } });
    const finalDst = await prisma.ledgerAccount.findUniqueOrThrow({ where: { id: dst.id } });
    expect(finalSrc.balanceCents).toBe(10_000);
    expect(finalDst.balanceCents).toBe(40_000);
  });
});
