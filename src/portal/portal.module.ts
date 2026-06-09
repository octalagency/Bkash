import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { AutoMatcherService } from '../matcher/auto-matcher.service';
import { PortalController } from './portal.controller';
import { PortalPoller } from './portal.poller';
import { PortalScraper } from './portal.scraper';

@Module({
  imports: [ScheduleModule.forRoot()],
  controllers: [PortalController],
  providers: [PortalScraper, PortalPoller, AutoMatcherService],
  exports: [PortalScraper, PortalPoller, AutoMatcherService],
})
export class PortalModule {}
