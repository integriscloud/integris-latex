import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { RedisModule } from '../redis/redis.module.js';
import { ProblemReportsController } from './problem-reports.controller.js';
import { WaitlistController } from './waitlist.controller.js';

/** Closed beta (step 15): problem reports and the waiting list. Invitation codes are checked by the auth module. */
@Module({
  imports: [AuthModule, RedisModule],
  controllers: [ProblemReportsController, WaitlistController],
})
export class BetaModule {}
