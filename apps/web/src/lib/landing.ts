import type { BetaMode, PublicPlan } from '@integris/shared';

/** Main button of the public pages (docs/spec.md, "Liste d'attente"). */
export type LandingAction = 'myProjects' | 'requestAccess' | 'start';

/**
 * Signed in: "Mes projets". Closed beta: "Demander un accès" (the waiting list), with "J'ai un
 * code d'invitation" beside it. Otherwise, or when the API cannot say: "Commencer gratuitement".
 */
export function landingAction(betaMode: BetaMode | null, signedIn: boolean): LandingAction {
  if (signedIn) return 'myProjects';
  return betaMode === 'closed' ? 'requestAccess' : 'start';
}

/**
 * The welcome offer is given with an invitation code (closed beta) while the STANDARD plan is
 * on sale: only then is it announced above the plans.
 */
export function welcomeOfferShown(betaMode: BetaMode | null, plans: PublicPlan[] | null): boolean {
  return betaMode === 'closed' && (plans ?? []).some((plan) => plan.code === 'STANDARD');
}

/**
 * Out of the closed beta, a new account gets no welcome offer but can start the STANDARD trial
 * from "Abonnement": its length (read from the plan) is announced where the offer was, or null.
 */
export function trialDaysShown(
  betaMode: BetaMode | null,
  plans: PublicPlan[] | null,
): number | null {
  if (betaMode !== 'off') return null;
  return (plans ?? []).find((plan) => plan.code === 'STANDARD')?.trialDays ?? null;
}

/** Host of a request header, or null when it is not a plain host name (and optional port). */
export function safeHost(value: string | null): string | null {
  return value && /^[a-z0-9.-]+(:\d{1,5})?$/i.test(value) ? value.toLowerCase() : null;
}
