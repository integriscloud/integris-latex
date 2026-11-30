import { type ProblemReportRequest, problemReportRequestSchema } from '@integris/shared';
import { Controller, HttpCode, HttpStatus, Post, Req, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { Auth, type AuthContext, AuthGuard } from '../auth/auth.guard.js';
import { consumeLimit } from '../common/rate-limit.js';
import { ApiZodBody, ZodBody } from '../common/zod-body.js';
import { ApiConfig } from '../config/api-config.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RedisService } from '../redis/redis.service.js';

/** Longest User-Agent kept with a report. */
const USER_AGENT_MAX = 512;

/**
 * "Signaler un problème" of the closed beta (docs/spec.md, "décisions étape 15"): a message, the
 * page path and the browser, read in the back-office. Never any project content.
 */
@ApiTags('beta')
@Controller('beta')
@UseGuards(AuthGuard)
export class ProblemReportsController {
  constructor(
    private readonly config: ApiConfig,
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  @Post('reports')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiZodBody(problemReportRequestSchema)
  async report(
    @Auth() { user }: AuthContext,
    @ZodBody(problemReportRequestSchema) body: ProblemReportRequest,
    @Req() req: Request,
  ): Promise<void> {
    await consumeLimit(
      this.redis.client,
      `problem-reports:${user.id}`,
      this.config.env.PROBLEM_REPORTS_PER_HOUR,
      3600,
    );
    await this.prisma.client.problemReport.create({
      data: {
        userId: user.id,
        path: body.path,
        // The browser as the server received it, not as the page claims it.
        userAgent: (req.get('user-agent') ?? '').slice(0, USER_AGENT_MAX),
        locale: body.locale,
        viewport: body.viewport,
        message: body.message,
      },
    });
  }
}
