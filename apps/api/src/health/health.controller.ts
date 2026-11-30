import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import { ApiOkResponse, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { type BackupHealth, type Readiness, ReadinessService } from './readiness.service.js';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(private readonly readiness: ReadinessService) {}

  /** Liveness probe: the process is up and serving HTTP. */
  @Get()
  @ApiOkResponse({ description: 'The API is running.' })
  check(): { status: 'ok' } {
    return { status: 'ok' };
  }

  /**
   * Readiness probe of the monitoring (Uptime Kuma): database, Redis, MinIO and at least one
   * compilation worker. 503 as soon as one of them is missing.
   */
  @Get('ready')
  @ApiOkResponse({ description: 'Every dependency answers.' })
  @ApiServiceUnavailableResponse({ description: 'At least one dependency is down.' })
  async ready(@Res({ passthrough: true }) res: Response): Promise<Readiness> {
    const readiness = await this.readiness.check();
    res.status(readiness.status === 'ok' ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE);
    res.setHeader('Cache-Control', 'no-store');
    return readiness;
  }

  /** Last nightly backup (Uptime Kuma): 503 when older than BACKUP_MAX_AGE_HOURS or failed. */
  @Get('backup')
  @ApiOkResponse({ description: 'The last backup succeeded recently.' })
  @ApiServiceUnavailableResponse({ description: 'No recent successful backup.' })
  async backup(@Res({ passthrough: true }) res: Response): Promise<BackupHealth> {
    const backup = await this.readiness.backup();
    res.status(backup.status === 'ok' ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE);
    res.setHeader('Cache-Control', 'no-store');
    return backup;
  }
}
