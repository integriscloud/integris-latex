import type { Prisma } from '@integris/db';
import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiError } from '../common/api-error.js';
import { ApiConfig } from '../config/api-config.js';
import { PrismaService } from '../prisma/prisma.service.js';

type Db = Prisma.TransactionClient | PrismaService['client'];

/**
 * Invitation codes of the closed beta (docs/spec.md, "décisions étape 15"): while
 * BETA_MODE=closed, creating an account needs an active, unexpired code below its ceiling.
 * Signing in to an existing account never does.
 */
@Injectable()
export class BetaInvitationsService {
  constructor(
    private readonly config: ApiConfig,
    private readonly prisma: PrismaService,
  ) {}

  get closed(): boolean {
    return this.config.env.BETA_MODE === 'closed';
  }

  /** Throws the reason a code cannot create an account now (before any SMS is sent). */
  async check(code: string | undefined, db: Db = this.prisma.client): Promise<void> {
    if (!this.closed) return;
    if (!code) throw new ApiError(HttpStatus.FORBIDDEN, 'invite_required');
    const invitation = await db.betaInvitation.findUnique({ where: { code } });
    if (!invitation?.isActive) throw new ApiError(HttpStatus.FORBIDDEN, 'invite_invalid');
    if (invitation.validUntil && invitation.validUntil <= new Date()) {
      throw new ApiError(HttpStatus.FORBIDDEN, 'invite_expired');
    }
    if (invitation.maxUses !== null && invitation.useCount >= invitation.maxUses) {
      throw new ApiError(HttpStatus.FORBIDDEN, 'invite_exhausted');
    }
  }

  /**
   * Counts one use of the code in the transaction that creates the account and returns its id
   * (null outside the closed beta). The increment only applies below the ceiling, so concurrent
   * sign-ups never exceed it; the table's CHECK constraint guards it as well.
   */
  async consume(tx: Prisma.TransactionClient, code: string | undefined): Promise<string | null> {
    if (!this.closed) return null;
    await this.check(code, tx);
    const now = new Date();
    const { count } = await tx.betaInvitation.updateMany({
      where: {
        code,
        isActive: true,
        AND: [
          { OR: [{ validUntil: null }, { validUntil: { gt: now } }] },
          { OR: [{ maxUses: null }, { useCount: { lt: tx.betaInvitation.fields.maxUses } }] },
        ],
      },
      data: { useCount: { increment: 1 } },
    });
    if (count === 0) throw new ApiError(HttpStatus.FORBIDDEN, 'invite_exhausted');
    const invitation = await tx.betaInvitation.findUniqueOrThrow({ where: { code } });
    return invitation.id;
  }
}
