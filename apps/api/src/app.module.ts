import { Module } from '@nestjs/common';
import { HealthController } from './health.controller';
import { PersistenceModule } from './persistence/persistence.module';
import { AuthModule } from './auth/auth.module';
import { CatalogModule } from './catalog/catalog.module';
import { PracticeModule } from './practice/practice.module';
import { ProgressModule } from './progress/progress.module';
import { SpeedModule } from './speed/speed.module';
import { AdminModule } from './admin/admin.module';
import { TemplatesModule } from './templates/templates.module';
import { ExploreModule } from './explore/explore.module';
import { LeaderboardsModule } from './leaderboards/leaderboards.module';
import { CatHouseModule } from './cat-house/cat-house.module';

@Module({
  imports: [
    PersistenceModule,
    AuthModule,
    CatalogModule,
    ProgressModule,
    PracticeModule,
    SpeedModule,
    AdminModule,
    TemplatesModule,
    ExploreModule,
    LeaderboardsModule,
    CatHouseModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
