import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiPropertyOptional, ApiProperty } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { CategoriesService } from './categories.service';

class CreateCategoryDto {
  @ApiProperty({ example: 'Gaming' })
  @IsString()
  @MaxLength(60)
  name!: string;

  @ApiPropertyOptional({ example: 'gamepad' })
  @IsOptional()
  @IsString()
  icon?: string;

  @ApiPropertyOptional({ example: '#a855f7' })
  @IsOptional()
  @IsString()
  color?: string;
}

@ApiTags('categories')
@ApiBearerAuth()
@Controller('categories')
export class CategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @Get()
  @ApiOperation({ summary: 'List system + custom categories' })
  findAll(@CurrentUser('id') userId: string) {
    return this.categories.findAll(userId);
  }

  @Post()
  @ApiOperation({ summary: 'Create a custom category' })
  create(@CurrentUser('id') userId: string, @Body() dto: CreateCategoryDto) {
    return this.categories.create(userId, dto.name, dto.icon, dto.color);
  }
}
