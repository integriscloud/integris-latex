import type { BetaInvitation, Membership, Organization, User } from '@integris/db';
import { randomUUID } from 'node:crypto';

type UserWhere = { id?: string; phone?: string; email?: string; googleSub?: string };

/**
 * In-memory stand-in for the Prisma calls made by the auth module, so tests never write to the
 * shared development database.
 */
export class FakePrisma {
  users: User[] = [];
  memberships: (Membership & { organization: Organization })[] = [];
  betaInvitations: BetaInvitation[] = [];
  // Welcome offer of the closed beta (lot 1): the STANDARD plan, the subscriptions and the audit
  // entries written with a new account.
  plans = [{ id: 'plan-standard', code: 'STANDARD', isActive: true }];
  subscriptions: (Record<string, unknown> & { id: string })[] = [];
  auditLogs: Record<string, unknown>[] = [];

  addBetaInvitation(data: Partial<BetaInvitation> & { code: string }): BetaInvitation {
    const invitation: BetaInvitation = {
      id: randomUUID(),
      maxUses: null,
      useCount: 0,
      validUntil: null,
      isActive: true,
      note: '',
      createdAt: new Date(),
      ...data,
    };
    this.betaInvitations.push(invitation);
    return invitation;
  }

  private invitation(code: string | undefined): BetaInvitation | null {
    return this.betaInvitations.find((invitation) => invitation.code === code) ?? null;
  }

  private find(where: UserWhere): User | null {
    return (
      this.users.find(
        (user) =>
          (where.id === undefined || user.id === where.id) &&
          (where.phone === undefined || user.phone === where.phone) &&
          (where.email === undefined || user.email === where.email) &&
          (where.googleSub === undefined || user.googleSub === where.googleSub),
      ) ?? null
    );
  }

  private unique(data: Partial<User>, id?: string): void {
    for (const field of ['phone', 'email', 'googleSub'] as const) {
      const value = data[field];
      if (value && this.users.some((user) => user[field] === value && user.id !== id)) {
        throw Object.assign(new Error('Unique constraint'), { code: 'P2002' });
      }
    }
  }

  addUser(data: Partial<User>): User {
    const user: User = {
      id: randomUUID(),
      phone: null,
      phoneVerifiedAt: null,
      email: null,
      emailVerifiedAt: null,
      passwordHash: null,
      displayName: 'Test User',
      locale: 'fr',
      editorSpellcheck: false,
      editorTheme: 'light',
      editorFontSize: 14,
      editorWrap: true,
      pdfTheme: 'light',
      lastSpace: null,
      trialUsedAt: null,
      businessTrialUsedAt: null,
      emailNotifications: [],
      isSuperAdmin: false,
      betaInvitationId: null,
      googleSub: null,
      googleEmail: null,
      googleLinkedAt: null,
      disabledAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      ...data,
    };
    this.users.push(user);
    return user;
  }

  readonly client = {
    // Calls run one after the other: a transaction is the client itself.
    $transaction: async <T>(fn: (tx: unknown) => Promise<T>): Promise<T> => fn(this.client),
    betaInvitation: {
      fields: { maxUses: 'maxUses' },
      findUnique: async ({ where }: { where: { code: string } }) => this.invitation(where.code),
      findUniqueOrThrow: async ({ where }: { where: { code: string } }) => {
        const invitation = this.invitation(where.code);
        if (!invitation) throw new Error('Not found');
        return invitation;
      },
      // Only the shape used by BetaInvitationsService.consume: active, unexpired, below ceiling.
      updateMany: async ({ where }: { where: { code: string } }) => {
        const invitation = this.invitation(where.code);
        const usable =
          invitation?.isActive &&
          (!invitation.validUntil || invitation.validUntil > new Date()) &&
          (invitation.maxUses === null || invitation.useCount < invitation.maxUses);
        if (!invitation || !usable) return { count: 0 };
        invitation.useCount += 1;
        return { count: 1 };
      },
    },
    user: {
      findUnique: async ({ where }: { where: UserWhere }) => this.find(where),
      findUniqueOrThrow: async ({ where }: { where: UserWhere }) => {
        const user = this.find(where);
        if (!user) throw new Error('Not found');
        return user;
      },
      create: async ({ data }: { data: Partial<User> }) => {
        this.unique(data);
        return this.addUser(data);
      },
      update: async ({ where, data }: { where: { id: string }; data: Partial<User> }) => {
        const user = this.find(where);
        if (!user) throw new Error('Not found');
        this.unique(data, user.id);
        Object.assign(user, data);
        return user;
      },
    },
    plan: {
      findUnique: async ({ where }: { where: { code: string } }) =>
        this.plans.find((plan) => plan.code === where.code) ?? null,
    },
    planRevision: {
      findFirst: async () => null,
    },
    subscription: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const subscription = { id: randomUUID(), ...data };
        this.subscriptions.push(subscription);
        return subscription;
      },
    },
    auditLog: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        this.auditLogs.push(data);
        return data;
      },
    },
    membership: {
      findMany: async ({ where }: { where: { userId: string; status: string } }) =>
        this.memberships.filter(
          (membership) => membership.userId === where.userId && membership.status === where.status,
        ),
    },
  };
}
