import {
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AiModel,
  AssistantCreditSource,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { AssistantModelCacheService } from './assistant-model-cache.service';
import {
  AssistantPricingService,
  TokenUsageSnapshot,
} from './assistant-pricing.service';
import { ListAssistantUsageQuery } from './dto/assistant-billing.dto';

const SIGNUP_BONUS_USD = new Prisma.Decimal(1);

@Injectable()
export class AssistantWalletService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pricing: AssistantPricingService,
    private readonly modelCache: AssistantModelCacheService,
  ) {}

  async getWallet(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        assistantBalanceUsd: true,
        assistantTotalSpentUsd: true,
      },
    });
    if (!user) throw new NotFoundException('User not found');
    return {
      balanceUsd: this.pricing.decimalToString(user.assistantBalanceUsd),
      totalSpentUsd: this.pricing.decimalToString(user.assistantTotalSpentUsd),
    };
  }

  /** One PK read before the costly AI call — avoids paying the gateway when broke. */
  async assertCanUseAssistant(userId: string): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { assistantBalanceUsd: true },
    });
    if (!user) throw new NotFoundException('User not found');
    if (user.assistantBalanceUsd.lte(0)) {
      throw new HttpException(
        'Insufficient assistant credits',
        HttpStatus.PAYMENT_REQUIRED,
      );
    }
  }

  /** Served from in-memory cache — no DB read per request. */
  getActiveModel(): AiModel {
    return this.modelCache.getActive();
  }

  /**
   * Atomically deduct credits after a successful generation. Uses a conditional
   * UPDATE so concurrent requests cannot overdraw the wallet.
   */
  async recordUsageDebit(
    tx: Prisma.TransactionClient,
    params: {
      userId: string;
      conversationId: string;
      assistantMessageId: string;
      model: AiModel;
      usage: TokenUsageSnapshot;
      costUsd: Prisma.Decimal;
      gatewayGenerationId?: string;
    },
  ) {
    let updated: {
      assistantBalanceUsd: Prisma.Decimal;
      assistantTotalSpentUsd: Prisma.Decimal;
    };

    try {
      updated = await tx.user.update({
        where: {
          id: params.userId,
          assistantBalanceUsd: { gte: params.costUsd },
        },
        data: {
          assistantBalanceUsd: { decrement: params.costUsd },
          assistantTotalSpentUsd: { increment: params.costUsd },
        },
        select: {
          assistantBalanceUsd: true,
          assistantTotalSpentUsd: true,
        },
      });
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2025'
      ) {
        throw new HttpException(
          'Insufficient assistant credits',
          HttpStatus.PAYMENT_REQUIRED,
        );
      }
      throw err;
    }

    const usageRow = await tx.assistantUsage.create({
      data: {
        userId: params.userId,
        conversationId: params.conversationId,
        assistantMessageId: params.assistantMessageId,
        modelId: params.model.id,
        providerModelId: params.model.providerModelId,
        inputTokens: params.usage.inputTokens,
        outputTokens: params.usage.outputTokens,
        cacheReadTokens: params.usage.cacheReadTokens,
        cacheWriteTokens: params.usage.cacheWriteTokens,
        totalTokens: params.usage.totalTokens,
        stepCount: params.usage.stepCount,
        costUsd: params.costUsd,
        gatewayGenerationId: params.gatewayGenerationId,
      },
    });

    await tx.assistantCreditLedger.create({
      data: {
        userId: params.userId,
        amountUsd: params.costUsd.neg(),
        balanceAfterUsd: updated.assistantBalanceUsd,
        source: AssistantCreditSource.USAGE,
        description: `Assistant request (${params.model.displayName})`,
        assistantUsageId: usageRow.id,
        metadata: {
          conversationId: params.conversationId,
          providerModelId: params.model.providerModelId,
          inputTokens: params.usage.inputTokens,
          outputTokens: params.usage.outputTokens,
        },
      },
    });

    return {
      usageId: usageRow.id,
      balanceUsd: this.pricing.decimalToString(updated.assistantBalanceUsd),
      totalSpentUsd: this.pricing.decimalToString(
        updated.assistantTotalSpentUsd,
      ),
      costUsd: this.pricing.decimalToString(params.costUsd),
    };
  }

  async grantSignupBonus(
    tx: Prisma.TransactionClient,
    userId: string,
  ): Promise<void> {
    await tx.user.update({
      where: { id: userId },
      data: { assistantBalanceUsd: SIGNUP_BONUS_USD },
    });
    await tx.assistantCreditLedger.create({
      data: {
        userId,
        amountUsd: SIGNUP_BONUS_USD,
        balanceAfterUsd: SIGNUP_BONUS_USD,
        source: AssistantCreditSource.SIGNUP_BONUS,
        description: 'Welcome bonus',
      },
    });
  }

  async grantAdminCredits(
    adminId: string,
    targetUserId: string,
    amountUsd: number,
    description?: string,
  ) {
    const amount = new Prisma.Decimal(amountUsd);
    const user = await this.prisma.user.findUnique({
      where: { id: targetUserId },
    });
    if (!user) throw new NotFoundException('User not found');

    const newBalance = user.assistantBalanceUsd.add(amount);

    const [updated] = await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: targetUserId },
        data: { assistantBalanceUsd: newBalance },
        select: {
          id: true,
          email: true,
          assistantBalanceUsd: true,
          assistantTotalSpentUsd: true,
        },
      }),
      this.prisma.assistantCreditLedger.create({
        data: {
          userId: targetUserId,
          amountUsd: amount,
          balanceAfterUsd: newBalance,
          source: AssistantCreditSource.ADMIN_GRANT,
          description: description ?? 'Admin credit grant',
          createdByAdminId: adminId,
        },
      }),
    ]);

    return {
      userId: updated.id,
      email: updated.email,
      balanceUsd: this.pricing.decimalToString(updated.assistantBalanceUsd),
      totalSpentUsd: this.pricing.decimalToString(
        updated.assistantTotalSpentUsd,
      ),
    };
  }

  async listUsage(userId: string, query: ListAssistantUsageQuery) {
    const page = query.page ?? 1;
    const pageSize = Math.min(query.pageSize ?? 50, 200);
    const where: Prisma.AssistantUsageWhereInput = { userId };

    if (query.from || query.to) {
      where.createdAt = {
        ...(query.from && { gte: new Date(query.from) }),
        ...(query.to && { lte: new Date(query.to) }),
      };
    }
    if (query.modelId) where.modelId = query.modelId;

    const [items, total] = await this.prisma.$transaction([
      this.prisma.assistantUsage.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          model: { select: { displayName: true, providerModelId: true } },
        },
      }),
      this.prisma.assistantUsage.count({ where }),
    ]);

    return {
      items: items.map((row) => this.serializeUsage(row)),
      total,
      page,
      pageSize,
    };
  }

  async listUsageAdmin(query: ListAssistantUsageQuery) {
    const page = query.page ?? 1;
    const pageSize = Math.min(query.pageSize ?? 50, 200);
    const where: Prisma.AssistantUsageWhereInput = {};

    if (query.userId) where.userId = query.userId;
    if (query.modelId) where.modelId = query.modelId;
    if (query.from || query.to) {
      where.createdAt = {
        ...(query.from && { gte: new Date(query.from) }),
        ...(query.to && { lte: new Date(query.to) }),
      };
    }

    const [items, total] = await this.prisma.$transaction([
      this.prisma.assistantUsage.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          model: { select: { displayName: true, providerModelId: true } },
          user: { select: { id: true, email: true } },
        },
      }),
      this.prisma.assistantUsage.count({ where }),
    ]);

    return {
      items: items.map((row) => ({
        ...this.serializeUsage(row),
        user: row.user,
      })),
      total,
      page,
      pageSize,
    };
  }

  private serializeUsage(
    row: Prisma.AssistantUsageGetPayload<{
      include: { model: { select: { displayName: true; providerModelId: true } } };
    }>,
  ) {
    return {
      id: row.id,
      conversationId: row.conversationId,
      model: row.model,
      inputTokens: row.inputTokens,
      outputTokens: row.outputTokens,
      cacheReadTokens: row.cacheReadTokens,
      cacheWriteTokens: row.cacheWriteTokens,
      totalTokens: row.totalTokens,
      stepCount: row.stepCount,
      costUsd: this.pricing.decimalToString(row.costUsd),
      createdAt: row.createdAt,
    };
  }
}
