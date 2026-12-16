import { ApiError, apiMessage } from '../auth/auth-api';
import type { CopyKey, useT } from '../Locale';

const messages: Record<string, CopyKey> = {
  REWARD_CODE_INVALID: 'rewardCodeInvalid',
  REWARD_CODE_USED: 'rewardCodeUsed',
  REWARD_CODE_EXPIRED: 'rewardCodeExpired',
  REWARD_CODE_EXHAUSTED: 'rewardCodeExhausted',
  REWARD_CODE_EXISTS: 'rewardCodeExists',
  RATE_LIMITED: 'rewardCodeLimited',
};

export function rewardCodeMessage(error: unknown, t: ReturnType<typeof useT>) {
  const key = error instanceof ApiError ? messages[error.code] : undefined;
  return key ? t(key) : apiMessage(error);
}
