import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Module,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  AccessGuard,
  AdminGuard,
  StartGuard,
  type AuthenticatedRequest,
} from '../auth/auth.guard';
import { AuthModule } from '../auth/auth.module';
import { PaymentsService } from './payments.service';

type Request = AuthenticatedRequest & { requestId: string };
const wrap = (data: unknown, req: Request) => ({
  data,
  meta: { requestId: req.requestId },
});

@Controller('payments')
class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Get('packages')
  @UseGuards(AccessGuard)
  async packages(@Req() req: Request) {
    return wrap(await this.payments.packages(), req);
  }

  @Post('orders')
  @UseGuards(AccessGuard, StartGuard)
  async start(
    @Req() req: Request,
    @Body('packageKey') key: unknown,
    @Headers('idempotency-key') requestKey?: string,
  ) {
    return wrap(
      await this.payments.start(req.principal!.userId, key, requestKey),
      req,
    );
  }

  @Get('orders')
  @UseGuards(AccessGuard)
  orders(@Req() req: Request, @Query() query: Record<string, string>) {
    return this.payments.orders(req.principal!.userId, query, req.requestId);
  }

  @Get('ledger')
  @UseGuards(AccessGuard)
  ledger(@Req() req: Request, @Query() query: Record<string, string>) {
    return this.payments.ledger(req.principal!.userId, query, req.requestId);
  }

  @Post('orders/:id/sandbox-complete')
  @HttpCode(200)
  @UseGuards(AccessGuard, StartGuard)
  async sandbox(@Param('id') id: string, @Req() req: Request) {
    return wrap(
      await this.payments.completeSandbox(req.principal!.userId, id),
      req,
    );
  }

  @Post('webhooks/payos')
  @HttpCode(200)
  webhook(@Body() value: unknown) {
    return this.payments.webhook(value);
  }
}

@Controller('admin/payment-orders')
@UseGuards(AccessGuard, AdminGuard)
class AdminPaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Get()
  orders(@Req() req: Request, @Query() query: Record<string, string>) {
    return this.payments.orders(undefined, query, req.requestId);
  }
}

@Module({
  imports: [AuthModule],
  providers: [PaymentsService],
  controllers: [PaymentsController, AdminPaymentsController],
})
export class PaymentsModule {}
