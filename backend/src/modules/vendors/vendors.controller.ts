import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { VendorsService } from './vendors.service';

@ApiTags('vendors')
@ApiBearerAuth()
@Controller('vendors')
export class VendorsController {
  constructor(private readonly vendors: VendorsService) {}

  @Get()
  @ApiOperation({ summary: 'Search vendor catalog (logos, categories)' })
  @ApiQuery({ name: 'q', required: false })
  search(@Query('q') q?: string) {
    return this.vendors.search(q);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a vendor with alternatives' })
  findOne(@Param('id') id: string) {
    return this.vendors.findOne(id);
  }

  @Get(':id/alternatives')
  @ApiOperation({ summary: 'Cheaper / comparable alternatives' })
  alternatives(@Param('id') id: string) {
    return this.vendors.alternatives(id);
  }
}
