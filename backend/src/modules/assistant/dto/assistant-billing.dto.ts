import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDateString,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export class ListAssistantUsageQuery {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 50 })
  @IsOptional()
  @Type(() => Number)
  @Min(1)
  pageSize?: number = 50;

  @ApiPropertyOptional({ description: 'Admin only: filter by user id' })
  @IsOptional()
  @IsString()
  userId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  from?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  to?: string;

  @ApiPropertyOptional({ description: 'Filter by AI model id' })
  @IsOptional()
  @IsString()
  modelId?: string;
}

export class AddCreditsDto {
  @ApiProperty({ example: 5.0, description: 'USD amount to add' })
  @IsNumber({ maxDecimalPlaces: 6 })
  @IsPositive()
  amountUsd!: number;

  @ApiPropertyOptional({ example: 'Promotional top-up' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;
}

export class CreateAiModelDto {
  @ApiProperty({ example: 'anthropic/claude-haiku-4.5' })
  @IsString()
  @MaxLength(120)
  providerModelId!: string;

  @ApiProperty({ example: 'Claude Haiku 4.5' })
  @IsString()
  @MaxLength(120)
  displayName!: string;

  @ApiProperty({ example: 1.0, description: 'USD per 1M input tokens' })
  @IsNumber({ maxDecimalPlaces: 6 })
  @Min(0)
  inputPricePerMillion!: number;

  @ApiProperty({ example: 5.0, description: 'USD per 1M output tokens' })
  @IsNumber({ maxDecimalPlaces: 6 })
  @Min(0)
  outputPricePerMillion!: number;

  @ApiPropertyOptional({ example: 0.1 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 6 })
  @Min(0)
  cacheReadPricePerMillion?: number;

  @ApiPropertyOptional({ example: 1.25 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 6 })
  @Min(0)
  cacheWritePricePerMillion?: number;

  @ApiPropertyOptional({ description: 'Activate immediately after create' })
  @IsOptional()
  activate?: boolean;
}

export class UpdateAiModelDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  displayName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 6 })
  @Min(0)
  inputPricePerMillion?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 6 })
  @Min(0)
  outputPricePerMillion?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 6 })
  @Min(0)
  cacheReadPricePerMillion?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 6 })
  @Min(0)
  cacheWritePricePerMillion?: number;
}
