import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpException,
  Inject,
  Post,
  Patch,
  Query,
  Req,
  Res,
  UseGuards,
  HttpStatus,
} from '@nestjs/common';
import { AuthService, type AuthPrincipal } from './auth.service';
import {
  ChangePasswordDto,
  EmailDto,
  LoginDto,
  RegisterDto,
  ResetPasswordDto,
  TokenDto,
  UpdateProfileDto,
  UpdateSettingsDto,
} from './auth.dto';
import { AccessGuard } from './auth.guard';
import { authError } from './auth.policy';

type RequestContext = {
  ip?: string;
  headers: { origin?: string };
  cookies?: Record<string, string>;
  requestId: string;
  principal?: AuthPrincipal;
};
type CookieResponse = {
  cookie(name: string, value: string, options: Record<string, unknown>): void;
  clearCookie(name: string, options: Record<string, unknown>): void;
  redirect(url: string): void;
};

const COOKIE_NAME = 'keycat-refresh';
const GOOGLE_STATE_COOKIE = 'keycat-google-state';
const cookieOptions = () => ({
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.WEB_ORIGIN?.startsWith('https://') || false,
  path: '/api/v1/auth',
  maxAge: 7 * 24 * 60 * 60_000,
});
const envelope = (data: unknown, request: RequestContext) => ({
  data,
  meta: { requestId: request.requestId },
});
const ipOf = (request: RequestContext) => request.ip || 'unknown';

function checkCookieOrigin(request: RequestContext): void {
  const expected = process.env.WEB_ORIGIN?.replace(/\/$/, '');
  if (!expected || request.headers.origin !== expected)
    throw authError(
      HttpStatus.FORBIDDEN,
      'CSRF_REJECTED',
      'Request origin denied',
    );
}

@Controller('auth')
export class AuthController {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}

  @Post('register')
  async register(@Body() body: RegisterDto, @Req() request: RequestContext) {
    return envelope(await this.auth.register(body, ipOf(request)), request);
  }

  @Post('verify-email')
  @HttpCode(200)
  async verifyEmail(@Body() body: TokenDto, @Req() request: RequestContext) {
    return envelope(await this.auth.verifyEmail(body.token), request);
  }

  @Post('resend-verification')
  @HttpCode(202)
  async resend(@Body() body: EmailDto, @Req() request: RequestContext) {
    return envelope(
      await this.auth.resendVerification(body.email, ipOf(request)),
      request,
    );
  }

  @Post('login')
  @HttpCode(200)
  async login(
    @Body() body: LoginDto,
    @Req() request: RequestContext,
    @Res({ passthrough: true }) response: CookieResponse,
  ) {
    return this.startSession(body, request, response);
  }

  @Post('admin/login')
  @HttpCode(200)
  async loginAdmin(
    @Body() body: LoginDto,
    @Req() request: RequestContext,
    @Res({ passthrough: true }) response: CookieResponse,
  ) {
    return this.startSession(body, request, response, true);
  }

  private async startSession(
    body: LoginDto,
    request: RequestContext,
    response: CookieResponse,
    requireAdmin = false,
  ) {
    if (request.headers.origin !== undefined) checkCookieOrigin(request);
    const result = await this.auth.login(body, ipOf(request), requireAdmin);
    response.cookie(COOKIE_NAME, result.refreshToken, cookieOptions());
    return envelope(
      { accessToken: result.accessToken, user: result.user },
      request,
    );
  }

  @Get('google')
  async googleStart(
    @Req() request: RequestContext,
    @Res() response: CookieResponse,
  ) {
    await this.auth.limitGoogleOAuth('start', ipOf(request));
    const { webOrigin } = this.auth.getGoogleConfig();
    const authData = this.auth.buildGoogleAuthUrl();
    if (!authData) {
      response.redirect(`${webOrigin}/login?oauthError=not_configured`);
      return;
    }
    this.setGoogleState(response, authData.state);
    response.redirect(authData.url);
  }

  private setGoogleState(response: CookieResponse, state: string) {
    response.cookie(GOOGLE_STATE_COOKIE, state, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.WEB_ORIGIN?.startsWith('https://') || false,
      path: '/api/v1/auth/google',
      maxAge: 10 * 60_000,
    });
  }

  @Post('google/link')
  @HttpCode(200)
  @UseGuards(AccessGuard)
  async googleLinkStart(
    @Req() request: RequestContext,
    @Res({ passthrough: true }) response: CookieResponse,
  ) {
    await this.auth.limitGoogleOAuth('start', ipOf(request));
    const { sessionId, emailVerified } = request.principal!;
    if (!emailVerified)
      throw authError(
        403,
        'EMAIL_UNVERIFIED',
        'Verify your email before linking Google',
      );
    if (!sessionId) throw authError(401, 'AUTH_INVALID', 'Session required');
    const authData = this.auth.buildGoogleAuthUrl(sessionId);
    if (!authData)
      throw authError(
        503,
        'GOOGLE_OAUTH_NOT_CONFIGURED',
        'Google login is not configured',
      );
    this.setGoogleState(response, authData.state);
    return envelope({ url: authData.url }, request);
  }

  @Get('google/callback')
  async googleCallback(
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Req() request: RequestContext,
    @Res() response: CookieResponse,
  ) {
    const { webOrigin } = this.auth.getGoogleConfig();
    const expectedState = request.cookies?.[GOOGLE_STATE_COOKIE];
    response.clearCookie(GOOGLE_STATE_COOKIE, { path: '/api/v1/auth/google' });
    const linkSessionId =
      expectedState && this.auth.verifyGoogleLinkState(expectedState);
    const failurePage = linkSessionId ? '/profile' : '/login';
    await this.auth.limitGoogleOAuth('callback', ipOf(request));
    if (
      typeof code !== 'string' ||
      !code ||
      !expectedState ||
      state !== expectedState ||
      (!linkSessionId && !/^[0-9a-f]{64}$/.test(expectedState))
    ) {
      response.redirect(`${webOrigin}${failurePage}?oauthError=failed`);
      return;
    }
    try {
      if (linkSessionId) {
        await this.auth.linkGoogleWithCode(linkSessionId, code);
        response.redirect(`${webOrigin}/profile?oauthLinked=1`);
        return;
      }
      const { refreshToken } = await this.auth.loginWithGoogleCode(code);
      response.cookie(COOKIE_NAME, refreshToken, cookieOptions());
      response.redirect(`${webOrigin}/dashboard`);
    } catch (error) {
      const code =
        error instanceof HttpException
          ? (error.getResponse() as { code?: string }).code
          : undefined;
      const reason =
        code === 'OAUTH_LINK_REQUIRED' ? 'link_required' : 'failed';
      response.redirect(`${webOrigin}${failurePage}?oauthError=${reason}`);
    }
  }

  @Post('refresh')
  @HttpCode(200)
  async refresh(
    @Req() request: RequestContext,
    @Res({ passthrough: true }) response: CookieResponse,
  ) {
    checkCookieOrigin(request);
    const result = await this.auth.refresh(request.cookies?.[COOKIE_NAME]);
    response.cookie(COOKIE_NAME, result.refreshToken, cookieOptions());
    return envelope(
      { accessToken: result.accessToken, user: result.user },
      request,
    );
  }

  @Post('logout')
  @HttpCode(200)
  async logout(
    @Req() request: RequestContext,
    @Res({ passthrough: true }) response: CookieResponse,
  ) {
    checkCookieOrigin(request);
    const result = await this.auth.logout(request.cookies?.[COOKIE_NAME]);
    response.clearCookie(COOKIE_NAME, cookieOptions());
    return envelope(result, request);
  }

  @Post('forgot-password')
  @HttpCode(202)
  async forgot(@Body() body: EmailDto, @Req() request: RequestContext) {
    return envelope(
      await this.auth.forgotPassword(body.email, ipOf(request)),
      request,
    );
  }

  @Post('reset-password')
  @HttpCode(200)
  async reset(@Body() body: ResetPasswordDto, @Req() request: RequestContext) {
    return envelope(await this.auth.resetPassword(body), request);
  }
}

@Controller('me')
export class MeController {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}

  @Get()
  @UseGuards(AccessGuard)
  async profile(@Req() request: RequestContext) {
    return envelope(await this.auth.getMe(request.principal!.userId), request);
  }

  @Patch()
  @UseGuards(AccessGuard)
  async updateProfile(
    @Body() body: UpdateProfileDto,
    @Req() request: RequestContext,
  ) {
    return envelope(
      await this.auth.updateProfile(request.principal!.userId, body),
      request,
    );
  }

  @Get('settings')
  @UseGuards(AccessGuard)
  async settings(@Req() request: RequestContext) {
    return envelope(
      await this.auth.getSettings(request.principal!.userId),
      request,
    );
  }

  @Patch('settings')
  @UseGuards(AccessGuard)
  async updateSettings(
    @Body() body: UpdateSettingsDto,
    @Req() request: RequestContext,
  ) {
    return envelope(
      await this.auth.updateSettings(request.principal!.userId, body),
      request,
    );
  }

  @Post('password')
  @HttpCode(200)
  @UseGuards(AccessGuard)
  async password(
    @Body() body: ChangePasswordDto,
    @Req() request: RequestContext,
    @Res({ passthrough: true }) response: CookieResponse,
  ) {
    const { userId, sessionId } = request.principal!;
    const { refreshToken, ...data } = await this.auth.changePassword(
      userId,
      sessionId!,
      body,
    );
    response.cookie(COOKIE_NAME, refreshToken, cookieOptions());
    return envelope(data, request);
  }

  @Delete('oauth/google')
  @UseGuards(AccessGuard)
  async unlinkGoogle(@Req() request: RequestContext) {
    return envelope(
      await this.auth.unlinkGoogle(request.principal!.userId),
      request,
    );
  }
}
