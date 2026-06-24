import {
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { AssistantRole } from '@prisma/client';
import { generateText, stepCountIs, type ModelMessage } from 'ai';
import { randomUUID } from 'crypto';
import { PrismaService } from '@/prisma/prisma.service';
import { SubscriptionsService } from '@/modules/subscriptions/subscriptions.service';
import { DashboardService } from '@/modules/dashboard/dashboard.service';
import { VendorsService } from '@/modules/vendors/vendors.service';
import { AssistantPricingService } from './assistant-pricing.service';
import { AssistantWalletService } from './assistant-wallet.service';
import { buildAssistantTools } from './assistant.tools';
import { ListAssistantUsageQuery } from './dto/assistant-billing.dto';

const SYSTEM_PROMPT = `You are the in-app financial assistant for a subscription tracker.
You help the user understand and manage their recurring subscriptions: spend analysis,
upcoming renewals, unused subscriptions, savings opportunities, and managing entries.

Rules:
- Always ground answers in tool results. Never invent figures.
- Amounts from dashboard tools are already normalized to the user's base currency — state the currency.
- Be concise and practical. Prefer short summaries with concrete numbers.
- Before destructive actions (cancel/update), confirm the target by name and amount in your reply.
- If the user asks to add or change a subscription, use the appropriate tool and confirm what you did.`;

@Injectable()
export class AssistantService {
  private readonly logger = new Logger(AssistantService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly subscriptions: SubscriptionsService,
    private readonly dashboard: DashboardService,
    private readonly vendors: VendorsService,
    private readonly wallet: AssistantWalletService,
    private readonly pricing: AssistantPricingService,
  ) {}

  getWallet(userId: string) {
    return this.wallet.getWallet(userId);
  }

  listUsage(userId: string, query: ListAssistantUsageQuery) {
    return this.wallet.listUsage(userId, query);
  }

  async chat(userId: string, message: string, conversationId?: string) {
    await this.wallet.assertCanUseAssistant(userId);
    const model = this.wallet.getActiveModel();
    const convId = conversationId ?? randomUUID();

    const history = await this.prisma.assistantMessage.findMany({
      where: { userId, conversationId: convId },
      orderBy: { createdAt: 'asc' },
      take: 20,
    });

    const messages: ModelMessage[] = [
      ...history.map(
        (m): ModelMessage => ({
          role: m.role === AssistantRole.assistant ? 'assistant' : 'user',
          content: m.content,
        }),
      ),
      { role: 'user', content: message },
    ];

    const tools = buildAssistantTools({
      userId,
      subscriptions: this.subscriptions,
      dashboard: this.dashboard,
      vendors: this.vendors,
    });

    let result;
    try {
      result = await generateText({
        model: model.providerModelId,
        system: SYSTEM_PROMPT,
        messages,
        tools,
        stopWhen: stepCountIs(8),
      });
    } catch (err) {
      this.logger.error(`Assistant generation failed: ${(err as Error).message}`);
      throw new InternalServerErrorException(
        'AI assistant is unavailable. Ensure AI_GATEWAY_API_KEY is configured.',
      );
    }

    const toolTrace = result.steps.flatMap((s) =>
      s.toolCalls.map((c) => ({ tool: c.toolName, input: c.input })),
    );

    const usageSnapshot = this.pricing.extractUsage(
      result.totalUsage,
      result.steps.length,
    );
    const costUsd = this.pricing.computeCostUsd(model, usageSnapshot);

    const gatewayGenerationId = this.extractGatewayGenerationId(
      result.providerMetadata,
    );

    const assistantMsg = await this.prisma.$transaction(async (tx) => {
      await tx.assistantMessage.create({
        data: {
          userId,
          conversationId: convId,
          role: AssistantRole.user,
          content: message,
        },
      });
      const assistantRow = await tx.assistantMessage.create({
        data: {
          userId,
          conversationId: convId,
          role: AssistantRole.assistant,
          content: result.text,
          toolCalls: toolTrace.length ? toolTrace : undefined,
        },
      });

      const billing = await this.wallet.recordUsageDebit(tx, {
        userId,
        conversationId: convId,
        assistantMessageId: assistantRow.id,
        model,
        usage: usageSnapshot,
        costUsd,
        gatewayGenerationId,
      });

      return { assistantRow, billing };
    });

    return {
      conversationId: convId,
      reply: result.text,
      toolsUsed: toolTrace.map((t) => t.tool),
      usage: {
        inputTokens: usageSnapshot.inputTokens,
        outputTokens: usageSnapshot.outputTokens,
        cacheReadTokens: usageSnapshot.cacheReadTokens,
        cacheWriteTokens: usageSnapshot.cacheWriteTokens,
        totalTokens: usageSnapshot.totalTokens,
        costUsd: assistantMsg.billing.costUsd,
        model: model.displayName,
      },
      wallet: {
        balanceUsd: assistantMsg.billing.balanceUsd,
        totalSpentUsd: assistantMsg.billing.totalSpentUsd,
      },
    };
  }

  async getConversation(userId: string, conversationId: string) {
    const messages = await this.prisma.assistantMessage.findMany({
      where: { userId, conversationId },
      orderBy: { createdAt: 'asc' },
    });
    if (messages.length === 0) throw new NotFoundException('Conversation not found');
    return { conversationId, messages };
  }

  private extractGatewayGenerationId(
    metadata: unknown,
  ): string | undefined {
    if (!metadata || typeof metadata !== 'object') return undefined;
    const gateway = (metadata as Record<string, unknown>).gateway;
    if (!gateway || typeof gateway !== 'object') return undefined;
    const id = (gateway as Record<string, unknown>).generationId;
    return typeof id === 'string' ? id : undefined;
  }
}
