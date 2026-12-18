// Error codes of the API, one list per module, without any schema: the browser code of every
// page reads them (translations of the errors) without carrying zod or libphonenumber.

export const ADMIN_ERROR_CODES = [
  // Not a super-administrator (the back-office answers as if it did not exist).
  'admin_not_found',
  // A sensitive action needs a recent SMS code (ADMIN_REAUTH_SECONDS).
  'admin_reauth_required',
  'plan_terms_invalid',
  'user_not_found',
  'organization_not_found',
  'credit_insufficient',
  // A credited duplicate is marked refunded only by a refund that covers it.
  'refund_below_payment',
  'promo_not_found',
  'promo_code_taken',
  // Percentage and plans of a code no longer change after its first use.
  'promo_locked',
  'promo_max_below_used',
  'business_trial_used',
  'business_trial_not_found',
  'business_trial_limit',
  'business_only',
  'trial_seats_invalid',
  // Closed beta (step 15).
  'beta_invitation_not_found',
  'beta_invitation_code_taken',
  'beta_invitation_max_below_used',
  'problem_report_not_found',
  'waitlist_entry_not_found',
] as const;

/** Error codes returned by /api/auth endpoints in `{ code }`. The web app translates each one. */
export const AUTH_ERROR_CODES = [
  'invalid_request',
  'forbidden_origin',
  'unauthenticated',
  'captcha_required',
  'captcha_invalid',
  'rate_limited',
  'locked',
  'invalid_phone',
  'country_not_allowed',
  'invalid_code',
  'code_expired',
  'too_many_attempts',
  'no_account',
  'account_disabled',
  'invalid_credentials',
  'weak_password',
  'common_password',
  'email_required',
  'email_taken',
  'invalid_token',
  'space_not_allowed',
  'reauth_required',
  'no_phone',
  'sms_unavailable',
  // Closed beta (step 15): creating an account needs a valid invitation code.
  'invite_required',
  'invite_invalid',
  'invite_expired',
  'invite_exhausted',
  'invite_rate_limited',
  // Google (OpenID Connect): the account answered by Google is already linked to another
  // account, the Google sign-up of this browser has expired, the sign-up has no Google identity.
  'google_already_linked',
  'google_expired',
  'google_unavailable',
] as const;

export type AuthErrorCode = (typeof AUTH_ERROR_CODES)[number];

/** Error codes of the sharing, invitation, public link and comment endpoints. */
export const SHARING_ERROR_CODES = [
  'collaborator_limit',
  // The Editor role on a project read-only beyond the plan's limits.
  'read_only_editor',
  'already_member',
  'already_invited',
  'cannot_invite_self',
  'invalid_contact',
  'invitation_invalid',
  'invitation_other_account',
  'link_exists',
  'link_invalid',
  'suggestion_decided',
  'file_missing',
] as const;

export type SharingErrorCode = (typeof SHARING_ERROR_CODES)[number];

export const BILLING_ERROR_CODES = [
  'plan_unavailable',
  'invalid_seats',
  'organization_required',
  'already_subscribed',
  'not_an_upgrade',
  'subscription_not_found',
  'renewal_pending',
  'subscription_paused',
  'trial_unavailable',
  'promo_invalid',
  'promo_not_applicable',
  'promo_already_used',
  'seats_in_use',
  'payment_not_found',
  'payment_unavailable',
] as const;

export const EXAM_ERROR_CODES = [
  // Creating an exam paper or sending it needs an active teacher of a live BUSINESS.
  'exam_teacher_only',
  // Not an exam paper, or an action refused on exam papers (public link, submission, ZIP...).
  'exam_paper_only',
  'exam_not_allowed',
  // Subject, answer key and marking scheme files cannot be renamed, moved or deleted.
  'exam_part_protected',
  // Dates: available before the exam, exam in the future.
  'exam_dates_invalid',
  // No secretariat serves the chosen class.
  'no_secretariat',
  // A send of this exam paper is still compiling.
  'exam_send_pending',
  // The print request is not in a status that allows the action.
  'print_status',
  // The subject cannot be opened before its availability date, by anyone.
  'print_locked',
  'print_not_found',
  // Co-editors: teachers of an organization of the owner only.
  'coeditor_invalid',
  // A secretariat member serves at least one group.
  'secretary_groups_required',
  // A group served by a secretariat or used by a print request cannot be deleted.
  'group_in_use',
  // Official template: ZIP without any accepted file.
  'template_empty',
  // Template ZIP without a main `.tex` file (with \documentclass) in each language variant.
  'template_no_main',
  // A template is published only once its preview is ready (docs/spec.md, "Lot Perfectionnement V1").
  'template_preview_not_ready',
  'template_not_found',
] as const;

export type ExamErrorCode = (typeof EXAM_ERROR_CODES)[number];

/** Error codes of the submission endpoints. */
export const SUBMISSION_ERROR_CODES = [
  // The action is not allowed in the current status of the submission.
  'submission_state',
  // A sending of this submission is being compiled.
  'submission_busy',
  // A reviewer is not a supervisor or reviewer of the project.
  'reviewer_invalid',
  'no_reviewer',
  // A chosen file is not in the project (or the list is empty).
  'files_invalid',
  // The version shown is no longer the last one (a new version was sent meanwhile).
  'version_changed',
  // A validated file cannot be put back: a folder now stands at its path.
  'validation_conflict',
  // The account (project owner) sent SUBMISSION_COMPILES_PER_HOUR sendings this hour.
  'submission_compile_limit',
] as const;

export type SubmissionErrorCode = (typeof SUBMISSION_ERROR_CODES)[number];

/** Error codes of the organization, invitation, import, group and supervision endpoints. */
export const ORG_ERROR_CODES = [
  'org_not_found',
  // The caller is a member but not the owner or an admin (or not the owner for owner-only actions).
  'org_forbidden',
  // BUSINESS only (admins, groups, import, join code, supervision).
  'business_only',
  // The organization's subscription is not live (expired after its grace): no new seat.
  'subscription_inactive',
  'no_free_seat',
  'already_org_member',
  'already_org_invited',
  'admin_limit',
  'cannot_remove_owner',
  'owner_cannot_leave',
  'member_not_found',
  'join_code_invalid',
  'join_pending',
  'group_not_found',
  'group_name_taken',
  'group_not_empty',
  'group_cycle',
  'csv_invalid',
  'csv_too_large',
  'import_not_found',
  'not_teacher',
  'not_student',
  'supervision_limit',
  'supervision_exists',
  'supervision_not_found',
  'end_date_past',
  // The owner and the admins never hold the secretariat profile (step 13 decisions).
  'secretary_admin',
] as const;

export type OrgErrorCode = (typeof ORG_ERROR_CODES)[number];

/** Error codes returned by the project, file and template endpoints in `{ code }`. */
export const PROJECT_ERROR_CODES = [
  'not_found',
  'forbidden',
  'read_only',
  'busy',
  'project_limit',
  'storage_limit',
  'invalid_path',
  'path_taken',
  'file_locked',
  'extension_not_allowed',
  'file_too_large',
  'type_mismatch',
  'invalid_encoding',
  'empty_file',
  'not_in_trash',
  'erase_blocked',
  'too_many_files',
  'archive_too_large',
  'archive_invalid',
  'archive_encrypted',
  'archive_unsafe',
  'archive_too_many_files',
  'archive_too_big_uncompressed',
  'archive_empty',
  'not_text',
  // Compilation (step 6).
  'compile_limit',
  'auto_compile_unavailable',
  'main_missing',
  'compile_unavailable',
  'no_output',
  // Project download (ZIP).
  'download_in_progress',
  'download_expired',
  // Read-only projects beyond the plan's limits (step 10).
  'not_read_only',
  'release_required',
  'invalid_release',
] as const;

export type ProjectErrorCode = (typeof PROJECT_ERROR_CODES)[number];

/** Errors of the wizard v2. */
export const WIZARD_ERROR_CODES = [
  /** The template is no CV of the wizard v2. */
  'not_a_cv',
  /** The common library of the templates is missing (seed not run). */
  'template_library_missing',
  /** A preview of the user is still being made (one at a time, WIZARD_PREVIEWS_IN_FLIGHT). */
  'preview_busy',
  /** The project's sources are too large for a preview. */
  'preview_unavailable',
  /** The project has no cv-donnees.tex the form can read. */
  'data_file_missing',
  /** cv-donnees.tex changed since the form read it: saving needs a confirmation. */
  'data_file_modified',
] as const;

/** Every `{ code }` the API can answer with. The web app translates each one. */
export const API_ERROR_CODES = [
  ...AUTH_ERROR_CODES,
  ...PROJECT_ERROR_CODES,
  ...SHARING_ERROR_CODES,
  ...SUBMISSION_ERROR_CODES,
  ...BILLING_ERROR_CODES,
  ...ORG_ERROR_CODES,
  ...EXAM_ERROR_CODES,
  ...ADMIN_ERROR_CODES,
  ...WIZARD_ERROR_CODES,
] as const;
export type ApiErrorCode = (typeof API_ERROR_CODES)[number];
