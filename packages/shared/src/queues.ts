/** BullMQ queue of the compilations; the worker's Redis ACL user reaches it and WIZARD_PREVIEW_QUEUE. */
export const COMPILE_QUEUE = 'compile';

/**
 * SMS and e-mails of the notifications: Redis user `api` only, never granted to the `worker` ACL
 * user of the compile servers.
 */
export const NOTIFICATIONS_QUEUE = 'notifications';

/**
 * On-demand previews of the wizard v2 (docs/spec.md, "Lot Perfectionnement V1", point 3 bis): a
 * queue of its own, so they never wait behind nor delay the compilations; the worker's Redis ACL
 * user reaches it too.
 */
export const WIZARD_PREVIEW_QUEUE = 'wizard-preview';
