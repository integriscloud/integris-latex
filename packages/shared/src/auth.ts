import { parsePhoneNumberFromString } from 'libphonenumber-js/min';
import { z } from 'zod';
import { BETA_INVITE_CODE, BETA_MODES } from './beta-constants.js';
import { LOCALES } from './i18n.js';
import { AUTH_ERROR_CODES } from './error-codes.js';

/** Name of the session cookie. The `__Host-` prefix forces Secure, Path=/ and no Domain. */
export const SESSION_COOKIE = '__Host-session';

/** Id of the personal space; organization spaces use the organization id. */
export const PERSONAL_SPACE_ID = 'personal';

export const authErrorSchema = z.object({
  code: z.enum(AUTH_ERROR_CODES),
  // Seconds before the action can be retried (rate_limited, locked).
  retryAfter: z.number().int().nonnegative().optional(),
});
export type AuthError = z.infer<typeof authErrorSchema>;

/**
 * Normalize a phone number typed by a user to E.164 (`+22670123456`). `dialCode` is the country
 * calling code chosen in the UI; a number typed with its own `+` prefix keeps that prefix.
 * Returns null when the number is not valid.
 */
export function normalizePhone(input: string, dialCode?: string): string | null {
  const cleaned = input.replace(/[\s.\-()]/g, '');
  const withPrefix = cleaned.startsWith('+')
    ? cleaned
    : cleaned.startsWith('00')
      ? `+${cleaned.slice(2)}`
      : dialCode
        ? `+${dialCode}${cleaned}`
        : cleaned;
  const parsed = parsePhoneNumberFromString(withPrefix);
  if (!parsed?.isValid()) return null;
  return parsed.number;
}

/**
 * Readable international form of an E.164 number, e.g. "+226 70 12 34 56", for display only
 * (numbers are stored in E.164). Digits are grouped by pairs when the metadata leaves a longer
 * block (Côte d'Ivoire: "07 08 09 1011" → "07 08 09 10 11").
 */
export function formatPhone(e164: string): string {
  const parsed = parsePhoneNumberFromString(e164);
  if (!parsed) return e164;
  const prefix = `+${parsed.countryCallingCode}`;
  const national = parsed.formatInternational().slice(prefix.length).trim();
  if (!/\d{4,}/.test(national)) return `${prefix} ${national}`;
  const digits = String(parsed.nationalNumber);
  const head = digits.length % 2 === 1 ? 3 : 2;
  const pairs = digits.slice(head).match(/\d{2}/g) ?? [];
  return [prefix, digits.slice(0, head), ...pairs].join(' ');
}

/** Country calling code of an E.164 number, e.g. "226". */
export function dialCodeOf(e164: string): string | null {
  return parsePhoneNumberFromString(e164)?.countryCallingCode ?? null;
}

const phone = z.string().trim().min(4).max(32);
const dialCode = z.string().regex(/^\d{1,4}$/);
const code = z.string().regex(/^\d{4,8}$/);
const email = z.string().trim().toLowerCase().pipe(z.email().max(254));
// The strength rules (length, common passwords) are checked by the API to return precise errors.
const password = z.string().min(1).max(256);
const token = z.string().regex(/^[A-Za-z0-9_-]{20,128}$/);
// Base64 JSON payload produced by the ALTCHA solver.
const captcha = z.string().max(4096).optional();
const name = z.string().trim().min(1).max(60);
// Closed beta invitation code, typed in any case (step 15). Only read while BETA_MODE=closed.
const inviteCode = z
  .string()
  .trim()
  .transform((value) => value.toUpperCase())
  .pipe(z.string().regex(BETA_INVITE_CODE))
  .optional();

/** Purposes of a code requested through POST /auth/otp. */
export const OTP_PURPOSES = ['signup', 'login'] as const;
/** `reauth` codes confirm the identity of a signed-in user before a sensitive change. */
export type OtpPurpose = (typeof OTP_PURPOSES)[number] | 'reauth' | 'admin_reauth';

/**
 * Actions protected by the CAPTCHA. A challenge is signed for one action and one target (phone
 * number, e-mail address or signed-in user) and is refused for any other.
 */
export const CAPTCHA_ACTIONS = [
  'otp',
  'signup',
  'login_otp',
  'login_password',
  'password_forgot',
  'reauth_otp',
  'reauth',
] as const;
export type CaptchaAction = (typeof CAPTCHA_ACTIONS)[number];

export const otpRequestSchema = z.object({
  phone,
  dialCode,
  purpose: z.enum(OTP_PURPOSES),
  locale: z.enum(LOCALES),
  captcha,
  // Signup codes are only sent for a valid invitation code in a closed beta.
  inviteCode,
});
export type OtpRequest = z.infer<typeof otpRequestSchema>;

export const otpRequestResponseSchema = z.object({
  // Seconds before a new code can be requested.
  resendAfter: z.number().int().nonnegative(),
});

export const signupSchema = z.object({
  phone,
  dialCode,
  code,
  firstName: name,
  lastName: name,
  email: z.union([email, z.literal('')]).optional(),
  acceptTerms: z.literal(true),
  locale: z.enum(LOCALES),
  captcha,
  inviteCode,
  // The Google identity met on the way (its token is in a cookie of this browser): linked to the
  // new account.
  google: z.boolean().optional(),
});
export type SignupRequest = z.infer<typeof signupSchema>;

export const otpLoginSchema = z.object({ phone, dialCode, code, captcha });
export type OtpLoginRequest = z.infer<typeof otpLoginSchema>;

export const passwordLoginSchema = z.object({ email, password, captcha });
export type PasswordLoginRequest = z.infer<typeof passwordLoginSchema>;

export const selectSpaceSchema = z.object({ spaceId: z.string().min(1).max(64) });

export const emailChangeSchema = z.object({ email, locale: z.enum(LOCALES) });

export const tokenSchema = z.object({ token });

// Needs a recent confirmation by SMS code (reauthentication) instead of the current password.
export const passwordChangeSchema = z.object({ newPassword: password });

export const reauthRequestSchema = z.object({ locale: z.enum(LOCALES), captcha });

export const reauthVerifySchema = z.object({ code, captcha });

export const reauthResponseSchema = z.object({
  // Unix seconds until which e-mail and password changes are allowed.
  reauthUntil: z.number().int(),
});

export const captchaChallengeRequestSchema = z.object({
  action: z.enum(CAPTCHA_ACTIONS),
  phone: phone.optional(),
  dialCode: dialCode.optional(),
  email: email.optional(),
});
export type CaptchaChallengeRequest = z.infer<typeof captchaChallengeRequestSchema>;

export const passwordForgotSchema = z.object({ email, locale: z.enum(LOCALES), captcha });

export const passwordResetSchema = z.object({ token, newPassword: password });

export const spaceSchema = z.object({
  id: z.string(),
  kind: z.enum(['personal', 'organization']),
  organizationName: z.string().nullable(),
  organizationType: z.enum(['TEAM', 'BUSINESS']).nullable(),
  role: z.enum(['OWNER', 'ADMIN', 'MEMBER']).nullable(),
  memberKind: z.enum(['TEACHER', 'STUDENT', 'SECRETARY', 'OTHER']).nullable(),
});
export type Space = z.infer<typeof spaceSchema>;

/** Themes of the editor's code: light, dark, and a contrasted one (black on white). */
export const EDITOR_THEMES = ['light', 'dark', 'contrast'] as const;
export type EditorTheme = (typeof EDITOR_THEMES)[number];
/** Themes of the PDF viewer: as printed, or dark (colors inverted, for the eyes at night). */
export const PDF_THEMES = ['light', 'dark'] as const;
export type PdfTheme = (typeof PDF_THEMES)[number];
/** Font sizes of the editor's code, in CSS pixels. */
export const EDITOR_FONT_SIZES = [12, 13, 14, 16, 18, 20, 22] as const;

/** Settings of a user, kept on the account (every device). */
export const userPreferencesSchema = z.object({
  /** Browser spell checker in the editor's code; comments and form fields always keep it. */
  editorSpellcheck: z.boolean(),
  editorTheme: z.enum(EDITOR_THEMES),
  editorFontSize: z
    .number()
    .int()
    .refine((size) => (EDITOR_FONT_SIZES as readonly number[]).includes(size)),
  /** Long lines wrapped at the width of the pane (on), or scrolled sideways (off). */
  editorWrap: z.boolean(),
  pdfTheme: z.enum(PDF_THEMES),
});
export type UserPreferences = z.infer<typeof userPreferencesSchema>;

/** Changed preferences only. */
export const updatePreferencesSchema = userPreferencesSchema
  .partial()
  .strict()
  .refine((value) => Object.keys(value).length > 0, { message: 'empty' });

export const sessionUserSchema = z.object({
  id: z.string(),
  displayName: z.string(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  pendingEmail: z.string().nullable(),
  hasPassword: z.boolean(),
  locale: z.enum(LOCALES),
  preferences: userPreferencesSchema,
  // Shows the back-office link (the back-office checks the role itself on every request).
  superAdmin: z.boolean(),
  // The Google account linked to this one (its address when Google gave it), or null.
  google: z.object({ email: z.string().nullable(), linkedAt: z.string() }).nullable(),
});
export type SessionUser = z.infer<typeof sessionUserSchema>;

export const meResponseSchema = z.object({
  user: sessionUserSchema,
  spaces: z.array(spaceSchema),
  // null until the user picks a space (several spaces) or when the chosen one was revoked.
  currentSpaceId: z.string().nullable(),
  // Unix seconds until which this session may change the e-mail or the password, or null.
  reauthUntil: z.number().int().nullable(),
});
export type MeResponse = z.infer<typeof meResponseSchema>;

/**
 * Answer of POST /auth/signup: the session, and whether the number already had an account (its
 * owner is then signed in to it unchanged, and the page says so instead of "account created").
 */
export const signupResponseSchema = meResponseSchema.extend({
  existingAccount: z.boolean(),
  /** End of the welcome offer of the closed beta given with the new account (lot 1), if any. */
  welcomeOfferEndsAt: z.string().datetime().nullable(),
});
export type SignupResponse = z.infer<typeof signupResponseSchema>;

export const authConfigSchema = z.object({
  allowedDialCodes: z.array(z.string()),
  otpLength: z.number().int(),
  otpResendSeconds: z.number().int(),
  passwordMinLength: z.number().int(),
  // Closed beta: invitation code on the signup form, beta banner on every page (step 15).
  betaMode: z.enum(BETA_MODES),
  // Sign-in and sign-up with Google: only when the server has its client (GOOGLE_CLIENT_ID).
  google: z.boolean(),
});
export type AuthConfig = z.infer<typeof authConfigSchema>;

/** Where a sign-in or sign-up with Google starts (GET /auth/google/start). */
export const GOOGLE_INTENTS = ['login', 'signup'] as const;
export type GoogleIntent = (typeof GOOGLE_INTENTS)[number];

/**
 * What the browser is told after the return from Google, in the fragment of the page it lands on
 * (`#google=…`): signed in elsewhere is a plain redirection.
 */
export const GOOGLE_OUTCOMES = [
  'signup', // a Google sign-up to complete (number, code, invitation)
  'no_account', // signed in with Google, no account linked (closed beta, address not verified)
  'email_exists', // signed in with Google: another account uses its address, without Google
  'linked', // linked from "Mon compte"
  'already_linked', // that Google account is linked to another account
  'cancelled', // refused or closed at Google
  'failed', // anything else (expired, invalid answer)
] as const;
export type GoogleOutcome = (typeof GOOGLE_OUTCOMES)[number];

/** The Google identity of a sign-up to complete (GET /auth/google/pending). */
export const googlePendingSchema = z.object({
  email: z.string().nullable(),
  firstName: z.string(),
  lastName: z.string(),
});
export type GooglePending = z.infer<typeof googlePendingSchema>;

/** POST /auth/google/link: the language of the pages Google sends back to. */
export const googleLinkSchema = z.object({ locale: z.enum(LOCALES) });
