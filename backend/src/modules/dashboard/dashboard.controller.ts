import { Controller, Get, ParseIntPipe, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { DashboardService } from './dashboard.service';

@ApiTags('dashboard')
@ApiBearerAuth()
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get('summary')
  @ApiOperation({ summary: 'KPI cards: spend, active, renewals, savings' })
  summary(@CurrentUser('id') userId: string) {
    return this.dashboard.summary(userId);
  }

  @Get('spend-by-category')
  @ApiOperation({ summary: 'Donut chart: spend by category' })
  spendByCategory(@CurrentUser('id') userId: string) {
    return this.dashboard.spendByCategory(userId);
  }

  @Get('spend-trend')
  @ApiOperation({ summary: 'Monthly spend distribution (trend)' })
  @ApiQuery({ name: 'months', required: false, example: 12 })
  spendTrend(
    @CurrentUser('id') userId: string,
    @Query('months', new ParseIntPipe({ optional: true })) months = 12,
  ) {
    return this.dashboard.spendTrend(userId, months);
  }

  @Get('upcoming-renewals')
  @ApiOperation({ summary: 'Upcoming renewals within N days' })
  @ApiQuery({ name: 'days', required: false, example: 30 })
  upcomingRenewals(
    @CurrentUser('id') userId: string,
    @Query('days', new ParseIntPipe({ optional: true })) days = 30,
  ) {
    return this.dashboard.upcomingRenewals(userId, days);
  }

  @Get('spending-ranking')
  @ApiOperation({ summary: 'Where you spend most / least' })
  spendingRanking(@CurrentUser('id') userId: string) {
    return this.dashboard.spendingRanking(userId);
  }

  @Get('unused')
  @ApiOperation({ summary: 'Unused subscriptions (cancel candidates)' })
  @ApiQuery({ name: 'thresholdDays', required: false, example: 30 })
  unused(
    @CurrentUser('id') userId: string,
    @Query('thresholdDays', new ParseIntPipe({ optional: true }))
    thresholdDays = 30,
  ) {
    return this.dashboard.unused(userId, thresholdDays);
  }
}
