import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

type TransactionExecutor<TClient, TResult> = (
  operation: (tx: TClient) => Promise<TResult>,
) => Promise<TResult>;

type SerializableTransactionOptions<TClient, TResult> = {
  runTransaction: TransactionExecutor<TClient, TResult>;
  operation: (tx: TClient) => Promise<TResult>;
  retries: number;
  retryFailureMessage: string;
  handleError: (error: unknown) => never;
};

export function isPrismaSerializableWriteConflict(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2034'
  );
}

export async function runSerializableTransactionWithRetry<TClient, TResult>({
  runTransaction,
  operation,
  retries,
  retryFailureMessage,
  handleError,
}: SerializableTransactionOptions<TClient, TResult>): Promise<TResult> {
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      return await runTransaction(operation);
    } catch (error) {
      if (isPrismaSerializableWriteConflict(error)) {
        if (attempt < retries) {
          continue;
        }

        throw new ConflictException(retryFailureMessage);
      }

      handleError(error);
    }
  }

  throw new ConflictException(retryFailureMessage);
}
