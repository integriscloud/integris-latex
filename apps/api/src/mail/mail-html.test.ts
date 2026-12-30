import { describe, expect, it } from 'vitest';
import { MAIL_LOGO, mailHtml } from './mail-html.js';

describe('mailHtml', () => {
  it('puts the inline logo on top of the text, paragraphs and line breaks kept', () => {
    const html = mailHtml('Bonjour Awa,\n\nVotre code : 123456\nIl expire dans 10 minutes.');
    expect(html).toContain(`<img src="cid:${MAIL_LOGO.cid}"`);
    expect(html).toContain('alt="Integris LaTeX"');
    expect(html.indexOf('cid:')).toBeLessThan(html.indexOf('Bonjour'));
    expect(html).toContain('<p style="margin:0 0 16px">Bonjour Awa,</p>');
    expect(html).toContain('Votre code : 123456<br>Il expire dans 10 minutes.');
  });

  it('escapes the text and makes its addresses clickable', () => {
    const html = mailHtml('<b>Nom</b> & co\nhttps://latex.integriscloud.com/fr/verify?t=a&b=1');
    expect(html).toContain('&lt;b&gt;Nom&lt;/b&gt; &amp; co');
    expect(html).not.toContain('<b>');
    expect(html).toContain(
      '<a href="https://latex.integriscloud.com/fr/verify?t=a&amp;b=1" style="color:#1B4D36">',
    );
  });

  it('ships a logo twice the size shown', () => {
    expect(MAIL_LOGO.content.readUInt32BE(16)).toBe(MAIL_LOGO.width * 2);
    expect(MAIL_LOGO.content.readUInt32BE(20)).toBe(MAIL_LOGO.height * 2);
  });
});
