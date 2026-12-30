import { readFileSync } from 'node:fs';

/** The official logo with the product name (assets/brand), sent inline with each e-mail. */
export const MAIL_LOGO = {
  cid: 'logo@integris-latex',
  filename: 'integris-latex.png',
  content: readFileSync(new URL('../../assets/brand/mail-logo.png', import.meta.url)),
  /** Shown size in CSS pixels (the file is twice as large, for sharp screens). */
  width: 190,
  height: 40,
};

const escape = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Escapes a line of the text version and turns its web addresses into links. */
const linkify = (line: string) =>
  line
    .split(/(https?:\/\/\S+)/)
    .map((part, index) =>
      index % 2 === 1
        ? `<a href="${escape(part)}" style="color:#1B4D36">${escape(part)}</a>`
        : escape(part),
    )
    .join('');

/**
 * HTML version of an e-mail: the logo on top, then the text version unchanged (paragraphs and
 * line breaks kept, addresses clickable). Inline styles and fixed colours, as mail clients need;
 * the brand green of the logo.
 */
export function mailHtml(text: string): string {
  const body = text
    .split(/\n{2,}/)
    .map(
      (paragraph) =>
        `<p style="margin:0 0 16px">${paragraph.split('\n').map(linkify).join('<br>')}</p>`,
    )
    .join('');
  return (
    '<!doctype html><html><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1"></head>' +
    '<body style="margin:0;padding:0;background:#F6F5F1">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F6F5F1">' +
    '<tr><td align="center" style="padding:24px 12px">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#FFFFFF;border-radius:12px">' +
    `<tr><td style="padding:24px 28px 8px"><img src="cid:${MAIL_LOGO.cid}" width="${MAIL_LOGO.width}" height="${MAIL_LOGO.height}" alt="Integris LaTeX" style="display:block;border:0"></td></tr>` +
    '<tr><td style="padding:16px 28px 12px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:22px;color:#1C2420">' +
    body +
    '</td></tr></table></td></tr></table></body></html>'
  );
}
