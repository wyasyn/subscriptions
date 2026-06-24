import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { ActivityService } from '@/modules/activity/activity.service';
import { ReferenceService } from '@/modules/reference/reference.service';
import { UpdateSettingsDto, UpdateUserDto } from './dto/update-user.dto';

const PUBLIC_SELECT = {
  id: true,
  email: true,
  name: true,
  role: true,
  country: true,
  baseCurrency: true,
  timezone: true,
  assistantBalanceUsd: true,
  assistantTotalSpentUsd: true,
  notificationPrefs: true,
  createdAt: true,
} satisfies Prisma.UserSelect;

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityService,
    private readonly reference: ReferenceService,
  ) {}

  async findById(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: PUBLIC_SELECT,
    });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  update(userId: string, dto: UpdateUserDto) {
    return this.prisma.user.update({
      where: { id: userId },
      data: { name: dto.name },
      select: PUBLIC_SELECT,
    });
  }

  async updateSettings(userId: string, dto: UpdateSettingsDto) {
    const data: Prisma.UserUpdateInput = {};
    if (dto.country) data.country = this.reference.assertCountry(dto.country);
    if (dto.baseCurrency) {
      data.baseCurrency = this.reference.assertCurrency(
        dto.baseCurrency,
        'baseCurrency',
      );
    }
    if (dto.timezone) data.timezone = this.reference.assertTimezone(dto.timezone);
    if (dto.notificationPrefs) {
      const current = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { notificationPrefs: true },
      });
      data.notificationPrefs = {
        ...((current?.notificationPrefs as object) ?? {}),
        ...dto.notificationPrefs,
      };
    }

    return this.prisma.user.update({
      where: { id: userId },
      data,
      select: PUBLIC_SELECT,
    });
  }

  // --- Admin operations ----------------------------------------------------

  /** Admin: list all users (paginated, optional email search). */
  async listAll(page = 1, pageSize = 50, search?: string) {
    const take = Math.min(pageSize, 200);
    const where: Prisma.UserWhereInput = search
      ? { email: { contains: search, mode: 'insensitive' } }
      : {};

    const [items, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        select: { ...PUBLIC_SELECT, _count: { select: { subscriptions: true } } },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * take,
        take,
      }),
      this.prisma.user.count({ where }),
    ]);
    return { items, total, page, pageSize: take };
  }

  /** Admin: promote/demote a user. Admins cannot demote themselves (avoids
   *  accidentally locking the last admin out). */
  async setRole(adminId: string, targetUserId: string, role: UserRole) {
    if (adminId === targetUserId && role !== UserRole.ADMIN) {
      throw new BadRequestException('You cannot remove your own admin role');
    }
    const target = await this.prisma.user.findUnique({
      where: { id: targetUserId },
    });
    if (!target) throw new NotFoundException('User not found');

    const updated = await this.prisma.user.update({
      where: { id: targetUserId },
      data: { role },
      select: PUBLIC_SELECT,
    });

    this.activity.record({
      userId: adminId,
      action: 'user.role_changed',
      resourceType: 'user',
      resourceId: targetUserId,
      description: `Role of ${target.email} changed ${target.role} -> ${role}`,
      metadata: { from: target.role, to: role, targetEmail: target.email },
    });
    return updated;
  }
}
