import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CatHouseModule } from '../cat-house/cat-house.module';
import { MediaModule } from '../media/media.module';
import { AdminController } from './admin.controller';
import { AdminContentService } from './admin-content.service';
import { AdminOperationsService } from './admin-operations.service';
import { AdminShopController } from './admin-shop.controller';
import { AdminTemplateReviewController } from './admin-template-review.controller';
import { AdminTemplateReviewService } from './admin-template-review.service';
import { ModerationController } from './moderation.controller';
import { ModerationService } from './moderation.service';
import { PublicSiteController } from './public-site.controller';

@Module({
  imports: [AuthModule, CatHouseModule, MediaModule],
  controllers: [
    AdminController,
    AdminShopController,
    AdminTemplateReviewController,
    ModerationController,
    PublicSiteController,
  ],
  providers: [
    AdminContentService,
    AdminOperationsService,
    AdminTemplateReviewService,
    ModerationService,
  ],
})
export class AdminModule {}
