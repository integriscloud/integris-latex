import type { Prisma } from '@integris/db';

/** A Google account as its ID token proved it: its subject, never the address alone. */
export interface GoogleIdentity {
  sub: string;
  email: string | null;
}

/**
 * Audit entries of the Google sign-in (link, unlink, sign-in). Without actor (the account they
 * concern is the target), as the other entries an account writes about itself, so that a deleted
 * account leaves its journal behind.
 */
export async function googleAudit(
  db: Pick<Prisma.TransactionClient, 'auditLog'>,
  action: 'GOOGLE_LINKED' | 'GOOGLE_UNLINKED' | 'GOOGLE_SIGNED_IN',
  userId: string,
  ip: string,
  metadata: Prisma.InputJsonObject,
): Promise<void> {
  await db.auditLog.create({
    data: { action, targetType: 'User', targetId: userId, metadata, ip },
  });
}
