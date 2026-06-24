import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';

@Injectable()
export class VendorsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Search the vendor catalog for autocomplete (name match), with logos. */
  search(query?: string, take = 20) {
    const where: Prisma.VendorWhereInput = query
      ? { name: { contains: query, mode: 'insensitive' } }
      : {};
    return this.prisma.vendor.findMany({
      where,
      take,
      orderBy: { name: 'asc' },
      include: { defaultCategory: { select: { id: true, name: true } } },
    });
  }

  async findOne(id: string) {
    const vendor = await this.prisma.vendor.findUnique({
      where: { id },
      include: {
        defaultCategory: { select: { id: true, name: true } },
        alternatives: true,
      },
    });
    if (!vendor) throw new NotFoundException('Vendor not found');
    return vendor;
  }

  /** Cheaper / comparable alternatives, sorted by average monthly cost asc. */
  async alternatives(id: string) {
    const vendor = await this.findOne(id);
    return [...vendor.alternatives].sort(
      (a, b) =>
        Number(a.averageMonthlyUsd ?? 0) - Number(b.averageMonthlyUsd ?? 0),
    );
  }
}
