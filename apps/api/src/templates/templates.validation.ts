import { HttpException } from '@nestjs/common';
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
  const { text, mode, preset } = input;
  if (
    typeof text !== 'string' ||
    text.length < 20 ||
    text.length > 5000 ||
    !/^[\x20-\x7e]+$/.test(text) ||
    !text.trim() ||
    /<\s*(?:\/?[a-z]|!|\?)[^>]*>/i.test(text)
  )
    invalidTemplate('Use 20–5,000 printable US-QWERTY characters without HTML');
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
