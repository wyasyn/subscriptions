import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, SubscriptionStatus } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import {
  CreateSubscriptionDto,
  ListSubscriptionsQuery,
  UpdateSubscriptionDto,
} from './dto/subscription.dto';

const INCLUDE = {
  vendor: { select: { id: true, name: true, logoUrl: true } },
  category: { select: { id: true, name: true, icon: true, color: true } },
} satisfies Prisma.SubscriptionInclude;

@Injectable()
export class SubscriptionsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: string, dto: CreateSubscriptionDto) {
    const start = new Date(dto.startDate);
    const nextRenewal = dto.nextRenewalDate
      ? new Date(dto.nextRenewalDate)
      : start;

    return this.prisma.subscription.create({
      data: {
        userId,
        name: dto.name,
        vendorId: dto.vendorId,
        categoryId: dto.categoryId,
        description: dto.description,
        logoUrl: dto.logoUrl,
        amount: new Prisma.Decimal(dto.amount),
        currency: dto.currency.toUpperCase(),
        billingCycle: dto.billingCycle,
        customIntervalDays: dto.customIntervalDays,
        startDate: start,
        nextRenewalDate: nextRenewal,
        status: dto.status ?? SubscriptionStatus.ACTIVE,
        paymentMethod: dto.paymentMethod,
        autoRenew: dto.autoRenew ?? true,
        reminderDaysBefore: dto.reminderDaysBefore ?? 3,
        url: dto.url,
        notes: dto.notes,
      },
      include: INCLUDE,
    });
  }

  async findAll(userId: string, query: ListSubscriptionsQuery) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;

    const where: Prisma.SubscriptionWhereInput = {
      userId,
      ...(query.status && { status: query.status }),
      ...(query.categoryId && { categoryId: query.categoryId }),
      ...(query.search && {
        name: { contains: query.search, mode: 'insensitive' },
      }),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.subscription.findMany({
        where,
        include: INCLUDE,
        orderBy: { nextRenewalDate: 'asc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.subscription.count({ where }),
    ]);

    return { items, total, page, pageSize };
  }

  async findOne(userId: string, id: string) {
    const sub = await this.prisma.subscription.findFirst({
      where: { id, userId },
      include: INCLUDE,
    });
    if (!sub) throw new NotFoundException('Subscription not found');
    return sub;
  }

  async update(userId: string, id: string, dto: UpdateSubscriptionDto) {
    await this.findOne(userId, id); // tenant ownership check

    const data: Prisma.SubscriptionUpdateInput = {
      ...(dto.name !== undefined && { name: dto.name }),
      ...(dto.description !== undefined && { description: dto.description }),
      ...(dto.logoUrl !== undefined && { logoUrl: dto.logoUrl }),
      ...(dto.amount !== undefined && { amount: new Prisma.Decimal(dto.amount) }),
      ...(dto.currency !== undefined && { currency: dto.currency.toUpperCase() }),
      ...(dto.billingCycle !== undefined && { billingCycle: dto.billingCycle }),
      ...(dto.customIntervalDays !== undefined && {
        customIntervalDays: dto.customIntervalDays,
      }),
      ...(dto.startDate !== undefined && { startDate: new Date(dto.startDate) }),
      ...(dto.nextRenewalDate !== undefined && {
        nextRenewalDate: new Date(dto.nextRenewalDate),
      }),
      ...(dto.status !== undefined && { status: dto.status }),
      ...(dto.paymentMethod !== undefined && { paymentMethod: dto.paymentMethod }),
      ...(dto.autoRenew !== undefined && { autoRenew: dto.autoRenew }),
      ...(dto.reminderDaysBefore !== undefined && {
        reminderDaysBefore: dto.reminderDaysBefore,
      }),
      ...(dto.url !== undefined && { url: dto.url }),
      ...(dto.notes !== undefined && { notes: dto.notes }),
      ...(dto.vendorId !== undefined && {
        vendor: dto.vendorId
          ? { connect: { id: dto.vendorId } }
          : { disconnect: true },
      }),
      ...(dto.categoryId !== undefined && {
        category: dto.categoryId
          ? { connect: { id: dto.categoryId } }
          : { disconnect: true },
      }),
    };

    return this.prisma.subscription.update({
      where: { id },
      data,
      include: INCLUDE,
    });
  }

  async remove(userId: string, id: string) {
    await this.findOne(userId, id);
    await this.prisma.subscription.delete({ where: { id } });
    return { success: true };
  }

  async setStatus(userId: string, id: string, status: SubscriptionStatus) {
    await this.findOne(userId, id);
    return this.prisma.subscription.update({
      where: { id },
      data: { status },
      include: INCLUDE,
    });
  }

  /** Records that the user actively used this subscription (for unused detection). */
  async touch(userId: string, id: string) {
    await this.findOne(userId, id);
    return this.prisma.subscription.update({
      where: { id },
      data: { lastUsedAt: new Date() },
      include: INCLUDE,
    });
  }

  async payments(userId: string, id: string) {
    await this.findOne(userId, id);
    return this.prisma.paymentRecord.findMany({
      where: { subscriptionId: id, userId },
      orderBy: { paidAt: 'desc' },
    });
  }
}
