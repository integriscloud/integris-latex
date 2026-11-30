import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { RedisModule } from '../redis/redis.module.js';
import { ProblemReportsController } from './problem-reports.controller.js';

/** Closed beta (step 15): problem reports. Invitation codes are checked by the auth module. */
@Module({
  imports: [AuthModule, RedisModule],
  controllers: [ProblemReportsController],
})
export class BetaModule {}
