import { createHash, randomBytes } from 'node:crypto';
import {
  Inject,
  Injectable,
  HttpStatus,
  BadRequestException,
  ForbiddenException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import * as argon2 from 'argon2';
import * as jwt from 'jsonwebtoken';
import { activityDayKey } from '../persistence/activity-day';
import { PrismaService } from '../persistence/prisma.service';
import { requireMediaAssets } from '../media/media-paths';
import {
  AUTH_INVALID,
  AUTH_POLICY,
  AUTH_REQUIRED,
  authError,
  validatePassword,
} from './auth.policy';
import { EMAIL_SENDER, type EmailSender } from './email.sender';
import { DEFAULT_SHOP_ITEMS } from '../cat-house/shop-catalog';
import type { Prisma } from '../generated/prisma/client';
import type {
  ChangePasswordDto,
  LoginDto,
  RegisterDto,
  ResetPasswordDto,
  UpdateProfileDto,
  UpdateSettingsDto,
} from './auth.dto';

type Account = {
  id: string;
  email: string;
  username: string;
  role: 'MEMBER' | 'ADMIN';
  status: 'ACTIVE' | 'SUSPENDED' | 'DELETED';
  emailVerifiedAt: Date | null;
  avatarUrl?: string | null;
  displayName?: string | null;
};

export type AuthPrincipal = {
  userId: string;
  sessionId?: string;
  role: 'MEMBER' | 'ADMIN';
  emailVerified: boolean;
};

export type GoogleProfile = {
  sub: string;
  email: string;
  name: string | null;
  hostedDomain?: string;
};

function googleHostsEmail(profile: GoogleProfile): boolean {
  return profile.email.endsWith('@gmail.com') || !!profile.hostedDomain;
}

const ARGON2_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
} as const;
const GOOGLE_LINK_PURPOSE = 'google-link';
const GOOGLE_LINK_SECONDS = 10 * 60;

function uniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function newToken(): string {
  return randomBytes(32).toString('hex');
}

@Injectable()
export class AuthService implements OnModuleInit, OnModuleDestroy {
  private readonly jwtSecret: string;
  private cleanupTimer?: ReturnType<typeof setInterval>;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(EMAIL_SENDER) private readonly emailSender: EmailSender,
  ) {
    const secret = process.env.AUTH_JWT_SECRET;
    if (!secret || secret.length < 32 || secret.startsWith('replace-with'))
      throw new Error('AUTH_JWT_SECRET must contain at least 32 characters');
    this.jwtSecret = secret;
  }

  onModuleInit(): void {
    void this.pruneAuthRecords().catch(() => undefined);
    this.cleanupTimer = setInterval(
      () => void this.pruneAuthRecords().catch(() => undefined),
      60 * 60_000,
    );
    this.cleanupTimer.unref();
  }

  onModuleDestroy(): void {
    if (this.cleanupTimer) clearInterval(this.cleanupTimer);
  }

  async pruneAuthRecords(): Promise<void> {
    await this.prisma.authRateLimit.deleteMany({
      where: {
        windowStart: { lt: new Date(Date.now() - 2 * 24 * 60 * 60_000) },
      },
    });
    const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60_000);
    await this.prisma.verificationToken.deleteMany({
      where: { expiresAt: { lt: cutoff } },
    });
    // A rotated session may still refer to its predecessor, so prune leaves first.
    await this.prisma.$executeRaw`
      DELETE FROM refresh_sessions WHERE id IN (
        SELECT session.id FROM refresh_sessions session
        WHERE session.expires_at < ${cutoff}
          AND NOT EXISTS (SELECT 1 FROM refresh_sessions child WHERE child.rotated_from_id = session.id)
        ORDER BY session.expires_at LIMIT 1000
      )`;
  }

  private account(user: Account) {
    return {
      id: user.id,
      email: user.email,
      username: user.username,
      role: user.role,
      status: user.status,
      emailVerified: !!user.emailVerifiedAt,
      ...(user.avatarUrl ? { avatarUrl: user.avatarUrl } : {}),
      ...(user.displayName ? { displayName: user.displayName } : {}),
    };
  }

  private async profileView(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { oauthAccounts: { select: { provider: true } } },
    });
    if (!user) throw AUTH_INVALID();
    return {
      ...this.account(user),
      displayName: user.displayName,
      timezone: user.timezone,
      avatarUrl: user.avatarUrl || null,
      hasPassword: !!user.passwordHash,
      linkedProviders: user.oauthAccounts.map(({ provider }) => provider),
    };
  }

  getMe(userId: string) {
    return this.profileView(userId);
  }

  /**
   * Accepts an avatar from the active Shop catalog. Free items are always
   * allowed; paid items require a purchase entry. Re-sending the currently
   * equipped URL is accepted so profile edits never fail on a retired item.
   */
  private async assertAvatarAllowed(
    userId: string,
    avatarUrl: string,
    currentUrl: string | null,
  ): Promise<void> {
    if (avatarUrl === '' || avatarUrl === currentUrl) return;
    const rows = await this.prisma.shopItem.findMany({
      where: { category: 'AVATAR' },
      select: { key: true, price: true, active: true, configJson: true },
    });
    const imageOf = (config: unknown) =>
      config && typeof config === 'object' && !Array.isArray(config)
        ? (config as Record<string, unknown>).imageUrl
        : undefined;
    const stored = rows.find(
      (row) => row.active && imageOf(row.configJson) === avatarUrl,
    );
    // Before the Shop table is seeded, fall back to the built-in catalog.
    const fallback = rows.length
      ? undefined
      : DEFAULT_SHOP_ITEMS.find(
          (item) =>
            item.category === 'AVATAR' &&
            imageOf(item.configJson) === avatarUrl,
        );
    const item = stored ?? fallback;
    if (!item)
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Avatar is not available',
      });
    if (item.price <= 0) return;
    const owned = await this.prisma.fishEntry.findUnique({
      where: { userId_avatarKey: { userId, avatarKey: item.key } },
      select: { id: true },
    });
    if (!owned)
      throw new ForbiddenException({
        code: 'AVATAR_NOT_OWNED',
        message: 'Avatar is not owned',
      });
  }

  async updateProfile(userId: string, dto: UpdateProfileDto) {
    if (Object.values(dto).some((value) => value === null))
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Null profile field',
      });
    if (dto.timezone?.trim()) {
      try {
        new Intl.DateTimeFormat('en', { timeZone: dto.timezone.trim() });
      } catch {
        throw new BadRequestException({
          code: 'VALIDATION_ERROR',
          message: 'Invalid timezone',
        });
      }
    }
    if (dto.avatarUrl !== undefined) {
      const current = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { avatarUrl: true },
      });
      if (!current) throw AUTH_INVALID();
      await this.assertAvatarAllowed(userId, dto.avatarUrl, current.avatarUrl);
    }
    await this.prisma.$transaction(async (tx) => {
      await requireMediaAssets(tx, [dto.avatarUrl]);
      await tx.user.update({
        where: { id: userId },
        data: {
          ...(dto.displayName !== undefined
            ? { displayName: dto.displayName.trim() || null }
            : {}),
          ...(dto.timezone !== undefined
            ? { timezone: dto.timezone.trim() || null }
            : {}),
          ...(dto.avatarUrl !== undefined
            ? { avatarUrl: dto.avatarUrl || null }
            : {}),
        },
      });
    });
    return this.profileView(userId);
  }

  private settingsView(row: {
    uiLanguage: string;
    themeKey: string;
    typingFont: string | null;
    fontSize: number | null;
    showKeyboard: boolean;
    showHands: boolean;
    soundEnabled: boolean;
  }) {
    return {
      uiLanguage: row.uiLanguage,
      theme: row.themeKey,
      typingFont: row.typingFont ?? 'monospace',
      fontSize: row.fontSize ?? 24,
      showKeyboard: row.showKeyboard,
      showHands: row.showHands,
      soundEnabled: row.soundEnabled,
    };
  }

  async getSettings(userId: string) {
    const row = await this.prisma.userSettings.upsert({
      where: { userId },
      create: { userId },
      update: {},
    });
    return this.settingsView(row);
  }

  async updateSettings(userId: string, dto: UpdateSettingsDto) {
    if (Object.values(dto).some((value) => value === null))
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Null settings field',
      });
    const { theme, ...rest } = dto;
    const row = await this.prisma.userSettings.upsert({
      where: { userId },
      create: {
        userId,
        ...rest,
        ...(theme !== undefined ? { themeKey: theme } : {}),
      },
      update: { ...rest, ...(theme !== undefined ? { themeKey: theme } : {}) },
    });
    return this.settingsView(row);
  }

  private async limit(
    action: string,
    email: string,
    ip: string,
    maximum: number,
    windowMs: number,
  ): Promise<void> {
    const windowStart = new Date(Math.floor(Date.now() / windowMs) * windowMs);
    const keyHash = hashToken(
      `${action}|${email}|${ip}|${windowStart.toISOString()}`,
    );
    const rows = await this.prisma.$queryRaw<{ count: number }[]>`
      INSERT INTO auth_rate_limits (key_hash, window_start, count)
      VALUES (${keyHash}, ${windowStart}, 1)
      ON CONFLICT (key_hash) DO UPDATE SET count = auth_rate_limits.count + 1
      RETURNING count`;
    if (rows[0]?.count > maximum)
      throw authError(
        HttpStatus.TOO_MANY_REQUESTS,
        'RATE_LIMITED',
        'Please try again later',
      );
  }

  async register(dto: RegisterDto, ip: string) {
    const email = dto.email.trim().toLowerCase();
    validatePassword(dto.password);
    await this.limit(
      'register',
      email,
      ip,
      AUTH_POLICY.mailLimit,
      AUTH_POLICY.mailWindowMs,
    );
    const passwordHash = await argon2.hash(dto.password, ARGON2_OPTIONS);
    const token = newToken();
    let user;
    try {
      user = await this.prisma.$transaction(async (tx) => {
        const created = await tx.user.create({
          data: { email, username: dto.username.trim(), passwordHash },
        });
        await tx.verificationToken.create({
          data: {
            userId: created.id,
            purpose: 'VERIFY_EMAIL',
            tokenHash: hashToken(token),
            expiresAt: new Date(Date.now() + AUTH_POLICY.verifyMs),
          },
        });
        return created;
      });
    } catch (error) {
      if (
        typeof error === 'object' &&
        error &&
        'code' in error &&
        error.code === 'P2002'
      ) {
        throw authError(
          HttpStatus.CONFLICT,
          'EMAIL_EXISTS',
          'Email or username already exists',
        );
      }
      throw error;
    }
    await this.emailSender.sendVerification(email, token);
    return { ...this.account(user), verificationRequired: true };
  }

  async verifyEmail(token: string) {
    const record = await this.prisma.verificationToken.findUnique({
      where: { tokenHash: hashToken(token) },
    });
    if (
      !record ||
      record.purpose !== 'VERIFY_EMAIL' ||
      record.usedAt ||
      record.expiresAt <= new Date()
    ) {
      throw authError(
        HttpStatus.BAD_REQUEST,
        'TOKEN_INVALID',
        'Verification link is invalid or expired',
      );
    }
    const verifiedAt = new Date();
    await this.prisma.$transaction(async (tx) => {
      const used = await tx.verificationToken.updateMany({
        where: { id: record.id, usedAt: null, expiresAt: { gt: verifiedAt } },
        data: { usedAt: verifiedAt },
      });
      if (used.count !== 1)
        throw authError(
          HttpStatus.BAD_REQUEST,
          'TOKEN_INVALID',
          'Verification link is invalid or expired',
        );
      await tx.user.update({
        where: { id: record.userId },
        data: { emailVerifiedAt: verifiedAt },
      });
    });
    return { verifiedAt: verifiedAt.toISOString() };
  }

  async resendVerification(emailInput: string, ip: string) {
    const email = emailInput.trim().toLowerCase();
    await this.limit(
      'resend',
      email,
      ip,
      AUTH_POLICY.mailLimit,
      AUTH_POLICY.mailWindowMs,
    );
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (user && !user.emailVerifiedAt && user.status === 'ACTIVE') {
      const token = newToken();
      await this.prisma.verificationToken.create({
        data: {
          userId: user.id,
          purpose: 'VERIFY_EMAIL',
          tokenHash: hashToken(token),
          expiresAt: new Date(Date.now() + AUTH_POLICY.verifyMs),
        },
      });
      try {
        await this.emailSender.sendVerification(email, token);
      } catch {
        // The response must not reveal whether the email belongs to an account.
      }
    }
    return { accepted: true };
  }

  private issueAccessToken(user: Account, sessionId: string): string {
    return jwt.sign({ sid: sessionId, role: user.role }, this.jwtSecret, {
      algorithm: 'HS256',
      subject: user.id,
      expiresIn: AUTH_POLICY.accessSeconds,
    });
  }

  async login(dto: LoginDto, ip: string, requireAdmin = false) {
    const raw = (dto.identifier ?? dto.email ?? '').trim();
    if (!raw) throw AUTH_INVALID();
    const lookup = raw.toLowerCase();
    await this.limit(
      'login',
      lookup,
      ip,
      AUTH_POLICY.loginLimit,
      AUTH_POLICY.loginWindowMs,
    );
    const user = raw.includes('@')
      ? await this.prisma.user.findUnique({ where: { email: lookup } })
      : await this.prisma.user.findFirst({
          where: { username: { equals: raw, mode: 'insensitive' } },
        });
    if (
      !user ||
      !user.passwordHash ||
      !(await argon2.verify(user.passwordHash, dto.password))
    )
      throw AUTH_INVALID();
    if (requireAdmin && user.role !== 'ADMIN') throw AUTH_INVALID();
    if (user.status === 'SUSPENDED')
      throw authError(423, 'ACCOUNT_SUSPENDED', 'Account is suspended');
    if (user.status !== 'ACTIVE') throw AUTH_INVALID();
    const refreshToken = newToken();
    const { account, session } = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${user.id}::uuid FOR SHARE`;
      const account = await tx.user.findUnique({ where: { id: user.id } });
      if (requireAdmin && account?.role !== 'ADMIN') throw AUTH_INVALID();
      if (account?.status === 'SUSPENDED')
        throw authError(423, 'ACCOUNT_SUSPENDED', 'Account is suspended');
      if (
        account?.status !== 'ACTIVE' ||
        account.passwordHash !== user.passwordHash
      )
        throw AUTH_INVALID();
      const session = await tx.refreshSession.create({
        data: {
          userId: account.id,
          tokenHash: hashToken(refreshToken),
          expiresAt: new Date(Date.now() + AUTH_POLICY.refreshMs),
        },
      });
      return { account, session };
    });
    await this.recordOnlineDay(account);
    return {
      accessToken: this.issueAccessToken(account, session.id),
      refreshToken,
      user: this.account(account),
    };
  }

  getGoogleConfig() {
    const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
    const webOrigin = (
      process.env.WEB_ORIGIN?.trim() || 'http://127.0.0.1:5173'
    ).replace(/\/$/, '');
    const callbackUrl =
      process.env.GOOGLE_CALLBACK_URL?.trim() ||
      `${webOrigin}/api/v1/auth/google/callback`;
    return { clientId, clientSecret, webOrigin, callbackUrl };
  }

  buildGoogleAuthUrl(
    linkSessionId?: string,
  ): { url: string; state: string } | null {
    const { clientId, clientSecret, callbackUrl } = this.getGoogleConfig();
    if (!clientId || !clientSecret) return null;
    const state = linkSessionId
      ? jwt.sign(
          {
            purpose: GOOGLE_LINK_PURPOSE,
            nonce: newToken(),
          },
          this.jwtSecret,
          {
            algorithm: 'HS256',
            subject: linkSessionId,
            expiresIn: GOOGLE_LINK_SECONDS,
          },
        )
      : newToken();
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: callbackUrl,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      prompt: 'select_account',
    });
    return {
      url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
      state,
    };
  }

  verifyGoogleLinkState(state: string): string | null {
    try {
      const decoded = jwt.verify(state, this.jwtSecret, {
        algorithms: ['HS256'],
      });
      if (
        typeof decoded === 'string' ||
        decoded.purpose !== GOOGLE_LINK_PURPOSE ||
        typeof decoded.sub !== 'string'
      )
        return null;
      return decoded.sub;
    } catch {
      return null;
    }
  }

  async fetchGoogleProfile(code: string): Promise<GoogleProfile> {
    const { clientId, clientSecret, callbackUrl } = this.getGoogleConfig();
    if (!clientId || !clientSecret) {
      throw authError(
        503,
        'GOOGLE_OAUTH_NOT_CONFIGURED',
        'Google login is not configured on this server',
      );
    }

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      signal: AbortSignal.timeout(10_000),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: callbackUrl,
        grant_type: 'authorization_code',
      }),
    });
    if (!tokenRes.ok) throw AUTH_INVALID();
    const tokenJson = (await tokenRes.json()) as { access_token?: string };
    if (!tokenJson.access_token) throw AUTH_INVALID();

    const userRes = await fetch(
      'https://www.googleapis.com/oauth2/v3/userinfo',
      {
        headers: { Authorization: `Bearer ${tokenJson.access_token}` },
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (!userRes.ok) throw AUTH_INVALID();
    const profile = (await userRes.json()) as {
      sub?: string;
      email?: string;
      email_verified?: boolean;
      name?: string;
      hd?: string;
    };
    if (!profile.sub || !profile.email || !profile.email_verified)
      throw AUTH_INVALID();

    return {
      sub: profile.sub.trim(),
      email: profile.email.trim().toLowerCase(),
      name: profile.name?.trim().slice(0, 120) || null,
      hostedDomain: profile.hd,
    };
  }

  private async createGoogleUserWithAccount(
    tx: Prisma.TransactionClient,
    profile: GoogleProfile,
    now: Date,
  ) {
    const base =
      profile.email
        .split('@')[0]
        .replace(/[^a-zA-Z0-9_]/g, '')
        .slice(0, 24) || 'keycat';
    const suffix = newToken().slice(0, 6);
    return tx.user.create({
      data: {
        email: profile.email,
        username: `${base}_${suffix}`,
        displayName: profile.name,
        passwordHash: null,
        role: 'MEMBER',
        status: 'ACTIVE',
        emailVerifiedAt: googleHostsEmail(profile) ? now : null,
        oauthAccounts: {
          create: {
            provider: 'GOOGLE',
            providerAccountId: profile.sub,
            email: profile.email,
            lastUsedAt: now,
          },
        },
      },
    });
  }

  async limitGoogleOAuth(stage: 'start' | 'callback', ip: string) {
    return this.limit(
      `google_oauth_${stage}`,
      'oauth',
      ip,
      AUTH_POLICY.loginLimit * 2,
      AUTH_POLICY.loginWindowMs,
    );
  }

  async limitRewardCode(userId: string) {
    return this.limit('reward_code', userId, '', 15, 15 * 60_000);
  }

  async loginWithGoogleCode(code: string) {
    return this.loginWithGoogleProfile(await this.fetchGoogleProfile(code));
  }

  /**
   * Resolves a verified Google profile to a session. Matches immutable Google
   * `sub` first, then falls back to normalized email. If an existing local
   * account was never email-verified, clears its unverified passwordHash and
   * revokes old sessions/tokens to prevent account pre-hijacking.
   */
  async loginWithGoogleProfile(profile: GoogleProfile) {
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.createGoogleSession(profile);
      } catch (error) {
        const conflict =
          error instanceof Error && 'code' in error && error.code === 'P2034';
        if (attempt >= 4 || (!uniqueViolation(error) && !conflict)) throw error;
      }
    }
  }

  private async createGoogleSession(profile: GoogleProfile) {
    const now = new Date();
    const { user, refreshToken } = await this.prisma.$transaction(
      async (tx) => {
        const linked = await tx.oAuthAccount.findUnique({
          where: {
            provider_providerAccountId: {
              provider: 'GOOGLE',
              providerAccountId: profile.sub,
            },
          },
          include: { user: true },
        });

        let account = linked?.user ?? null;
        if (account) {
          if (account.status === 'SUSPENDED')
            throw authError(423, 'ACCOUNT_SUSPENDED', 'Account is suspended');
          if (account.status !== 'ACTIVE') throw AUTH_INVALID();
          await tx.oAuthAccount.update({
            where: { id: linked!.id },
            data: { email: profile.email, lastUsedAt: now },
          });
        } else {
          const existing = await tx.user.findUnique({
            where: { email: profile.email },
          });
          if (!existing) {
            account = await this.createGoogleUserWithAccount(tx, profile, now);
          } else {
            if (existing.status === 'SUSPENDED')
              throw authError(423, 'ACCOUNT_SUSPENDED', 'Account is suspended');
            if (existing.status !== 'ACTIVE') throw AUTH_INVALID();
            const alreadyHasGoogle = await tx.oAuthAccount.findUnique({
              where: {
                userId_provider: { userId: existing.id, provider: 'GOOGLE' },
              },
              select: { id: true },
            });
            if (alreadyHasGoogle)
              throw authError(
                HttpStatus.CONFLICT,
                'OAUTH_ALREADY_LINKED',
                'Another Google account is linked to this email',
              );

            if (
              existing.emailVerifiedAt ||
              existing.role !== 'MEMBER' ||
              !googleHostsEmail(profile)
            )
              throw authError(
                409,
                'OAUTH_LINK_REQUIRED',
                'Sign in to KeyCat and link Google from your profile',
              );

            {
              // Prevent pre-hijacking: discard unverified local password & tokens.
              account = await tx.user.update({
                where: { id: existing.id },
                data: {
                  emailVerifiedAt: now,
                  passwordHash: null,
                  ...(existing.displayName
                    ? {}
                    : { displayName: profile.name }),
                },
              });
              await tx.refreshSession.updateMany({
                where: { userId: existing.id, revokedAt: null },
                data: { revokedAt: now },
              });
              await tx.verificationToken.updateMany({
                where: { userId: existing.id, usedAt: null },
                data: { usedAt: now },
              });
            }

            await tx.oAuthAccount.create({
              data: {
                userId: account.id,
                provider: 'GOOGLE',
                providerAccountId: profile.sub,
                email: profile.email,
                lastUsedAt: now,
              },
            });
          }
        }

        const token = newToken();
        await tx.refreshSession.create({
          data: {
            userId: account.id,
            tokenHash: hashToken(token),
            expiresAt: new Date(now.getTime() + AUTH_POLICY.refreshMs),
          },
        });
        return { user: account, refreshToken: token };
      },
      { isolationLevel: 'Serializable' },
    );

    await this.recordOnlineDay(user);
    return { refreshToken, user: this.account(user) };
  }

  async linkGoogleWithCode(sessionId: string, code: string) {
    const profile = await this.fetchGoogleProfile(code);
    return this.linkGoogleProfile(sessionId, profile);
  }

  private async linkGoogleProfile(sessionId: string, profile: GoogleProfile) {
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const session = await tx.refreshSession.findUnique({
        where: { id: sessionId },
      });
      if (!session) throw AUTH_INVALID();
      const userId = session.userId;
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
      const cutoff = new Date(now.getTime() - AUTH_POLICY.refreshIdleMs);
      const [active] = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM refresh_sessions WHERE id = ${sessionId}::uuid
          AND revoked_at IS NULL AND expires_at > now()
          AND COALESCE(last_used_at, created_at) > ${cutoff}
        FOR SHARE`;
      if (!active) throw AUTH_INVALID();
      const user = await tx.user.findUnique({ where: { id: userId } });
      if (!user || user.status !== 'ACTIVE') throw AUTH_INVALID();
      if (!user.emailVerifiedAt)
        throw authError(
          403,
          'EMAIL_UNVERIFIED',
          'Verify your email before linking Google',
        );

      const byProviderId = await tx.oAuthAccount.findUnique({
        where: {
          provider_providerAccountId: {
            provider: 'GOOGLE',
            providerAccountId: profile.sub,
          },
        },
      });
      if (byProviderId) {
        if (byProviderId.userId === userId) {
          await tx.oAuthAccount.update({
            where: { id: byProviderId.id },
            data: { email: profile.email, lastUsedAt: now },
          });
          return;
        }
        throw authError(
          HttpStatus.CONFLICT,
          'OAUTH_ALREADY_LINKED',
          'This Google account is already linked to another user',
        );
      }

      const byUser = await tx.oAuthAccount.findUnique({
        where: { userId_provider: { userId, provider: 'GOOGLE' } },
      });
      if (byUser) {
        throw authError(
          HttpStatus.CONFLICT,
          'OAUTH_ALREADY_LINKED',
          'A Google account is already linked to your profile',
        );
      }

      await tx.oAuthAccount.create({
        data: {
          userId,
          provider: 'GOOGLE',
          providerAccountId: profile.sub,
          email: profile.email,
          lastUsedAt: now,
        },
      });
    });
  }

  async unlinkGoogle(userId: string) {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
      const user = await tx.user.findUnique({
        where: { id: userId },
        select: { passwordHash: true, status: true },
      });
      if (!user || user.status !== 'ACTIVE') throw AUTH_INVALID();
      if (!user.passwordHash) {
        throw authError(
          HttpStatus.CONFLICT,
          'PASSWORD_REQUIRED_TO_UNLINK',
          'Set a password before unlinking Google sign-in',
        );
      }
      await tx.oAuthAccount.deleteMany({
        where: { userId, provider: 'GOOGLE' },
      });
    });
    return this.profileView(userId);
  }

  async refresh(refreshToken: string | undefined) {
    if (!refreshToken) throw AUTH_REQUIRED();
    const record = await this.prisma.refreshSession.findUnique({
      where: { tokenHash: hashToken(refreshToken) },
      include: { user: true },
    });
    if (!record) throw AUTH_INVALID();
    if (record.revokedAt) {
      await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM users WHERE id = ${record.userId}::uuid FOR UPDATE`;
        await tx.$executeRaw`
          WITH RECURSIVE descendants(id) AS (
            SELECT id FROM refresh_sessions WHERE rotated_from_id = ${record.id}::uuid
            UNION ALL
            SELECT child.id FROM refresh_sessions child JOIN descendants parent ON child.rotated_from_id = parent.id
          )
          UPDATE refresh_sessions SET revoked_at = now()
          WHERE id IN (SELECT id FROM descendants) AND revoked_at IS NULL`;
      });
      throw AUTH_INVALID();
    }
    const now = new Date();
    if (this.sessionExpired(record, now)) {
      await this.prisma.refreshSession.updateMany({
        where: { id: record.id, revokedAt: null },
        data: { revokedAt: now },
      });
      throw AUTH_INVALID();
    }
    if (record.user.status === 'SUSPENDED')
      throw authError(423, 'ACCOUNT_SUSPENDED', 'Account is suspended');
    if (record.user.status !== 'ACTIVE') throw AUTH_INVALID();
    const nextToken = newToken();
    const next = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${record.userId}::uuid FOR SHARE`;
      const user = await tx.user.findUnique({
        where: { id: record.userId },
        select: { status: true },
      });
      if (user?.status !== 'ACTIVE') throw AUTH_INVALID();
      const changed = await tx.refreshSession.updateMany({
        where: { id: record.id, revokedAt: null },
        data: { revokedAt: now, lastUsedAt: now },
      });
      if (changed.count !== 1) throw AUTH_INVALID();
      return tx.refreshSession.create({
        data: {
          userId: record.userId,
          tokenHash: hashToken(nextToken),
          expiresAt: record.expiresAt,
          rotatedFromId: record.id,
        },
      });
    });
    await this.recordOnlineDay(record.user, now);
    return {
      accessToken: this.issueAccessToken(record.user, next.id),
      refreshToken: nextToken,
      user: this.account(record.user),
    };
  }

  async logout(refreshToken: string | undefined): Promise<{ loggedOut: true }> {
    if (refreshToken)
      await this.prisma.refreshSession.updateMany({
        where: { tokenHash: hashToken(refreshToken), revokedAt: null },
        data: { revokedAt: new Date() },
      });
    return { loggedOut: true };
  }

  async forgotPassword(emailInput: string, ip: string) {
    const email = emailInput.trim().toLowerCase();
    await this.limit(
      'forgot',
      email,
      ip,
      AUTH_POLICY.mailLimit,
      AUTH_POLICY.mailWindowMs,
    );
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (user && user.status === 'ACTIVE') {
      const token = newToken();
      await this.prisma.verificationToken.create({
        data: {
          userId: user.id,
          purpose: 'RESET_PASSWORD',
          tokenHash: hashToken(token),
          expiresAt: new Date(Date.now() + AUTH_POLICY.resetMs),
        },
      });
      try {
        await this.emailSender.sendReset(email, token);
      } catch {
        /* Generic response avoids account enumeration. */
      }
    }
    return { accepted: true };
  }

  async resetPassword(dto: ResetPasswordDto) {
    validatePassword(dto.newPassword);
    const record = await this.prisma.verificationToken.findUnique({
      where: { tokenHash: hashToken(dto.token) },
    });
    if (
      !record ||
      record.purpose !== 'RESET_PASSWORD' ||
      record.usedAt ||
      record.expiresAt <= new Date()
    ) {
      throw authError(
        HttpStatus.BAD_REQUEST,
        'TOKEN_INVALID',
        'Reset link is invalid or expired',
      );
    }
    const passwordHash = await argon2.hash(dto.newPassword, {
      type: argon2.argon2id,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
    });
    await this.prisma.$transaction(async (tx) => {
      const used = await tx.verificationToken.updateMany({
        where: { id: record.id, usedAt: null, expiresAt: { gt: new Date() } },
        data: { usedAt: new Date() },
      });
      if (used.count !== 1)
        throw authError(
          HttpStatus.BAD_REQUEST,
          'TOKEN_INVALID',
          'Reset link is invalid or expired',
        );
      await tx.user.update({
        where: { id: record.userId },
        data: { passwordHash },
      });
      await tx.refreshSession.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    });
    return { reset: true };
  }

  async changePassword(
    userId: string,
    sessionId: string,
    dto: ChangePasswordDto,
  ) {
    validatePassword(dto.newPassword);
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (
      !user ||
      (user.passwordHash
        ? !dto.currentPassword ||
          !(await argon2.verify(user.passwordHash, dto.currentPassword))
        : dto.currentPassword !== undefined)
    )
      throw AUTH_INVALID();
    const passwordHash = await argon2.hash(dto.newPassword, ARGON2_OPTIONS);
    const refreshToken = newToken();
    const session = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.user.updateMany({
        where: {
          id: userId,
          passwordHash: user.passwordHash,
          status: 'ACTIVE',
        },
        data: { passwordHash },
      });
      if (updated.count !== 1) throw AUTH_INVALID();
      const current = await tx.refreshSession.findUnique({
        where: { id: sessionId },
      });
      if (
        !current ||
        current.userId !== userId ||
        current.revokedAt ||
        this.sessionExpired(current, new Date())
      )
        throw AUTH_INVALID();
      await tx.refreshSession.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      return tx.refreshSession.create({
        data: {
          userId,
          tokenHash: hashToken(refreshToken),
          expiresAt: current.expiresAt,
        },
      });
    });
    return {
      changed: true,
      refreshToken,
      accessToken: this.issueAccessToken(user, session.id),
    };
  }

  private sessionExpired(
    session: { expiresAt: Date; createdAt: Date; lastUsedAt: Date | null },
    now: Date,
  ) {
    return (
      session.expiresAt <= now ||
      (session.lastUsedAt ?? session.createdAt).getTime() +
        AUTH_POLICY.refreshIdleMs <=
        now.getTime()
    );
  }

  async authenticate(header: string | undefined): Promise<AuthPrincipal> {
    if (!header?.startsWith('Bearer ')) throw AUTH_REQUIRED();
    let payload: jwt.JwtPayload;
    try {
      const decoded = jwt.verify(header.slice(7), this.jwtSecret, {
        algorithms: ['HS256'],
      });
      if (typeof decoded === 'string') throw new Error('Invalid token');
      payload = decoded;
    } catch {
      throw AUTH_INVALID();
    }
    if (typeof payload.sub !== 'string' || typeof payload.sid !== 'string')
      throw AUTH_INVALID();
    const session = await this.prisma.refreshSession.findUnique({
      where: { id: payload.sid },
      include: { user: true },
    });
    if (
      !session ||
      session.userId !== payload.sub ||
      session.revokedAt ||
      this.sessionExpired(session, new Date())
    )
      throw AUTH_INVALID();
    if (session.user.status === 'SUSPENDED')
      throw authError(423, 'ACCOUNT_SUSPENDED', 'Account is suspended');
    if (session.user.status !== 'ACTIVE') throw AUTH_INVALID();
    await this.recordOnlineDay(session.user);
    return {
      userId: session.userId,
      sessionId: session.id,
      role: session.user.role,
      emailVerified: !!session.user.emailVerifiedAt,
    };
  }

  private async recordOnlineDay(
    user: { id: string; onlineDay: Date | null },
    now = new Date(),
  ) {
    const day = activityDayKey(now);
    if (user.onlineDay?.toISOString().slice(0, 10) === day) return;
    // The row condition makes concurrent requests for the same day count once.
    await this.prisma.$executeRaw`
      UPDATE users SET online_day = ${day}::date,
        online_streak = CASE WHEN online_day = ${day}::date - 1 THEN online_streak + 1 ELSE 1 END
      WHERE id = ${user.id}::uuid AND status = 'ACTIVE' AND (online_day IS NULL OR online_day < ${day}::date)`;
  }

  requireStart(principal: AuthPrincipal | null): void {
    if (!principal) throw AUTH_REQUIRED();
    if (!principal.emailVerified)
      throw authError(
        HttpStatus.FORBIDDEN,
        'EMAIL_UNVERIFIED',
        'Verify email before starting practice',
      );
  }

  requireAdmin(principal: AuthPrincipal): void {
    if (principal.role !== 'ADMIN')
      throw authError(HttpStatus.FORBIDDEN, 'FORBIDDEN', 'Access denied');
  }

  requireOwner(principal: AuthPrincipal, ownerId: string): void {
    if (principal.userId !== ownerId)
      throw authError(
        HttpStatus.FORBIDDEN,
        'OWNERSHIP_REQUIRED',
        'Access denied',
      );
  }
}
