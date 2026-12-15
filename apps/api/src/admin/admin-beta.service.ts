import { randomInt } from 'node:crypto';
import type { BetaInvitation, ProblemReport, User, WaitlistEntry } from '@integris/db';
import {
  type AdminBetaInvitation,
  type AdminProblemReport,
  type AdminWaitlist,
  type AdminWaitlistEntry,
  type ApiErrorCode,
  createBetaInvitationSchema,
  updateBetaInvitationSchema,
  JOIN_CODE_ALPHABET,
  updateProblemReportSchema,
  type WaitlistProfile,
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

/** Waiting list entries listed at once (most recent first); the export takes them all. */
const WAITLIST_LIMIT = 500;
const WAITLIST_EXPORT_LIMIT = 20_000;

/** One-use invitation code of a waiting list entry: `WL-` and 8 unambiguous characters. */
const waitlistCode = () =>
  `WL-${Array.from({ length: 8 }, () => JOIN_CODE_ALPHABET[randomInt(JOIN_CODE_ALPHABET.length)]).join('')}`;

type EntryWithCode = WaitlistEntry & { betaInvitation: Pick<BetaInvitation, 'code'> | null };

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

  // ───────────── Waiting list ─────────────

  private entryView(entry: EntryWithCode): AdminWaitlistEntry {
    return {
      id: entry.id,
      phone: entry.phone,
      firstName: entry.firstName,
      email: entry.email,
      profile: entry.profile,
      institution: entry.institution,
      locale: entry.locale,
      createdAt: entry.createdAt.toISOString(),
      invitedAt: entry.invitedAt?.toISOString() ?? null,
      inviteCode: entry.betaInvitation?.code ?? null,
    };
  }

  /** Most recent first, filtered by profile; `all` for the CSV export. */
  async waitlist(profile?: WaitlistProfile, all = false): Promise<AdminWaitlist> {
    const where = profile ? { profile } : {};
    const [rows, total] = await Promise.all([
      this.prisma.client.waitlistEntry.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: all ? WAITLIST_EXPORT_LIMIT : WAITLIST_LIMIT,
        include: { betaInvitation: { select: { code: true } } },
      }),
      this.prisma.client.waitlistEntry.count({ where }),
    ]);
    return { entries: rows.map((row) => this.entryView(row)), total };
  }

  /**
   * "Inviter": a one-use invitation code for this entry, without expiry, noted in the back-office
   * list of codes. Asked again, it gives the same code: the message can be copied twice.
   */
  async inviteFromWaitlist(actor: AdminActor, id: string): Promise<AdminWaitlistEntry> {
    for (let attempt = 0; ; attempt += 1) {
      try {
        const entry = await this.prisma.client.$transaction(async (tx) => {
          const found = await tx.waitlistEntry.findUnique({
            where: { id },
            include: { betaInvitation: { select: { code: true } } },
          });
          if (!found) return fail(HttpStatus.NOT_FOUND, 'waitlist_entry_not_found');
          if (found.betaInvitation) return found;
          const invitation = await tx.betaInvitation.create({
            data: {
              code: waitlistCode(),
              maxUses: 1,
              note: `Liste d'attente${found.firstName ? ` : ${found.firstName}` : ''}`.slice(
                0,
                200,
              ),
            },
          });
          // Claimed only if no other click gave a code in the meantime (else this one is undone).
          const claimed = await tx.waitlistEntry.updateMany({
            where: { id, betaInvitationId: null },
            data: { betaInvitationId: invitation.id, invitedAt: new Date() },
          });
          if (!claimed.count) throw new WaitlistRace();
          await tx.auditLog.create({
            data: {
              actorId: actor.userId,
              action: 'ADMIN_WAITLIST_INVITED',
              targetType: 'WaitlistEntry',
              targetId: id,
              metadata: { code: invitation.code, betaInvitationId: invitation.id },
              ip: actor.ip,
            },
          });
          return tx.waitlistEntry.findUniqueOrThrow({
            where: { id },
            include: { betaInvitation: { select: { code: true } } },
          });
        });
        return this.entryView(entry);
      } catch (error) {
        const collision = (error as { code?: string }).code === 'P2002';
        if (!(error instanceof WaitlistRace || collision) || attempt >= 3) throw error;
      }
    }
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

/** Another request gave this entry its code first: read it again. */
class WaitlistRace extends Error {}
