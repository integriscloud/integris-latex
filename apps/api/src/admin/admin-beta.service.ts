import type { BetaInvitation, ProblemReport, User } from '@integris/db';
import {
  type AdminBetaInvitation,
  type AdminProblemReport,
  type ApiErrorCode,
  createBetaInvitationSchema,
  updateBetaInvitationSchema,
  updateProblemReportSchema,
} from '@integris/shared';
import { HttpStatus, Injectable } from '@nestjs/common';
import type { z } from 'zod';
import { ApiError } from '../common/api-error.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AdminActor } from './admin-actor.js';

const fail = (status: HttpStatus, code: ApiErrorCode): never => {
  throw new ApiError(status, code);
};

/** Most recent problem reports listed at once. */
const REPORTS_LIMIT = 200;

/** PostgreSQL CHECK constraint violation, raised through Prisma. */
const isCheckViolation = (error: unknown) =>
  /BetaInvitation_useCount_check|23514/.test(String((error as Error)?.message ?? error));

/**
 * Closed beta in the back-office (docs/spec.md, "décisions étape 15"): invitation codes, like
 * promo codes (deactivated, never deleted), and the problem reports sent from the app.
 */
@Injectable()
export class AdminBetaService {
  constructor(private readonly prisma: PrismaService) {}

  // ───────────── Invitation codes ─────────────

  private invitationView(invitation: BetaInvitation): AdminBetaInvitation {
    return {
      id: invitation.id,
      code: invitation.code,
      maxUses: invitation.maxUses,
      useCount: invitation.useCount,
      validUntil: invitation.validUntil?.toISOString() ?? null,
      isActive: invitation.isActive,
      note: invitation.note,
      createdAt: invitation.createdAt.toISOString(),
    };
  }

  async invitations(): Promise<AdminBetaInvitation[]> {
    const rows = await this.prisma.client.betaInvitation.findMany({
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((row) => this.invitationView(row));
  }

  async createInvitation(
    actor: AdminActor,
    input: z.infer<typeof createBetaInvitationSchema>,
  ): Promise<AdminBetaInvitation[]> {
    await this.prisma.client
      .$transaction(async (tx) => {
        const invitation = await tx.betaInvitation.create({
          data: {
            code: input.code,
            maxUses: input.maxUses,
            validUntil: input.validUntil ? new Date(input.validUntil) : null,
            note: input.note,
          },
        });
        await tx.auditLog.create({
          data: {
            actorId: actor.userId,
            action: 'ADMIN_BETA_INVITE_CREATED',
            targetType: 'BetaInvitation',
            targetId: invitation.id,
            metadata: input,
            ip: actor.ip,
          },
        });
      })
      .catch((error: unknown) => {
        if ((error as { code?: string }).code === 'P2002') {
          fail(HttpStatus.CONFLICT, 'beta_invitation_code_taken');
        }
        throw error;
      });
    return this.invitations();
  }

  /** The ceiling never goes below the uses already counted (checked again by the database). */
  async updateInvitation(
    actor: AdminActor,
    id: string,
    changes: z.infer<typeof updateBetaInvitationSchema>,
  ): Promise<AdminBetaInvitation[]> {
    await this.prisma.client
      .$transaction(async (tx) => {
        const invitation = await tx.betaInvitation.findUnique({ where: { id } });
        if (!invitation) return fail(HttpStatus.NOT_FOUND, 'beta_invitation_not_found');
        if (
          changes.maxUses !== undefined &&
          changes.maxUses !== null &&
          changes.maxUses < invitation.useCount
        ) {
          fail(HttpStatus.UNPROCESSABLE_ENTITY, 'beta_invitation_max_below_used');
        }
        await tx.betaInvitation.update({
          where: { id },
          data: {
            maxUses: changes.maxUses,
            validUntil:
              changes.validUntil === undefined
                ? undefined
                : changes.validUntil
                  ? new Date(changes.validUntil)
                  : null,
            note: changes.note,
            isActive: changes.isActive,
          },
        });
        await tx.auditLog.create({
          data: {
            actorId: actor.userId,
            action: 'ADMIN_BETA_INVITE_UPDATED',
            targetType: 'BetaInvitation',
            targetId: id,
            metadata: { code: invitation.code, changes },
            ip: actor.ip,
          },
        });
      })
      .catch((error: unknown) => {
        // A sign-up counted a use between the read above and the update.
        if (isCheckViolation(error))
          fail(HttpStatus.UNPROCESSABLE_ENTITY, 'beta_invitation_max_below_used');
        throw error;
      });
    return this.invitations();
  }

  // ───────────── Problem reports ─────────────

  private reportView(
    report: ProblemReport & { user: Pick<User, 'id' | 'displayName' | 'phone'> },
  ): AdminProblemReport {
    return {
      id: report.id,
      user: { id: report.user.id, displayName: report.user.displayName, phone: report.user.phone },
      path: report.path,
      userAgent: report.userAgent,
      locale: report.locale,
      viewport: report.viewport,
      message: report.message,
      status: report.status,
      handledAt: report.handledAt?.toISOString() ?? null,
      createdAt: report.createdAt.toISOString(),
    };
  }

  /** New reports first, then the handled ones, most recent first. */
  async reports(): Promise<AdminProblemReport[]> {
    const rows = await this.prisma.client.problemReport.findMany({
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      take: REPORTS_LIMIT,
      include: { user: { select: { id: true, displayName: true, phone: true } } },
    });
    return rows.map((row) => this.reportView(row));
  }

  async updateReport(
    actor: AdminActor,
    id: string,
    changes: z.infer<typeof updateProblemReportSchema>,
  ): Promise<AdminProblemReport[]> {
    await this.prisma.client.$transaction(async (tx) => {
      const report = await tx.problemReport.findUnique({ where: { id } });
      if (!report) return fail(HttpStatus.NOT_FOUND, 'problem_report_not_found');
      if (report.status === changes.status) return;
      const handled = changes.status === 'HANDLED';
      await tx.problemReport.update({
        where: { id },
        data: {
          status: changes.status,
          handledAt: handled ? new Date() : null,
          handledById: handled ? actor.userId : null,
        },
      });
      await tx.auditLog.create({
        data: {
          actorId: actor.userId,
          action: 'ADMIN_PROBLEM_REPORT_UPDATED',
          targetType: 'ProblemReport',
          targetId: id,
          metadata: changes,
          ip: actor.ip,
        },
      });
    });
    return this.reports();
  }
}
