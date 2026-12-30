import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';
import { ApiConfig } from '../config/api-config.js';
import { MAIL_LOGO, mailHtml } from './mail-html.js';
import type { Mail, MailSender } from './mail-sender.js';

/**
 * The SMTP server of Integris (MAIL_PROVIDER=smtp). TLS is required: implicit on port 465
 * (SMTP_SECURE=true); otherwise STARTTLS, which the server must offer (requireTLS: no message
 * ever leaves in clear). The server certificate is always verified, against SMTP_TLS_SERVERNAME
 * when set (SMTP_HOST given as an address), else against SMTP_HOST. Each e-mail goes as text and
 * as HTML with the logo inline (mail-html.ts).
 */
@Injectable()
export class SmtpMailSender implements MailSender, OnModuleDestroy {
  private readonly transport: Transporter;
  private readonly from: string | { name: string; address: string };

  constructor(config: ApiConfig) {
    const env = config.env;
    // An address and a display name (as on the platform of Integris Cloud), or one full sender.
    this.from = env.SMTP_FROM_NAME
      ? { name: env.SMTP_FROM_NAME, address: env.SMTP_FROM ?? '' }
      : (env.SMTP_FROM ?? '');
    this.transport = createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      requireTLS: !env.SMTP_SECURE,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD ?? '' } : undefined,
      tls: { rejectUnauthorized: true, servername: env.SMTP_TLS_SERVERNAME },
      connectionTimeout: 15_000,
      greetingTimeout: 15_000,
      socketTimeout: 30_000,
    });
  }

  async send(mail: Mail): Promise<void> {
    await this.transport.sendMail({
      from: this.from,
      to: mail.to,
      subject: mail.subject,
      text: mail.text,
      html: mailHtml(mail.text),
      attachments: [
        {
          filename: MAIL_LOGO.filename,
          contentType: 'image/png',
          content: MAIL_LOGO.content,
          cid: MAIL_LOGO.cid,
          contentDisposition: 'inline' as const,
        },
        ...(mail.attachments ?? []).map((file) => ({
          filename: file.filename,
          contentType: file.contentType,
          content: Buffer.from(file.content),
        })),
      ],
    });
  }

  onModuleDestroy(): void {
    this.transport.close();
  }
}
