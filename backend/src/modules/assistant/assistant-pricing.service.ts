import { Injectable } from '@nestjs/common';
import { AiModel, Prisma } from '@prisma/client';

export interface TokenUsageSnapshot {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  totalTokens: number;
  stepCount: number;
}

@Injectable()
export class AssistantPricingService {
  computeCostUsd(model: AiModel, usage: TokenUsageSnapshot): Prisma.Decimal {
    const million = new Prisma.Decimal(1_000_000);
    const input = new Prisma.Decimal(usage.inputTokens).div(million).mul(model.inputPricePerMillion);
    const output = new Prisma.Decimal(usage.outputTokens)
      .div(million)
      .mul(model.outputPricePerMillion);
    const cacheRead = new Prisma.Decimal(usage.cacheReadTokens)
      .div(million)
      .mul(model.cacheReadPricePerMillion);
    const cacheWrite = new Prisma.Decimal(usage.cacheWriteTokens)
      .div(million)
      .mul(model.cacheWritePricePerMillion);
    return input.add(output).add(cacheRead).add(cacheWrite);
  }

  /** Extract token counts from AI SDK generateText totalUsage. */
  extractUsage(totalUsage: {
    inputTokens?: number;
    outputTokens?: number;
    totalTokens?: number;
    inputTokenDetails?: {
      cacheReadTokens?: number;
      cacheWriteTokens?: number;
    };
  }, stepCount: number): TokenUsageSnapshot {
    const cacheRead = totalUsage.inputTokenDetails?.cacheReadTokens ?? 0;
    const cacheWrite = totalUsage.inputTokenDetails?.cacheWriteTokens ?? 0;
    const inputTokens = totalUsage.inputTokens ?? 0;
    const outputTokens = totalUsage.outputTokens ?? 0;
    return {
      inputTokens,
      outputTokens,
      cacheReadTokens: cacheRead,
      cacheWriteTokens: cacheWrite,
      totalTokens: totalUsage.totalTokens ?? inputTokens + outputTokens,
      stepCount,
    };
  }

  decimalToString(value: Prisma.Decimal): string {
    return value.toFixed(6);
  }
}
