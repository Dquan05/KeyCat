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
  Req,
  UseGuards,
} from '@nestjs/common';
import { AccessGuard, type AuthenticatedRequest } from '../auth/auth.guard';
import { AuthModule } from '../auth/auth.module';
import { CatHouseService } from './cat-house.service';

type RequestContext = AuthenticatedRequest & { requestId: string };

@Controller('me/cat-house')
@UseGuards(AccessGuard)
class CatHouseController {
  constructor(
    @Inject(CatHouseService) private readonly house: CatHouseService,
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
}

@Module({
  imports: [AuthModule],
  controllers: [CatHouseController],
  providers: [CatHouseService],
  exports: [CatHouseService],
})
export class CatHouseModule {}
