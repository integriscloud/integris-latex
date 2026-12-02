import { z } from 'zod';

/**
 * Identity of Integris Cloud on the legal pages (docs/spec.md, "décisions étape 15" and of 2
 * December 2026), read from the same configuration as the invoices (BILLING_*), and what is still
 * to be given (LEGAL_*). null while not configured: the page shows "à compléter" there.
 */
export const legalInfoSchema = z.object({
  companyName: z.string().nullable(),
  rccm: z.string().nullable(),
  ifu: z.string().nullable(),
  address: z.string().nullable(),
  email: z.string().nullable(),
  publicationDirector: z.string().nullable(),
  privacyContact: z.string().nullable(),
  hostingProvider: z.string().nullable(),
  retentionAccounts: z.string().nullable(),
  retentionLogs: z.string().nullable(),
  retentionBilling: z.string().nullable(),
  cilDeclaration: z.string().nullable(),
});
export type LegalInfo = z.infer<typeof legalInfoSchema>;

/** Values of the legal pages that make them final; any missing one keeps the "provisional" banner. */
export const LEGAL_PENDING_FIELDS = [
  'companyName',
  'address',
  'email',
  'publicationDirector',
  'privacyContact',
  'hostingProvider',
  'retentionAccounts',
  'retentionLogs',
  'retentionBilling',
  'cilDeclaration',
] as const satisfies readonly (keyof LegalInfo)[];

/** True while one value of LEGAL_PENDING_FIELDS is missing. */
export const legalIsProvisional = (info: LegalInfo | null): boolean =>
  !info || LEGAL_PENDING_FIELDS.some((field) => !info[field]);
