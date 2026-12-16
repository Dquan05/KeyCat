import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Module,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  AccessGuard,
  AdminGuard,
  type AuthenticatedRequest,
} from '../auth/auth.guard';
import { AuthModule } from '../auth/auth.module';
import { AuthService } from '../auth/auth.service';
import { CatHouseService } from './cat-house.service';
import { RewardCodesService } from './reward-codes.service';

type RequestContext = AuthenticatedRequest & { requestId: string };

@Controller('me/cat-house')
@UseGuards(AccessGuard)
class CatHouseController {
  constructor(
    @Inject(CatHouseService) private readonly house: CatHouseService,
    @Inject(RewardCodesService) private readonly rewards: RewardCodesService,
    @Inject(AuthService) private readonly auth: AuthService,
  ) {}

  @Get()
  async get(@Req() request: RequestContext) {
    return {
      data: await this.house.getCollection(request.principal!.userId),
      meta: { requestId: request.requestId },
    };
  }

  @Post('avatars/:key/redeem')
  @HttpCode(200)
  async redeem(@Req() request: RequestContext, @Param('key') key: string) {
    return {
      data: await this.house.redeem(request.principal!.userId, key),
      meta: { requestId: request.requestId },
    };
  }

  @Post('items/:key/redeem')
  @HttpCode(200)
  async redeemItem(@Req() request: RequestContext, @Param('key') key: string) {
    return {
      data: await this.house.redeemItem(request.principal!.userId, key),
      meta: { requestId: request.requestId },
    };
  }

  @Patch('equip')
  async equip(@Req() request: RequestContext, @Body() body: unknown) {
    return {
      data: await this.house.equipItem(request.principal!.userId, body),
      meta: { requestId: request.requestId },
    };
  }

  @Post('reward-codes/redeem')
  @HttpCode(200)
  async redeemCode(@Req() request: RequestContext, @Body() body: unknown) {
    const userId = request.principal!.userId;
    await this.auth.limitRewardCode(userId);
    return {
      data: await this.rewards.redeem(userId, body),
      meta: { requestId: request.requestId },
    };
  }
}

@Controller('admin/reward-codes')
@UseGuards(AccessGuard, AdminGuard)
class AdminRewardCodesController {
  constructor(
    @Inject(RewardCodesService) private readonly rewards: RewardCodesService,
  ) {}

  @Get()
  list(@Req() request: RequestContext, @Query() query: Record<string, string>) {
    return this.rewards.list(query, request.requestId);
  }

  @Post()
  async create(@Req() request: RequestContext, @Body() body: unknown) {
    return {
      data: await this.rewards.create(
        request.principal!.userId,
        body,
        request.requestId,
      ),
      meta: { requestId: request.requestId },
    };
  }
}

@Module({
  imports: [AuthModule],
  controllers: [CatHouseController, AdminRewardCodesController],
  providers: [CatHouseService, RewardCodesService],
  exports: [CatHouseService],
})
export class CatHouseModule {}
