import { Controller, ForbiddenException, Post } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SchedulerService } from './scheduler.service';

/**
 * Dev-only endpoints to trigger scheduled jobs on demand for verification.
 * Disabled outside the development environment.
 */
@ApiTags('scheduler (dev)')
@ApiBearerAuth()
@Controller('dev/scheduler')
export class SchedulerController {
  constructor(
    private readonly scheduler: SchedulerService,
    private readonly config: ConfigService,
  ) {}

  private assertDev(): void {
    if (this.config.get('NODE_ENV') !== 'development') {
      throw new ForbiddenException('Only available in development');
    }
  }

  @Post('fx')
  @ApiOperation({ summary: '[dev] Refresh FX rates now' })
  fx() {
    this.assertDev();
    return this.scheduler.refreshFx().then((count) => ({ refreshed: count }));
  }

  @Post('renewals')
  @ApiOperation({ summary: '[dev] Process renewals + reminders now' })
  renewals() {
    this.assertDev();
    return this.scheduler.processRenewals();
  }

  @Post('unused')
  @ApiOperation({ summary: '[dev] Run unused detection now' })
  unused() {
    this.assertDev();
    return this.scheduler.detectUnused().then((count) => ({ flagged: count }));
  }

  @Post('weekly-summary')
  @ApiOperation({ summary: '[dev] Send weekly summaries now' })
  weekly() {
    this.assertDev();
    return this.scheduler.weeklySummary().then((count) => ({ users: count }));
  }
}
