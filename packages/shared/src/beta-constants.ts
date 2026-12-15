// Closed beta (docs/spec.md, "Mise en production et bêta fermée (décisions étape 15)"):
// invitation codes managed in the back-office and problem reports sent from the app.

/** `closed`: an invitation code is needed to create an account, and the beta banner shows. */
export const BETA_MODES = ['off', 'closed'] as const;
export type BetaMode = (typeof BETA_MODES)[number];

/** Same shape as promo codes: letters, digits and hyphens, upper case. */
export const BETA_INVITE_CODE = /^[A-Z0-9-]{3,32}$/;

/** Profiles of the waiting list ("Demander un accès"). */
export const WAITLIST_PROFILES = ['STUDENT', 'TEACHER', 'RESEARCHER', 'INSTITUTION'] as const;
export type WaitlistProfile = (typeof WAITLIST_PROFILES)[number];
export const WAITLIST_FIRST_NAME_MAX = 60;
export const WAITLIST_INSTITUTION_MAX = 120;

/** Longest message of a problem report. */
export const PROBLEM_REPORT_MAX_LENGTH = 2000;

export const PROBLEM_REPORT_STATUSES = ['NEW', 'HANDLED'] as const;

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
