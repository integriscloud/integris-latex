import { z } from 'zod';
import { LOCALES } from './i18n.js';

// Closed beta (docs/spec.md, "Mise en production et bêta fermée (décisions étape 15)"):
// invitation codes managed in the back-office and problem reports sent from the app.

/** `closed`: an invitation code is needed to create an account, and the beta banner shows. */
export const BETA_MODES = ['off', 'closed'] as const;
export type BetaMode = (typeof BETA_MODES)[number];

/** Same shape as promo codes: letters, digits and hyphens, upper case. */
export const BETA_INVITE_CODE = /^[A-Z0-9-]{3,32}$/;

/** Longest message of a problem report. */
export const PROBLEM_REPORT_MAX_LENGTH = 2000;

export const PROBLEM_REPORT_STATUSES = ['NEW', 'HANDLED'] as const;

const id = z.string().min(1).max(64);
const date = z.iso.datetime();
const code = z
  .string()
  .trim()
  .transform((value) => value.toUpperCase())
  .pipe(z.string().regex(BETA_INVITE_CODE));
const maxUses = z.number().int().positive().max(1_000_000).nullable();
const note = z.string().trim().max(200);

/**
 * Path of the page a report comes from: the pathname only. Queries and fragments can carry tokens
 * (`#invite=`, `#join=`) and are cut by the browser before sending, and again here; the token of
 * a public link (`/fr/p/<token>`) is replaced as well.
 */
export function reportPath(value: string): string {
  const cut = value.search(/[?#]/);
  return (cut === -1 ? value : value.slice(0, cut))
    .replace(/^\/(fr|en)\/p\/[^/]+/, '/$1/p/…')
    .slice(0, 300);
}

// ───────────── Requests ─────────────

export const problemReportRequestSchema = z.object({
  path: z
    .string()
    .max(2048)
    .transform(reportPath)
    .pipe(z.string().regex(/^\/[^\s]*$/)),
  message: z.string().trim().min(1).max(PROBLEM_REPORT_MAX_LENGTH),
  locale: z.enum(LOCALES),
  // "390x844": CSS pixels of the window.
  viewport: z.string().regex(/^\d{1,5}x\d{1,5}$/),
});
export type ProblemReportRequest = z.infer<typeof problemReportRequestSchema>;

export const createBetaInvitationSchema = z.object({
  code,
  maxUses,
  validUntil: date.nullable(),
  note: note.default(''),
});

export const updateBetaInvitationSchema = z
  .object({
    maxUses: maxUses.optional(),
    validUntil: date.nullable().optional(),
    note: note.optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, { message: 'empty' });

export const updateProblemReportSchema = z
  .object({ status: z.enum(PROBLEM_REPORT_STATUSES) })
  .strict();

// ───────────── Responses ─────────────

export const adminBetaInvitationSchema = z.object({
  id,
  code: z.string(),
  maxUses: z.number().int().nullable(),
  useCount: z.number().int().nonnegative(),
  validUntil: date.nullable(),
  isActive: z.boolean(),
  note: z.string(),
  createdAt: date,
});
export type AdminBetaInvitation = z.infer<typeof adminBetaInvitationSchema>;
export const adminBetaInvitationListSchema = z.array(adminBetaInvitationSchema);

export const adminProblemReportSchema = z.object({
  id,
  user: z.object({ id, displayName: z.string(), phone: z.string().nullable() }),
  path: z.string(),
  userAgent: z.string(),
  locale: z.enum(LOCALES),
  viewport: z.string(),
  message: z.string(),
  status: z.enum(PROBLEM_REPORT_STATUSES),
  handledAt: date.nullable(),
  createdAt: date,
});
export type AdminProblemReport = z.infer<typeof adminProblemReportSchema>;
export const adminProblemReportListSchema = z.array(adminProblemReportSchema);
