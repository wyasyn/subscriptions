import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { AssistantService } from './assistant.service';
import { ChatDto } from './dto/assistant.dto';
import { ListAssistantUsageQuery } from './dto/assistant-billing.dto';

@ApiTags('assistant')
@ApiBearerAuth()
@Controller('assistant')
export class AssistantController {
  constructor(private readonly assistant: AssistantService) {}

  @Get('wallet')
  @ApiOperation({ summary: 'Assistant credit balance and lifetime spend' })
  wallet(@CurrentUser('id') userId: string) {
    return this.assistant.getWallet(userId);
  }

  @Get('usage')
  @ApiOperation({ summary: 'Paginated assistant usage history for current user' })
  usage(
    @CurrentUser('id') userId: string,
    @Query() query: ListAssistantUsageQuery,
  ) {
    return this.assistant.listUsage(userId, query);
  }

  // Tighter rate limit on the (costly) AI endpoint: 10 requests / minute.
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post()
  @ApiOperation({
    summary: 'Single AI assistant endpoint — answers questions and takes actions',
  })
  chat(@CurrentUser('id') userId: string, @Body() dto: ChatDto) {
    return this.assistant.chat(userId, dto.message, dto.conversationId);
  }

  @Get('conversations/:id')
  @ApiOperation({ summary: 'Fetch a conversation history' })
  conversation(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.assistant.getConversation(userId, id);
  }
}
