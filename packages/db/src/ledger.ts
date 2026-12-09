import crypto from 'crypto';
import { Prisma } from '@prisma/client';
import { prisma } from './client';

export class InsufficientFundsError extends Error {
  statusCode = 400;
  constructor(message = 'Insufficient funds') {
    super(message);
    this.name = 'InsufficientFundsError';
  }
}

export class AccountNotFoundError extends Error {
  statusCode = 404;
  constructor(message = 'Ledger account not found') {
    super(message);
    this.name = 'AccountNotFoundError';
  }
}

/**
 * Serializes mutating financial operations in-process to prevent SQLite
 * write-lock contention under heavy concurrent requests, while atomic
 * conditional updates inside Prisma transactions enforce safety across nodes.
 */
let txMutex: Promise<void> = Promise.resolve();

export function runSerializedTx<T>(fn: () => Promise<T>): Promise<T> {
  const next = txMutex.then(fn, fn);
  txMutex = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

export interface TransferParams {
  fromAccountId: string;
  toAccountId: string;
  amountCents: number;
  description: string;
  referenceType: string;
  referenceId: string;
  idempotencyKey?: string;
  allowNegativeSource?: boolean;
}

export interface TransferResult {
  txGroupId: string;
  amountCents: number;
  fromBalanceAfter: number;
  toBalanceAfter: number;
  replayed: boolean;
}

export async function transferInTx(
  tx: Prisma.TransactionClient,
  params: Omit<TransferParams, 'idempotencyKey'>
): Promise<Omit<TransferResult, 'replayed'>> {
  const {
    fromAccountId,
    toAccountId,
    amountCents,
    description,
    referenceType,
    referenceId,
    allowNegativeSource = false,
  } = params;

  if (!Number.isInteger(amountCents) || amountCents <= 0) {
    throw new Error('Transfer amountCents must be a positive integer');
  }
  if (fromAccountId === toAccountId) {
    throw new Error('Cannot transfer to the same ledger account');
  }

  const fromAcc = await tx.ledgerAccount.findUnique({ where: { id: fromAccountId } });
  const toAcc = await tx.ledgerAccount.findUnique({ where: { id: toAccountId } });
  if (!fromAcc) throw new AccountNotFoundError(`Source account ${fromAccountId} not found`);
  if (!toAcc) throw new AccountNotFoundError(`Destination account ${toAccountId} not found`);

  if (!allowNegativeSource) {
    const updated = await tx.ledgerAccount.updateMany({
      where: {
        id: fromAccountId,
        balanceCents: { gte: amountCents },
      },
      data: {
        balanceCents: { decrement: amountCents },
      },
    });
    if (updated.count === 0) {
      throw new InsufficientFundsError('Insufficient balance for transfer');
    }
  } else {
    await tx.ledgerAccount.update({
      where: { id: fromAccountId },
      data: { balanceCents: { decrement: amountCents } },
    });
  }

  const updatedFrom = await tx.ledgerAccount.findUniqueOrThrow({ where: { id: fromAccountId } });
  const updatedTo = await tx.ledgerAccount.update({
    where: { id: toAccountId },
    data: { balanceCents: { increment: amountCents } },
  });

  const txGroupId = crypto.randomUUID();

  await tx.ledgerEntry.createMany({
    data: [
      {
        txGroupId,
        accountId: fromAccountId,
        amountCents: -amountCents,
        balanceAfter: updatedFrom.balanceCents,
        referenceType,
        referenceId,
        description,
      },
      {
        txGroupId,
        accountId: toAccountId,
        amountCents: amountCents,
        balanceAfter: updatedTo.balanceCents,
        referenceType,
        referenceId,
        description,
      },
    ],
  });

  return {
    txGroupId,
    amountCents,
    fromBalanceAfter: updatedFrom.balanceCents,
    toBalanceAfter: updatedTo.balanceCents,
  };
}

export async function transferFunds(params: TransferParams): Promise<TransferResult> {
  return runSerializedTx(async () => {
    return prisma.$transaction(async (tx) => {
      if (params.idempotencyKey) {
        const existing = await tx.idempotencyRecord.findUnique({
          where: { key: params.idempotencyKey },
        });
        if (existing) {
          const parsed = JSON.parse(existing.responseBody) as Omit<TransferResult, 'replayed'>;
          return { ...parsed, replayed: true };
        }
      }

      const result = await transferInTx(tx, params);

      if (params.idempotencyKey) {
        await tx.idempotencyRecord.create({
          data: {
            key: params.idempotencyKey,
            scope: `transfer:${params.referenceType}`,
            responseStatus: 200,
            responseBody: JSON.stringify(result),
          },
        });
      }

      return { ...result, replayed: false };
    });
  });
}

export async function getSystemTreasuryAccountId(): Promise<string> {
  const acc = await prisma.ledgerAccount.findFirst({
    where: { ownerType: 'SYSTEM_TREASURY' },
  });
  if (!acc) {
    const created = await prisma.ledgerAccount.create({
      data: {
        ownerType: 'SYSTEM_TREASURY',
        label: 'Global Central Reserve',
        balanceCents: 1_000_000_000, // $10,000,000.00
      },
    });
    return created.id;
  }
  return acc.id;
}

export async function getOrCreateAccountInTx(
  tx: Prisma.TransactionClient,
  userId: string,
  ownerType: 'USER_WALLET' | 'USER_ESCROW',
  label: string
) {
  let acc = await tx.ledgerAccount.findFirst({
    where: { userId, ownerType },
  });
  if (!acc) {
    acc = await tx.ledgerAccount.create({
      data: { userId, ownerType, label, balanceCents: 0 },
    });
  }
  return acc;
}
