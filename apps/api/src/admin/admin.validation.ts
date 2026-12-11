import { HttpException } from '@nestjs/common';
import {
  isValidTypingText,
  normalizeTypingText,
} from '../../../../packages/typing-core/dist/index';
import { approvedSpeedConfig } from '../speed/speed.service';
import { requireUuid } from '../catalog/catalog.service';

export function invalid(message: string): never {
  throw new HttpException({ code: 'VALIDATION_ERROR', message }, 422);
}
export function conflict(message: string): never {
  throw new HttpException({ code: 'CONFLICT', message }, 409);
}
export function record(
  value: unknown,
  keys: readonly string[],
): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    invalid('Expected object');
  const data = value as Record<string, unknown>;
  if (Object.keys(data).some((key) => !keys.includes(key)))
    invalid('Unsupported field');
  return data;
}
export function string(value: unknown, name: string, max = 200): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max)
    invalid(`Invalid ${name}`);
  return value.trim();
}
export function optionalString(
  value: unknown,
  name: string,
  max = 200,
): string | null {
  if (value === null) return null;
  return string(value, name, max);
}
export function uuid(value: unknown): string {
  if (typeof value !== 'string') invalid('Invalid UUID');
  return requireUuid(value);
}
export function integer(
  value: unknown,
  name: string,
  min: number,
  max: number,
): number {
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < min ||
    value > max
  )
    invalid(`Invalid ${name}`);
  return value;
}
export function number(
  value: unknown,
  name: string,
  min: number,
  max: number,
): number {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < min ||
    value > max
  )
    invalid(`Invalid ${name}`);
  return value;
}
export function choice<T extends string>(
  value: unknown,
  name: string,
  values: readonly T[],
): T {
  if (typeof value !== 'string' || !values.includes(value as T))
    invalid(`Invalid ${name}`);
  return value as T;
}
export function boolean(value: unknown, name: string): boolean {
  if (typeof value !== 'boolean') invalid(`Invalid ${name}`);
  return value;
}
export function printableText(value: unknown): string {
  if (typeof value !== 'string')
    invalid('Content must be 20–5000 supported typing characters');
  const normalized = normalizeTypingText(value);
  if (
    normalized.length < 20 ||
    normalized.length > 5000 ||
    !normalized.trim() ||
    !isValidTypingText(normalized)
  )
    invalid(
      'Content must be 20–5000 printable US-QWERTY, code (Tab/Enter), or Vietnamese characters',
    );
  return normalized;
}
export function speed(input: Record<string, unknown>) {
  const mode = choice(input.mode, 'mode', ['TIME', 'WORDS'] as const);
  const timeLimitSec = input.timeLimitSec === null ? null : input.timeLimitSec;
  const wordTarget = input.wordTarget === null ? null : input.wordTarget;
  if (
    !approvedSpeedConfig({
      mode,
      timeLimitSec: timeLimitSec as number | null,
      wordTarget: wordTarget as number | null,
    })
  )
    invalid('Unsupported Speed preset');
  const punctuationEnabled = boolean(
    input.punctuationEnabled,
    'punctuationEnabled',
  );
  const numbersEnabled = boolean(input.numbersEnabled, 'numbersEnabled');
  return {
    mode,
    timeLimitSec: timeLimitSec as number | null,
    wordTarget: wordTarget as number | null,
    punctuationEnabled,
    numbersEnabled,
  };
}

export function safeUrl(
  value: unknown,
  name: string,
  allowInternal = false,
): string {
  const raw = string(value, name, 2048);
  if (allowInternal && /^\/(?!\/)[a-zA-Z0-9/_-]*$/.test(raw)) return raw;
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return invalid(`Invalid ${name}`);
  }
  if (
    parsed.protocol !== 'https:' ||
    parsed.username ||
    parsed.password ||
    !parsed.hostname.includes('.')
  )
    invalid(`Invalid ${name}`);
  return parsed.toString();
}
export function themeTokens(value: unknown): Record<string, string> {
  const data = record(value, ['background', 'surface', 'text', 'accent']);
  if (Object.keys(data).length !== 4) invalid('All theme tokens are required');
  return Object.fromEntries(
    Object.entries(data).map(([key, item]) => {
      if (typeof item !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(item))
        invalid(`Invalid ${key}`);
      return [key, item.toLowerCase()];
    }),
  );
}
