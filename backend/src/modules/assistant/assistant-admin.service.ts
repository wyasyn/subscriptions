import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { ActivityService } from '@/modules/activity/activity.service';
import { AssistantModelCacheService } from './assistant-model-cache.service';
import { AssistantPricingService } from './assistant-pricing.service';
import { AssistantWalletService } from './assistant-wallet.service';
import {
  CreateAiModelDto,
  ListAssistantUsageQuery,
  UpdateAiModelDto,
} from './dto/assistant-billing.dto';

@Injectable()
export class AssistantAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pricing: AssistantPricingService,
    private readonly wallet: AssistantWalletService,
    private readonly activity: ActivityService,
    private readonly modelCache: AssistantModelCacheService,
  ) {}

  async getStats() {
    const [
      totalRequests,
      spendAgg,
      balanceAgg,
      usersWithUsage,
      activeModel,
    ] = await Promise.all([
      this.prisma.assistantUsage.count(),
      this.prisma.assistantUsage.aggregate({ _sum: { costUsd: true } }),
      this.prisma.user.aggregate({ _sum: { assistantBalanceUsd: true } }),
      this.prisma.assistantUsage.groupBy({
        by: ['userId'],
        _count: true,
      }),
      Promise.resolve(this.modelCache.peekActive()),
    ]);

    const todayStart = new Date();
    todayStart.setUTCHours(0, 0, 0, 0);
    const requestsToday = await this.prisma.assistantUsage.count({
      where: { createdAt: { gte: todayStart } },
    });
    const spendToday = await this.prisma.assistantUsage.aggregate({
      where: { createdAt: { gte: todayStart } },
      _sum: { costUsd: true },
    });

    return {
      totalRequests,
      requestsToday,
      totalSpendUsd: this.pricing.decimalToString(
        spendAgg._sum.costUsd ?? new Prisma.Decimal(0),
      ),
      spendTodayUsd: this.pricing.decimalToString(
        spendToday._sum.costUsd ?? new Prisma.Decimal(0),
      ),
      totalBalanceOutstandingUsd: this.pricing.decimalToString(
        balanceAgg._sum.assistantBalanceUsd ?? new Prisma.Decimal(0),
      ),
      activeUsers: usersWithUsage.length,
      activeModel: activeModel
        ? {
            id: activeModel.id,
            providerModelId: activeModel.providerModelId,
            displayName: activeModel.displayName,
          }
        : null,
    };
  }

  listUsers(page = 1, pageSize = 50, search?: string) {
    const take = Math.min(pageSize, 200);
    const where: Prisma.UserWhereInput = search
      ? { email: { contains: search, mode: 'insensitive' } }
      : {};

    return this.prisma.$transaction(async (tx) => {
      const [users, total] = await Promise.all([
        tx.user.findMany({
          where,
          select: {
            id: true,
            email: true,
            name: true,
            assistantBalanceUsd: true,
            assistantTotalSpentUsd: true,
            assistantUsages: {
              orderBy: { createdAt: 'desc' },
              take: 1,
              select: { createdAt: true },
            },
          },
          orderBy: { createdAt: 'desc' },
          skip: (page - 1) * take,
          take,
        }),
        tx.user.count({ where }),
      ]);

      return {
        items: users.map((u) => ({
          id: u.id,
          email: u.email,
          name: u.name,
          balanceUsd: this.pricing.decimalToString(u.assistantBalanceUsd),
          totalSpentUsd: this.pricing.decimalToString(u.assistantTotalSpentUsd),
          lastUsageAt: u.assistantUsages[0]?.createdAt ?? null,
        })),
        total,
        page,
        pageSize: take,
      };
    });
  }

  listUsage(query: ListAssistantUsageQuery) {
    return this.wallet.listUsageAdmin(query);
  }

  async grantCredits(
    adminId: string,
    userId: string,
    amountUsd: number,
    description?: string,
  ) {
    const result = await this.wallet.grantAdminCredits(
      adminId,
      userId,
      amountUsd,
      description,
    );
    this.activity.record({
      userId: adminId,
      action: 'assistant.credits_granted',
      resourceType: 'user',
      resourceId: userId,
      description: `Granted $${amountUsd} assistant credits to ${result.email}`,
      metadata: { amountUsd, targetEmail: result.email },
    });
    return result;
  }

  listModels() {
    return this.prisma.aiModel.findMany({
      orderBy: [{ isActive: 'desc' }, { displayName: 'asc' }],
    });
  }

  async createModel(dto: CreateAiModelDto) {
    const data = {
      providerModelId: dto.providerModelId,
      displayName: dto.displayName,
      inputPricePerMillion: dto.inputPricePerMillion,
      outputPricePerMillion: dto.outputPricePerMillion,
      cacheReadPricePerMillion: dto.cacheReadPricePerMillion ?? 0,
      cacheWritePricePerMillion: dto.cacheWritePricePerMillion ?? 0,
      isActive: false,
    };

    if (dto.activate) {
      const created = await this.prisma.$transaction(async (tx) => {
        await tx.aiModel.updateMany({ data: { isActive: false } });
        return tx.aiModel.create({ data: { ...data, isActive: true } });
      });
      this.modelCache.setActive(created);
      return created;
    }

    return this.prisma.aiModel.create({ data });
  }

  async updateModel(id: string, dto: UpdateAiModelDto) {
    const existing = await this.prisma.aiModel.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Model not found');

    const updated = await this.prisma.aiModel.update({
      where: { id },
      data: {
        ...(dto.displayName !== undefined && { displayName: dto.displayName }),
        ...(dto.inputPricePerMillion !== undefined && {
          inputPricePerMillion: dto.inputPricePerMillion,
        }),
        ...(dto.outputPricePerMillion !== undefined && {
          outputPricePerMillion: dto.outputPricePerMillion,
        }),
        ...(dto.cacheReadPricePerMillion !== undefined && {
          cacheReadPricePerMillion: dto.cacheReadPricePerMillion,
        }),
        ...(dto.cacheWritePricePerMillion !== undefined && {
          cacheWritePricePerMillion: dto.cacheWritePricePerMillion,
        }),
      },
    });

    if (updated.isActive) {
      this.modelCache.setActive(updated);
    }

    return updated;
  }

  async activateModel(adminId: string, id: string) {
    const model = await this.prisma.aiModel.findUnique({ where: { id } });
    if (!model) throw new NotFoundException('Model not found');

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.aiModel.updateMany({ data: { isActive: false } });
      return tx.aiModel.update({
        where: { id },
        data: { isActive: true },
      });
    });

    this.modelCache.setActive(updated);

    this.activity.record({
      userId: adminId,
      action: 'assistant.model_activated',
      resourceType: 'assistant',
      resourceId: id,
      description: `Activated AI model ${updated.displayName} (${updated.providerModelId})`,
    });

    return updated;
  }

  async deleteModel(id: string) {
    const model = await this.prisma.aiModel.findUnique({ where: { id } });
    if (!model) throw new NotFoundException('Model not found');
    if (model.isActive) {
      throw new BadRequestException('Cannot delete the active model');
    }
    await this.prisma.aiModel.delete({ where: { id } });
    return { deleted: true };
  }
}
