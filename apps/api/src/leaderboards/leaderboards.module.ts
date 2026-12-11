import { Controller, Get, Inject, Module, Query, Req } from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/auth.guard';
import { AuthModule } from '../auth/auth.module';
import { AuthService } from '../auth/auth.service';
import { SpeedModule } from '../speed/speed.module';
import { SpeedService } from '../speed/speed.service';
import { LeaderboardsService } from './leaderboards.service';

@Controller('leaderboards')
class LeaderboardsController {
  constructor(
    @Inject(LeaderboardsService) private readonly boards: LeaderboardsService,
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(SpeedService) private readonly speed: SpeedService,
  ) {}

  @Get('speed-configs')
  async configs(@Req() request: AuthenticatedRequest & { requestId: string }) {
    const configs = await this.speed.configs({});
    return {
      data: {
        items: configs.map(
          ({
            id,
            mode,
            timeLimitSec,
            wordTarget,
            punctuationEnabled,
            numbersEnabled,
            wordPoolVersion,
          }) => ({
            id,
            mode,
            timeLimitSec,
            wordTarget,
            punctuationEnabled,
            numbersEnabled,
            wordPoolVersion,
          }),
        ),
      },
      meta: { requestId: request.requestId },
    };
  }

  @Get()
  async list(
    @Query() query: Record<string, string>,
    @Req() request: AuthenticatedRequest & { requestId: string },
  ) {
    const principal = request.headers.authorization
      ? await this.auth.authenticate(request.headers.authorization)
      : null;
    return this.boards.list(
      query,
      request.requestId,
      principal?.userId ?? null,
    );
  }
}

@Module({
  imports: [AuthModule, SpeedModule],
  controllers: [LeaderboardsController],
  providers: [LeaderboardsService],
})
export class LeaderboardsModule {}
