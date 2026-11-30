import { z } from 'zod';

/**
 * Identity of Integris Cloud on the legal pages (docs/spec.md, "décisions étape 15"), read from
 * the same configuration as the receipts (BILLING_*). null while not configured (development).
 */
export const legalInfoSchema = z.object({
  companyName: z.string().nullable(),
  rccm: z.string().nullable(),
  ifu: z.string().nullable(),
  address: z.string().nullable(),
  email: z.string().nullable(),
});
export type LegalInfo = z.infer<typeof legalInfoSchema>;
