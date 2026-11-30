/** MinIO bucket holding public and organization template ZIPs (API access only). */
export const TEMPLATES_BUCKET = 'templates';

/** Private MinIO bucket holding project files, outside any web root (API access only). */
export const PROJECTS_BUCKET = 'projects';

/**
 * Private MinIO bucket of the operations (step 15): the nightly backup of the data server writes
 * its result there (`BACKUP_STATUS_KEY`), the API only reads that object for the monitoring.
 */
export const OPS_BUCKET = 'ops';
export const BACKUP_STATUS_KEY = 'backup-status.json';
/** A backup older than this is reported as missing (daily backups, a few hours of margin). */
export const BACKUP_MAX_AGE_HOURS = 26;

/** Object key of a public template ZIP. */
export function publicTemplateKey(slug: string): string {
  return `public/${slug}.zip`;
}

/**
 * Object key of the common library of assembled templates (profiles, conforming covers, domains,
 * texts), written by the seed and read by the API when it creates a project from the wizard's
 * choices (docs/spec.md, "Lot Perfectionnement V1", point 7).
 */
export const TEMPLATE_LIBRARY_KEY = 'library/commun.zip';

/** Object key of an official template ZIP of an organization (docs/spec.md, "Modèles"). */
export function orgTemplateKey(organizationId: string, templateId: string): string {
  return `org/${organizationId}/${templateId}.zip`;
}

/**
 * Separate private MinIO bucket of the frozen exam subjects (docs/spec.md, "Devoirs et
 * secrétariat"): the API key only, never a public or long-lived URL, no right for workers.
 */
export const EXAM_PAPERS_BUCKET = 'exam-papers';

/** Object key of the frozen subject PDF of a print request. */
export function examSubjectKey(organizationId: string, printRequestId: string): string {
  return `${organizationId}/${printRequestId}.pdf`;
}

/**
 * Prefix of every object of a project. Objects are keyed by a random id, never by the file path,
 * so renaming or moving a file never touches the storage; purging a project deletes the prefix.
 */
export function projectStoragePrefix(projectId: string): string {
  return `${projectId}/`;
}

/**
 * File extensions accepted in a project (docs/spec.md, "Projets"; `.jpeg` added on 2026-11-18 as
 * the same format as `.jpg`). Compared without case: `figure.PNG` is accepted.
 */
export const ALLOWED_PROJECT_EXTENSIONS = [
  '.tex',
  '.bib',
  '.sty',
  '.cls',
  '.txt',
  '.md',
  '.png',
  '.jpg',
  '.jpeg',
  '.pdf',
  '.eps',
] as const;
export type ProjectExtension = (typeof ALLOWED_PROJECT_EXTENSIONS)[number];

/** Extensions stored as UTF-8 text, editable in the editor. The others are binary files. */
export const TEXT_PROJECT_EXTENSIONS: readonly ProjectExtension[] = [
  '.tex',
  '.bib',
  '.sty',
  '.cls',
  '.txt',
  '.md',
];

/** Maximum size of one project file: 10 MB. */
export const MAX_PROJECT_FILE_BYTES = 10 * 1024 * 1024;

/** Lower-case extension of a file name or path (with the dot), or null when there is none. */
export function extensionOf(path: string): string | null {
  const name = path.slice(path.lastIndexOf('/') + 1);
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot).toLowerCase() : null;
}

/** The accepted extension of a path, or null when the extension is not allowed. */
export function allowedExtensionOf(path: string): ProjectExtension | null {
  const extension = extensionOf(path);
  return (ALLOWED_PROJECT_EXTENSIONS as readonly string[]).includes(extension ?? '')
    ? (extension as ProjectExtension)
    : null;
}

export function isTextExtension(extension: ProjectExtension): boolean {
  return TEXT_PROJECT_EXTENSIONS.includes(extension);
}

/** Private MinIO bucket holding receipt PDFs (API access only; receipts are sent by e-mail). */
export const RECEIPTS_BUCKET = 'receipts';

/** Object key of a receipt PDF, by its sequential number. */
export function receiptKey(number: number): string {
  return `${String(number).padStart(6, '0')}.pdf`;
}
