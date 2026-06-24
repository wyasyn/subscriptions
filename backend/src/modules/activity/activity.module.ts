import { Global, Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { ActivityController } from './activity.controller';
import { ActivityInterceptor } from './activity.interceptor';
import { ActivityService } from './activity.service';

/**
 * Global so any module (e.g. AuthService) can inject ActivityService to emit
 * explicit domain events, while the interceptor auto-captures HTTP mutations.
 */
@Global()
@Module({
  controllers: [ActivityController],
  providers: [
    ActivityService,
    { provide: APP_INTERCEPTOR, useClass: ActivityInterceptor },
  ],
  exports: [ActivityService],
})
export class ActivityModule {}
