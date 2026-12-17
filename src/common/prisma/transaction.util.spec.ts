import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { runSerializableTransactionWithRetry } from './transaction.util';

describe('runSerializableTransactionWithRetry', () => {
  it('retries Prisma P2034 write conflicts and returns the eventual result', async () => {
    const tx = {};
    const conflict = new Prisma.PrismaClientKnownRequestError(
      'write conflict',
      {
        code: 'P2034',
        clientVersion: 'test',
      },
    );
    const runTransaction = jest
      .fn()
      .mockRejectedValueOnce(conflict)
      .mockImplementationOnce((operation: (database: unknown) => unknown) =>
        operation(tx),
      );
    const operation = jest.fn().mockResolvedValue('ok');

    await expect(
      runSerializableTransactionWithRetry({
        runTransaction,
        operation,
        retries: 3,
        retryFailureMessage: 'retry failed',
        handleError: (error) => {
          throw error;
        },
      }),
    ).resolves.toBe('ok');

    expect(runTransaction).toHaveBeenCalledTimes(2);
    expect(operation).toHaveBeenCalledWith(tx);
  });

  it('throws the retry failure message after repeated P2034 conflicts', async () => {
    const conflict = new Prisma.PrismaClientKnownRequestError(
      'write conflict',
      {
        code: 'P2034',
        clientVersion: 'test',
      },
    );
    const runTransaction = jest.fn().mockRejectedValue(conflict);

    await expect(
      runSerializableTransactionWithRetry({
        runTransaction,
        operation: jest.fn(),
        retries: 2,
        retryFailureMessage: 'please retry',
        handleError: (error) => {
          throw error;
        },
      }),
    ).rejects.toThrow(new ConflictException('please retry'));
  });
});
