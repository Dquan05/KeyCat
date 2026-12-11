import { HttpException } from '@nestjs/common';
import {
  isValidTypingText,
  normalizeTypingText,
} from '../../../../packages/typing-core/dist/index';
import { approvedSpeedConfig } from '../speed/speed.service';

export function invalidTemplate(message: string): never {
  throw new HttpException({ code: 'VALIDATION_ERROR', message }, 422);
}

export function templateFields(value: unknown, allowed: string[]) {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    invalidTemplate('Expected an object');
  const fields = value as Record<string, unknown>;
  if (Object.keys(fields).some((field) => !allowed.includes(field)))
    invalidTemplate('Unsupported template field');
  return fields;
}

export function templateTitle(value: unknown) {
  if (typeof value !== 'string' || !value.trim() || value.length > 200)
    invalidTemplate('Invalid title');
  return value.trim();
}

export type TemplateContent =
  { text: string } | { text: string; mode: 'TIME' | 'WORDS'; preset: number };

export function templateContent(
  value: unknown,
  type: 'TEXT' | 'GAME_CONTENT',
): TemplateContent {
  const input = templateFields(
    value,
    type === 'TEXT' ? ['text'] : ['text', 'mode', 'preset'],
  );
  const { text: rawText, mode, preset } = input;
  if (typeof rawText !== 'string')
    invalidTemplate(
      'Use 20–5,000 printable US-QWERTY, code, or Vietnamese characters without HTML',
    );
  const text = normalizeTypingText(rawText);
  if (
    text.length < 20 ||
    text.length > 5000 ||
    !isValidTypingText(text) ||
    (type === 'GAME_CONTENT' && /[\n\t]/.test(text)) ||
    !text.trim() ||
    /<\s*(?:\/?(?:script|style|iframe|object|embed|svg|img|div|span|a|p|body|html)|!|\?)[^>]*>/i.test(
      text,
    )
  )
    invalidTemplate(
      'Use 20–5,000 printable US-QWERTY, code, or Vietnamese characters without HTML',
    );
  if (type === 'TEXT') return { text };
  if (
    (mode !== 'TIME' && mode !== 'WORDS') ||
    typeof preset !== 'number' ||
    !approvedSpeedConfig({
      mode,
      timeLimitSec: mode === 'TIME' ? preset : null,
      wordTarget: mode === 'WORDS' ? preset : null,
    })
  )
    invalidTemplate('Unsupported Speed Test preset');
  if (mode === 'WORDS' && (text.match(/[^ ]+/g)?.length ?? 0) < preset)
    invalidTemplate(`WORDS ${preset} requires at least ${preset} words`);
  return { text, mode, preset };
}
