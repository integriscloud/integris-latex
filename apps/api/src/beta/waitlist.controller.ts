import { normalizePhone, waitlistRequestSchema } from '@integris/shared';
import { Controller, HttpCode, HttpStatus, Post, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type { z } from 'zod';
import { ApiError } from '../common/api-error.js';
import { consumeLimit } from '../common/rate-limit.js';
import { ipOf } from '../common/request-ip.js';
import { ApiZodBody, ZodBody } from '../common/zod-body.js';
import { ApiConfig } from '../config/api-config.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RedisService } from '../redis/redis.service.js';

const HOUR = 3600;
const DAY = 86_400;

/**
 * "Demander un accès" of the closed beta: anyone, signed in or not, leaves a number on the waiting
 * list. No SMS nor e-mail is sent. The answer is the same for a new number, a number already on
 * the list and a robot caught by the trap field, so the list cannot be probed.
 */
@ApiTags('beta')
@Controller('beta')
export class WaitlistController {
  constructor(
    private readonly config: ApiConfig,
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  @Post('waitlist')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiZodBody(waitlistRequestSchema)
  async join(
    @ZodBody(waitlistRequestSchema) body: z.output<typeof waitlistRequestSchema>,
    @Req() request: Request,
  ): Promise<void> {
    const env = this.config.env;
    const ip = ipOf(request) ?? 'unknown';
    await consumeLimit(this.redis.client, `rl:waitlist:ip:${ip}`, env.WAITLIST_PER_IP_HOUR, HOUR);
    // Trap field, hidden from people: same answer, nothing stored.
    if (body.website) return;
    const allowed = env.AUTH_ALLOWED_DIAL_CODES;
    const phone = normalizePhone(body.phone, body.dialCode);
    if (!phone) throw new ApiError(HttpStatus.BAD_REQUEST, 'invalid_phone');
    if (!allowed.some((code) => phone.startsWith(`+${code}`))) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'country_not_allowed');
    }
    await consumeLimit(
      this.redis.client,
      `rl:waitlist:phone:${phone}`,
      env.WAITLIST_PER_PHONE_DAY,
      DAY,
    );
    // A number already on the list keeps its first request, without saying so.
    await this.prisma.client.waitlistEntry.createMany({
      data: [
        {
          phone,
          firstName: body.firstName,
          email: body.email,
          profile: body.profile,
          institution: body.institution,
          locale: body.locale,
          consentAt: new Date(),
        },
      ],
      skipDuplicates: true,
    });
  }
}
