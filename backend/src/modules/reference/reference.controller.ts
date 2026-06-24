import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '@/common/decorators/public.decorator';
import { ReferenceService } from './reference.service';

@ApiTags('reference')
@Controller('reference')
export class ReferenceController {
  constructor(private readonly reference: ReferenceService) {}

  @Get('countries')
  @Public()
  @ApiOperation({
    summary:
      'List countries with default currency and timezone (for signup country picker)',
  })
  countries() {
    return this.reference.listCountries();
  }

  @Get('currencies')
  @Public()
  @ApiOperation({
    summary:
      'List all supported ISO 4217 currencies (signup, settings, subscriptions)',
  })
  currencies() {
    return this.reference.listCurrencies();
  }

  @Get('timezones')
  @Public()
  @ApiOperation({
    summary: 'List all supported IANA timezones (signup and settings)',
  })
  timezones() {
    return this.reference.listTimezones();
  }
}
