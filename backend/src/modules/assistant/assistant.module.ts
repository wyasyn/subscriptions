import { Module } from '@nestjs/common';
import { SubscriptionsModule } from '@/modules/subscriptions/subscriptions.module';
import { DashboardModule } from '@/modules/dashboard/dashboard.module';
import { VendorsModule } from '@/modules/vendors/vendors.module';
import { AssistantAdminController } from './assistant-admin.controller';
import { AssistantAdminService } from './assistant-admin.service';
import { AssistantController } from './assistant.controller';
import { AssistantModelCacheService } from './assistant-model-cache.service';
import { AssistantPricingService } from './assistant-pricing.service';
import { AssistantService } from './assistant.service';
import { AssistantWalletService } from './assistant-wallet.service';

@Module({
  imports: [SubscriptionsModule, DashboardModule, VendorsModule],
  controllers: [AssistantController, AssistantAdminController],
  providers: [
    AssistantService,
    AssistantWalletService,
    AssistantPricingService,
    AssistantAdminService,
    AssistantModelCacheService,
  ],
  exports: [AssistantWalletService],
})
export class AssistantModule {}
