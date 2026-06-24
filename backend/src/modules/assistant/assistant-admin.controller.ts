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
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { AssistantAdminService } from './assistant-admin.service';
import {
  AddCreditsDto,
  CreateAiModelDto,
  ListAssistantUsageQuery,
  UpdateAiModelDto,
} from './dto/assistant-billing.dto';

@ApiTags('assistant')
@ApiBearerAuth()
@Controller('assistant/admin')
export class AssistantAdminController {
  constructor(private readonly admin: AssistantAdminService) {}

  @Get('stats')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: '[admin] Assistant usage and credit aggregates' })
  stats() {
    return this.admin.getStats();
  }

  @Get('usage')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: '[admin] Paginated assistant usage across all users' })
  usage(@Query() query: ListAssistantUsageQuery) {
    return this.admin.listUsage(query);
  }

  @Get('users')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: '[admin] Users with assistant balance and spend' })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'pageSize', required: false })
  @ApiQuery({ name: 'search', required: false })
  users(
    @Query('page') page = 1,
    @Query('pageSize') pageSize = 50,
    @Query('search') search?: string,
  ) {
    return this.admin.listUsers(Number(page), Number(pageSize), search);
  }

  @Post('users/:userId/credits')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: '[admin] Add assistant credits to a user account' })
  addCredits(
    @CurrentUser('id') adminId: string,
    @Param('userId') userId: string,
    @Body() dto: AddCreditsDto,
  ) {
    return this.admin.grantCredits(
      adminId,
      userId,
      dto.amountUsd,
      dto.description,
    );
  }

  @Get('models')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: '[admin] List AI models and pricing' })
  listModels() {
    return this.admin.listModels();
  }

  @Post('models')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: '[admin] Create an AI model with pricing' })
  createModel(@Body() dto: CreateAiModelDto) {
    return this.admin.createModel(dto);
  }

  @Patch('models/:id')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: '[admin] Update model display name or pricing' })
  updateModel(@Param('id') id: string, @Body() dto: UpdateAiModelDto) {
    return this.admin.updateModel(id, dto);
  }

  @Post('models/:id/activate')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: '[admin] Set the active assistant model' })
  activateModel(@CurrentUser('id') adminId: string, @Param('id') id: string) {
    return this.admin.activateModel(adminId, id);
  }

  @Delete('models/:id')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: '[admin] Delete a model (not if active)' })
  deleteModel(@Param('id') id: string) {
    return this.admin.deleteModel(id);
  }
}
