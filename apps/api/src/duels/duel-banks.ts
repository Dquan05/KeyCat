import { ConflictException, Injectable } from '@nestjs/common';
import { randomInt } from 'node:crypto';
import {
  isValidTypingText,
  normalizeTypingText,
} from '../../../../packages/typing-core/dist/index';
import { PrismaService } from '../persistence/prisma.service';
import type { Prisma } from '../generated/prisma/client';
import { integer, invalid, record } from './duel-rules';
import * as enEasy from './content/en/easy.json';
import * as enMedium from './content/en/medium.json';
import * as enHard from './content/en/hard.json';
import * as viEasy from './content/vi/easy.json';
import * as viMedium from './content/vi/medium.json';
import * as viHard from './content/vi/hard.json';

const defaults = {
  en: { easy: enEasy, medium: enMedium, hard: enHard },
  vi: { easy: viEasy, medium: viMedium, hard: viHard },
};
export const difficulties = ['easy', 'medium', 'hard'] as const;
export type RaceLanguage = keyof typeof defaults;

export function raceLanguage(value: unknown): RaceLanguage {
  if (value !== 'vi' && value !== 'en')
    throw invalid('Choose Vietnamese or English');
  return value;
}

function parseBank(value: unknown) {
  const input = record(value);
  const language = raceLanguage(input.language);
  const difficulty = difficulties.find((entry) => entry === input.difficulty);
  if (
    !difficulty ||
    !Array.isArray(input.entries) ||
    input.entries.length < 1 ||
    input.entries.length > 500
  )
    throw invalid('Each bank must contain between 1 and 500 entries');
  const entries = input.entries.map((raw: unknown, index: number) => {
    if (typeof raw !== 'string') throw invalid(`Invalid entry ${index + 1}`);
    const entry = normalizeTypingText(raw).trim();
    if (
      !isValidTypingText(entry) ||
      /[\t\n]/.test(entry) ||
      (language === 'en' && /[^\x20-\x7e]/.test(entry)) ||
      (difficulty === 'easy' &&
        (entry.length > 24 || !/^\p{Ll}+$/u.test(entry))) ||
      (difficulty === 'medium' && (entry.length < 30 || entry.length > 400)) ||
      (difficulty === 'hard' && (entry.length > 28 || /\s/.test(entry)))
    )
      throw invalid(`Invalid entry ${index + 1} in ${language}/${difficulty}`);
    return entry;
  });
  return { language, difficulty, entries: [...new Set(entries)] };
}

function parseImport(body: unknown) {
  const { banks } = record(body);
  if (!Array.isArray(banks) || banks.length < 1 || banks.length > 6)
    throw invalid('Choose one to six banks');
  const parsed = banks.map(parseBank);
  const keys = parsed.map((bank) => `${bank.language}/${bank.difficulty}`);
  if (new Set(keys).size !== keys.length)
    throw invalid('Duplicate bank in import');
  return parsed;
}

async function ensureBanks(db: Prisma.TransactionClient) {
  if ((await db.duelBank.count()) === 6) return;
  await db.duelBank.createMany({
    data: (['en', 'vi'] as const).flatMap((language) =>
      difficulties.map((difficulty) => ({
        language,
        difficulty,
        entries: defaults[language][difficulty],
      })),
    ),
    skipDuplicates: true,
  });
}

@Injectable()
export class DuelBanks {
  constructor(private readonly db: PrismaService) {}

  async list() {
    await ensureBanks(this.db);
    return {
      banks: await this.db.duelBank.findMany({
        orderBy: [{ language: 'asc' }, { difficulty: 'asc' }],
      }),
    };
  }

  async save(body: unknown) {
    const input = record(body);
    const bank = parseBank(input);
    const revision = integer(input.revision, 1, 2_147_483_647);
    await ensureBanks(this.db);
    const result = await this.db.duelBank.updateMany({
      where: { language: bank.language, difficulty: bank.difficulty, revision },
      data: { entries: bank.entries, revision: { increment: 1 } },
    });
    if (!result.count)
      throw new ConflictException({
        code: 'DUEL_CONFLICT',
        message: 'Reload the bank before editing it again',
      });
    return this.list();
  }

  async preview(body: unknown) {
    const { banks } = await this.list();
    return {
      banks: parseImport(body).map(({ language, difficulty, entries }) => {
        const current = new Set(
          banks.find(
            (bank) =>
              bank.language === language && bank.difficulty === difficulty,
          )!.entries,
        );
        const added = entries.filter((entry) => !current.has(entry)).length;
        if (current.size + added > 500)
          throw invalid('An imported bank would exceed 500 entries');
        return {
          language,
          difficulty,
          added,
          duplicates: entries.length - added,
        };
      }),
    };
  }

  async import(body: unknown) {
    const parsed = parseImport(body);
    await this.db.$transaction(async (tx) => {
      await ensureBanks(tx);
      for (const bank of parsed.sort((a, b) =>
        `${a.language}/${a.difficulty}`.localeCompare(
          `${b.language}/${b.difficulty}`,
        ),
      )) {
        const { language, difficulty } = bank;
        const [current] = await tx.$queryRaw<{ entries: string[] }[]>`
          SELECT entries FROM duel_banks WHERE language = ${language} AND difficulty = ${difficulty} FOR UPDATE`;
        const merged = [...new Set([...current.entries, ...bank.entries])];
        if (merged.length > 500)
          throw invalid('An imported bank would exceed 500 entries');
        await tx.duelBank.update({
          where: { language_difficulty: { language, difficulty } },
          data: { entries: merged, revision: { increment: 1 } },
        });
      }
    });
    return this.list();
  }
}

export async function raceTexts(
  db: Prisma.TransactionClient,
  language: RaceLanguage,
  count: number,
  quick: boolean,
) {
  await ensureBanks(db);
  const banks = await db.duelBank.findMany({ where: { language } });
  const stages = quick
    ? [...difficulties]
    : Array.from({ length: count }, () => difficulties[randomInt(3)]);
  const used = new Set<string>();
  const texts = stages.map((difficulty) => {
    const { entries } = banks.find((bank) => bank.difficulty === difficulty)!;
    if (difficulty === 'medium') {
      const unused = entries.filter((entry) => !used.has(entry));
      const choices = unused.length ? unused : entries;
      const entry = choices[randomInt(choices.length)];
      used.add(entry);
      return entry;
    }
    const minimum = difficulty === 'easy' ? 150 : 85;
    let text = entries[randomInt(entries.length)];
    while (text.length < minimum)
      text += ' ' + entries[randomInt(entries.length)];
    return text;
  });
  return { texts, difficulties: stages };
}
