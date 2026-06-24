import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import {
  CreateSubscriptionDto,
  ListSubscriptionsQuery,
  UpdateStatusDto,
  UpdateSubscriptionDto,
} from './dto/subscription.dto';
import { SubscriptionsService } from './subscriptions.service';

@ApiTags('subscriptions')
@ApiBearerAuth()
@Controller('subscriptions')
export class SubscriptionsController {
  constructor(private readonly subs: SubscriptionsService) {}

  @Post()
  @ApiOperation({ summary: 'Create a subscription' })
  create(@CurrentUser('id') userId: string, @Body() dto: CreateSubscriptionDto) {
    return this.subs.create(userId, dto);
  }

  @Get()
  @ApiOperation({ summary: 'List subscriptions (filter + paginate)' })
  findAll(
    @CurrentUser('id') userId: string,
    @Query() query: ListSubscriptionsQuery,
  ) {
    return this.subs.findAll(userId, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get one subscription' })
  findOne(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.subs.findOne(userId, id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a subscription' })
  update(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Body() dto: UpdateSubscriptionDto,
  ) {
    return this.subs.update(userId, id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a subscription' })
  remove(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.subs.remove(userId, id);
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Pause / cancel / reactivate' })
  setStatus(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Body() dto: UpdateStatusDto,
  ) {
    return this.subs.setStatus(userId, id, dto.status);
  }

  @Post(':id/touch')
  @ApiOperation({ summary: 'Mark as used now (usage tracking)' })
  touch(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.subs.touch(userId, id);
  }

  @Get(':id/payments')
  @ApiOperation({ summary: 'Payment history for a subscription' })
  payments(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.subs.payments(userId, id);
  }
}
