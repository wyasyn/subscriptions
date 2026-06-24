import {
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  OnModuleInit,
} from '@nestjs/common';
import { AiModel } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';

/**
 * In-memory cache of the single active AiModel. Avoids a DB read on every
 * assistant request; invalidated when an admin changes model config.
 */
@Injectable()
export class AssistantModelCacheService implements OnModuleInit {
  private readonly logger = new Logger(AssistantModelCacheService.name);
  private cached: AiModel | null = null;

  constructor(private readonly prisma: PrismaService) {}

  async onModuleInit(): Promise<void> {
    await this.reload();
    if (this.cached) {
      this.logger.log(
        `Active model cached: ${this.cached.displayName} (${this.cached.providerModelId})`,
      );
    }
  }

  /** Load (or reload) the active model from the database into memory. */
  async reload(): Promise<AiModel | null> {
    this.cached = await this.prisma.aiModel.findFirst({
      where: { isActive: true },
    });
    return this.cached;
  }

  /** Update cache after an admin mutation that already returned the row. */
  setActive(model: AiModel): void {
    if (model.isActive) {
      this.cached = model;
    }
  }

  /** Return cached model or null (for read-only dashboards). */
  peekActive(): AiModel | null {
    return this.cached;
  }

  /** Return cached active model (no DB round-trip). */
  getActive(): AiModel {
    if (!this.cached) {
      throw new HttpException(
        'Assistant model not configured',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    return this.cached;
  }

  /** Use on cache miss (e.g. before module init finishes). */
  async getActiveOrReload(): Promise<AiModel> {
    if (this.cached) return this.cached;
    await this.reload();
    return this.getActive();
  }
}
