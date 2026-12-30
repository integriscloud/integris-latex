import type { Locale, Payment, Prisma, Receipt } from '@integris/db';
import { invoiceNumber, RECEIPTS_BUCKET, receiptKey, vatOf } from '@integris/shared';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { readFileSync } from 'node:fs';
import PDFDocument from 'pdfkit';
import { ApiConfig } from '../config/api-config.js';
import { MAIL_SENDER, type MailSender } from '../mail/mail-sender.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { StorageService } from '../storage/storage.service.js';
import {
  formatDate,
  formatPercent,
  formatXof,
  receiptLabels,
  receiptMail,
} from './billing-messages.js';

/** Price lines of a payment (`Payment.breakdown`). */
export interface Breakdown {
  base: number;
  volumeDiscount: number;
  promo: number;
  promoCode: string | null;
  promoPercent: number | null;
  prorationCredit: number;
  subtotal: number;
  prorationSurplus: number;
  creditUsed: number;
  minimumTopUp: number;
  total: number;
  minAmount: number;
  periodStart: string;
  periodEnd: string;
  /** VAT rate when the payment was created (VAT_RATE_PERCENT); absent before it existed (0). */
  vatRatePercent?: number;
}

/** Who paid, as printed on the invoice (`Receipt.billedTo`). The city is printed when known. */
export interface BilledTo {
  name: string;
  email: string | null;
  organization: string | null;
  ifu: string | null;
  city?: string | null;
}

const FONT = readFileSync(new URL('../../assets/fonts/PlusJakartaSans.ttf', import.meta.url));

/** The official logo as vector shapes (assets/brand/README.md), drawn at the top of the invoice. */
interface LogoShape {
  d: string;
  fill?: string;
  gradient?: { x1: number; y1: number; x2: number; y2: number; from: string; to: string };
}
const LOGO = JSON.parse(
  readFileSync(new URL('../../assets/brand/receipt-logo.json', import.meta.url), 'utf8'),
) as { width: number; height: number; shapes: LogoShape[] };
/** Height of the logo on the page, in points. */
const LOGO_HEIGHT = 34;

type ReceiptWithPayment = Receipt & {
  payment: Payment & { subscription: { plan: { nameFr: string; nameEn: string } } | null };
};

/**
 * Receipts: one per payment (0 FCFA and credited duplicates included), numbered without gaps,
 * rendered as a paid invoice in PDF and sent by e-mail only (docs/spec.md, "Reçus"). Layout of the
 * invoices of the platform of Integris Cloud (decision of 2 December 2026): issuer, number
 * INV-AAAAMM-XXXXXX, issue and due dates, "Facturé à", payment method, a Description / Qté / Prix
 * unitaire / Montant table, then subtotal excl. tax, VAT (shown even at 0 %) and total incl. tax.
 */
@Injectable()
export class ReceiptsService {
  private readonly logger = new Logger(ReceiptsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly config: ApiConfig,
    @Inject(MAIL_SENDER) private readonly mail: MailSender,
  ) {}

  /**
   * Gives the payment its receipt, inside the transaction that settles it: the number comes from
   * a counter row incremented in that transaction, so a rolled back payment leaves no gap.
   */
  static async issue(
    tx: Prisma.TransactionClient,
    payment: Payment,
    billedTo: BilledTo,
  ): Promise<Receipt> {
    const counter = await tx.billingCounter.update({
      where: { id: 'receipt' },
      data: { value: { increment: 1 } },
    });
    const receipt = await tx.receipt.create({
      data: {
        number: counter.value,
        paymentId: payment.id,
        billedTo: billedTo as unknown as Prisma.InputJsonValue,
        pdfKey: receiptKey(counter.value),
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: null,
        action: 'RECEIPT_ISSUED',
        targetType: 'Payment',
        targetId: payment.id,
        metadata: { number: counter.value },
      },
    });
    return receipt;
  }

  /** Renders, stores and e-mails a receipt. False when it could not be sent (retried later). */
  async deliver(receiptId: string, options: { resend?: boolean } = {}): Promise<boolean> {
    const db = this.prisma.client;
    const receipt = (await db.receipt.findUnique({
      where: { id: receiptId },
      include: { payment: { include: { subscription: { include: { plan: true } } } } },
    })) as ReceiptWithPayment | null;
    if (!receipt || (receipt.emailedAt && !options.resend)) return false;
    // Sent to the payer's current verified address (the PDF keeps the address of the payment).
    const payer = await db.user.findUnique({ where: { id: receipt.payment.userId } });
    const to = payer?.emailVerifiedAt ? payer.email : null;
    if (!to) {
      this.logger.warn({ receiptId }, 'Receipt without verified e-mail address');
      return false;
    }
    // One sender only (after the payment, or the scheduler): the sending is claimed first.
    if (!options.resend) {
      const claimed = await db.receipt.updateMany({
        where: { id: receipt.id, emailedAt: null },
        data: { emailedAt: new Date() },
      });
      if (!claimed.count) return false;
    }
    try {
      const pdf = await this.render(receipt);
      await this.storage.put(RECEIPTS_BUCKET, receipt.pdfKey, pdf);
      const locale = receipt.payment.locale;
      const breakdown = receipt.payment.breakdown as unknown as Breakdown;
      const credited =
        receipt.payment.status === 'CREDITED'
          ? null
          : breakdown.minimumTopUp + breakdown.prorationSurplus || null;
      await this.mail.send({
        ...receiptMail[locale](
          to,
          invoiceNumber(receipt.number, receipt.createdAt),
          formatXof(locale, receipt.payment.amountXof),
          credited ? formatXof(locale, credited) : null,
        ),
        attachments: [
          {
            filename: `integris-latex-${invoiceNumber(receipt.number, receipt.createdAt)}.pdf`,
            contentType: 'application/pdf',
            content: pdf,
          },
        ],
      });
      if (options.resend) {
        await db.receipt.update({ where: { id: receipt.id }, data: { emailedAt: new Date() } });
      }
      return true;
    } catch (error) {
      this.logger.error({ err: error, receiptId }, 'Receipt not delivered');
      // Released for the next attempt of the scheduler.
      if (!options.resend) {
        await db.receipt
          .update({ where: { id: receipt.id }, data: { emailedAt: null } })
          .catch(() => undefined);
      }
      return false;
    }
  }

  /** Receipts not sent yet (PDF or e-mail failed after the payment), retried by the scheduler. */
  async deliverPending(now = new Date()): Promise<number> {
    const pending = await this.prisma.client.receipt.findMany({
      where: { emailedAt: null, createdAt: { lte: new Date(now.getTime() - 60_000) } },
      orderBy: { number: 'asc' },
      take: 50,
    });
    let sent = 0;
    for (const receipt of pending) if (await this.deliver(receipt.id)) sent++;
    return sent;
  }

  render(receipt: ReceiptWithPayment): Promise<Uint8Array> {
    const { env } = this.config;
    const payment = receipt.payment;
    const locale: Locale = payment.locale;
    const t = receiptLabels[locale];
    const breakdown = payment.breakdown as unknown as Breakdown;
    const billedTo = receipt.billedTo as unknown as BilledTo;
    const raw = (payment.providerRaw ?? {}) as Record<string, unknown>;
    const xof = (amount: number) => formatXof(locale, amount);
    const number = invoiceNumber(receipt.number, receipt.createdAt);
    const issued = formatDate(payment.verifiedAt ?? receipt.createdAt);
    const planName = receipt.payment.subscription
      ? locale === 'fr'
        ? receipt.payment.subscription.plan.nameFr
        : receipt.payment.subscription.plan.nameEn
      : payment.planCode;
    // Required in production (packages/shared env.ts); a development server may lack them.
    const issuer = env.BILLING_COMPANY_NAME ?? 'Integris LaTeX';

    const doc = new PDFDocument({
      size: 'A4',
      margin: 56,
      compress: env.NODE_ENV !== 'test',
      info: { Title: `${t.title} ${number}`, Author: issuer },
    });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    const done = new Promise<Uint8Array>((resolve, reject) => {
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
    });
    doc.registerFont('ui', FONT);
    doc.font('ui');

    const ink = '#1c2420';
    const muted = '#4a5550';
    const left = doc.page.margins.left;
    const width = doc.page.width - left - doc.page.margins.right;
    const right = left + width;

    // Logo, then issuer (left) and invoice (right).
    const scale = LOGO_HEIGHT / LOGO.height;
    doc.save().translate(left, doc.y).scale(scale);
    for (const shape of LOGO.shapes) {
      const g = shape.gradient;
      const paint = g
        ? doc.linearGradient(g.x1, g.y1, g.x2, g.y2).stop(0, g.from).stop(1, g.to)
        : (shape.fill ?? '#000000');
      doc.path(shape.d).fill(paint);
    }
    doc.restore();
    doc.y += LOGO_HEIGHT + 20;
    const top = doc.y;
    doc
      .fontSize(18)
      .fillColor('#0f2d22')
      .text(issuer, left, top, { width: width / 2 });
    doc.fontSize(9).fillColor(muted);
    for (const line of (env.BILLING_ADDRESS ?? '').split(/\s*\n\s*|\s*;\s*/).filter(Boolean)) {
      doc.text(line, { width: width / 2 });
    }
    if (env.BILLING_SUPPORT_EMAIL) doc.text(env.BILLING_SUPPORT_EMAIL, { width: width / 2 });
    const legalIds = [
      env.BILLING_RCCM ? `${t.rccm}${t.colon}${env.BILLING_RCCM}` : null,
      env.BILLING_IFU ? `${t.ifu}${t.colon}${env.BILLING_IFU}` : null,
    ].filter(Boolean);
    if (legalIds.length) doc.text(legalIds.join(' · '), { width: width / 2 });
    const leftBottom = doc.y;
    doc
      .fontSize(20)
      .fillColor('#000000')
      .text(t.title.toUpperCase(), left + width / 2, top, {
        width: width / 2,
        align: 'right',
      });
    doc.fontSize(10).fillColor(ink);
    for (const [label, value] of [
      [t.number, number],
      [t.issueDate, issued],
      [t.dueDate, issued],
      [t.status, t.paidStatus],
    ] as const) {
      doc.text(`${label}${t.colon}${value}`, left + width / 2, doc.y, {
        width: width / 2,
        align: 'right',
      });
    }
    doc.y = Math.max(leftBottom, doc.y) + 24;

    // Billed to, service and payment method.
    const blockTop = doc.y;
    doc
      .fontSize(10)
      .fillColor('#000000')
      .text(t.billedTo, left, blockTop, { width: width / 2 });
    doc.fillColor(ink);
    for (const line of [
      billedTo.name,
      billedTo.organization,
      billedTo.ifu ? `${t.ifu}${t.colon}${billedTo.ifu}` : null,
      billedTo.city,
      billedTo.email,
    ]) {
      if (line) doc.text(line, { width: width / 2 });
    }
    const billedBottom = doc.y;
    doc.fillColor('#000000').text(t.method, left + width / 2, blockTop, { width: width / 2 });
    doc.fillColor(ink);
    if (payment.amountXof > 0) {
      doc.text(t.methodMobileMoney, left + width / 2, doc.y, { width: width / 2 });
      if (typeof raw.operator_name === 'string') {
        doc.text(`${t.operator}${t.colon}${raw.operator_name}`, left + width / 2, doc.y, {
          width: width / 2,
        });
      }
      if (payment.providerTransactionId) {
        doc.text(
          `${t.transaction}${t.colon}${payment.providerTransactionId}`,
          left + width / 2,
          doc.y,
          {
            width: width / 2,
          },
        );
      }
    } else {
      doc.text(t.methodCredit, left + width / 2, doc.y, { width: width / 2 });
    }
    doc.text(`${t.service}${t.colon}Integris LaTeX`, left + width / 2, doc.y, { width: width / 2 });
    doc.y = Math.max(billedBottom, doc.y) + 20;

    // The table: Description / Qté / Prix unitaire / Montant.
    const columns = [
      { x: left, width: width - 260, align: 'left' as const },
      { x: left + width - 260, width: 50, align: 'right' as const },
      { x: left + width - 205, width: 100, align: 'right' as const },
      { x: left + width - 100, width: 100, align: 'right' as const },
    ];
    const row = (cells: string[], options: { header?: boolean } = {}) => {
      const y = doc.y;
      doc.fontSize(options.header ? 9 : 10).fillColor(options.header ? muted : ink);
      let bottom = y;
      cells.forEach((cell, index) => {
        const column = columns[index]!;
        doc.text(cell, column.x, y, { width: column.width, align: column.align });
        bottom = Math.max(bottom, doc.y);
      });
      doc.y = bottom + 4;
      doc.moveTo(left, doc.y).lineTo(right, doc.y).strokeColor('#d9dfdb').lineWidth(0.5).stroke();
      doc.y += 6;
    };
    row([t.columns.description, t.columns.quantity, t.columns.unitPrice, t.columns.amount], {
      header: true,
    });
    const start = formatDate(new Date(breakdown.periodStart));
    const end = formatDate(new Date(breakdown.periodEnd));
    const description = [
      `${t.purposes[payment.purpose]} Integris LaTeX ${planName}`,
      t.period[payment.billingPeriod],
      t.seats(payment.seats),
      t.from(start, end),
    ].join(' · ');
    // One line per seat when the price divides evenly, otherwise one line for the whole.
    const perSeat = payment.seats > 1 && breakdown.base % payment.seats === 0;
    const quantity = perSeat ? payment.seats : 1;
    row([description, String(quantity), xof(breakdown.base / quantity), xof(breakdown.base)]);
    const minus = (amount: number) => `−${xof(amount)}`;
    if (breakdown.promo) {
      row([
        t.promo(breakdown.promoCode ?? '', breakdown.promoPercent ?? 0),
        '1',
        minus(breakdown.promo),
        minus(breakdown.promo),
      ]);
    }
    if (breakdown.prorationCredit) {
      row([t.proration, '1', minus(breakdown.prorationCredit), minus(breakdown.prorationCredit)]);
    }
    if (breakdown.creditUsed) {
      row([t.creditUsed, '1', minus(breakdown.creditUsed), minus(breakdown.creditUsed)]);
    }
    if (breakdown.minimumTopUp) {
      const topUp = `+${xof(breakdown.minimumTopUp)}`;
      row([
        t.minimumTopUp(xof(breakdown.minAmount), xof(breakdown.minimumTopUp)),
        '1',
        topUp,
        topUp,
      ]);
    }
    if (breakdown.prorationSurplus) {
      row([t.prorationSurplus(xof(breakdown.prorationSurplus)), '', '', '']);
    }

    // Totals: plan prices are TTC, the amount paid is split with the rate kept on the payment;
    // the VAT line is always shown, at 0 % too.
    const rate = breakdown.vatRatePercent ?? 0;
    const { ht, vat } = vatOf(payment.amountXof, rate);
    const total = (label: string, amount: string, strong = false) => {
      const y = doc.y;
      doc.fontSize(strong ? 12 : 10).fillColor(strong ? '#000000' : ink);
      doc.text(label, left + width - 260, y, { width: 155, align: 'right' });
      doc.text(amount, left + width - 100, y, { width: 100, align: 'right' });
      doc.y = Math.max(doc.y, y) + 4;
    };
    doc.y += 6;
    total(t.subtotal, xof(ht));
    total(t.vat(formatPercent(locale, rate)), xof(vat));
    total(t.total, xof(payment.amountXof), true);
    doc.moveDown();

    doc.fontSize(9).fillColor(muted);
    if (payment.status === 'CREDITED') {
      doc
        .fillColor('#000000')
        .text(t.credited(xof(payment.amountXof + payment.creditUsedXof)), left, doc.y, { width });
      doc.text(t.refund(env.BILLING_SUPPORT_EMAIL ?? null, number), { width });
      doc.moveDown();
      doc.fillColor(muted);
    }
    doc.text(t.currency, left, doc.y, { width });
    doc.end();
    return done;
  }
}
