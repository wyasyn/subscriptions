import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { AuthenticatedUser } from '@/common/types/auth.types';
import { ActivityService } from './activity.service';
import { ListActivityQuery } from './dto/activity.dto';

@ApiTags('activity')
@ApiBearerAuth()
@Controller('activity')
export class ActivityController {
  constructor(private readonly activity: ActivityService) {}

  @Get()
  @ApiOperation({
    summary:
      'List activity logs. Users see only their own; admins see all and can filter by userId. Supports time range, action, resource, and status filters.',
  })
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListActivityQuery,
  ) {
    return this.activity.list(user, query);
  }
}
