import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { LoggerModule } from 'nestjs-pino';
import { AdminModule } from './admin/admin.module.js';
import { AuthModule } from './auth/auth.module.js';
import { BetaModule } from './beta/beta.module.js';
import { BillingModule } from './billing/billing.module.js';
import { CollabModule } from './collab/collab.module.js';
import { CompileModule } from './compile/compile.module.js';
import { ExamPapersModule } from './exam-papers/exam-papers.module.js';
import { OriginGuard } from './common/origin.guard.js';
import { ConfigModule } from './config/api-config.js';
import { HealthModule } from './health/health.module.js';
import { LegalModule } from './legal/legal.module.js';
import { HistoryModule } from './history/history.module.js';
import { MailModule } from './mail/mail.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { OrganizationsModule } from './organizations/organizations.module.js';
import { PlansModule } from './plans/plans.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { ProjectsModule } from './projects/projects.module.js';
import { RedisModule } from './redis/redis.module.js';
import { SharingModule } from './sharing/sharing.module.js';
import { SmsModule } from './sms/sms.module.js';
import { StorageModule } from './storage/storage.module.js';
import { SubmissionsModule } from './submissions/submissions.module.js';

/** URL written to the logs: no query string, no token of a public link. */
export function loggedUrl(url: string | undefined): string | undefined {
  return url?.split('?')[0]?.replace(/^\/api\/public\/[^/]+/, '/api/public/…');
}

@Module({
  imports: [
    LoggerModule.forRoot({
      pinoHttp: {
        level: process.env.NODE_ENV === 'production' ? 'info' : 'debug',
        // Never write session cookies, credentials, codes or passwords to the logs.
        redact: [
          'req.headers.cookie',
          'req.headers.authorization',
          'res.headers["set-cookie"]',
          'req.body',
        ],
        // Nor the token of a public link (/api/public/<token>/…) or a query string.
        serializers: {
          req: (req: { url?: string }) => ({ ...req, url: loggedUrl(req.url) }),
        },
      },
    }),
    ConfigModule,
    PrismaModule,
    RedisModule,
    SmsModule,
    MailModule,
    NotificationsModule,
    StorageModule,
    HealthModule,
    PlansModule,
    AuthModule,
    BetaModule,
    LegalModule,
    ProjectsModule,
    CompileModule,
    HistoryModule,
    CollabModule,
    SharingModule,
    SubmissionsModule,
    BillingModule,
    OrganizationsModule,
    ExamPapersModule,
    AdminModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: OriginGuard }],
})
export class AppModule {}
