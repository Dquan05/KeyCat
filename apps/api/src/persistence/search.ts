import { BadRequestException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from './prisma.service';

export function searchTerm(value: string | undefined): string {
  const term = value?.trim() ?? '';
  if (term.length > 100)
    throw new BadRequestException({
      code: 'INVALID_FILTER',
      message: 'Search accepts up to 100 characters',
    });
  return term;
}

export function searchMatch(column: Prisma.Sql, term: string): Prisma.Sql {
  const escaped = term.replace(/[\\%_]/g, '\\$&');
  const normalized = Prisma.sql`keycat_search_normalize(${column})`;
  return Prisma.sql`(${normalized} LIKE '%' || keycat_search_normalize(${escaped}) || '%'
    ${term.length >= 4 ? Prisma.sql`OR keycat_search_normalize(${term}) <% ${normalized}` : Prisma.empty})`;
}

export async function searchPageIds(
  db: PrismaService,
  filtered: Prisma.Sql,
  orderColumn: Prisma.Sql,
  ascending: boolean,
  page: { cursor?: string; limit: number },
) {
  const direction = ascending ? Prisma.sql`ASC` : Prisma.sql`DESC`;
  const compare = ascending ? Prisma.sql`>` : Prisma.sql`<`;
  const cursor = page.cursor ?? null;
  const rows = await db.$queryRaw<
    { id: string | null; missingCursor: boolean }[]
  >`
    WITH filtered AS MATERIALIZED (${filtered}),
    anchor AS (SELECT * FROM filtered WHERE id = ${cursor}::uuid)
    SELECT row.id, (${cursor}::uuid IS NOT NULL AND anchor.id IS NULL) AS "missingCursor"
    FROM (SELECT 1) input LEFT JOIN anchor ON true
    LEFT JOIN LATERAL (
      SELECT entry.id, entry.${orderColumn}
      FROM filtered entry
      WHERE ${cursor}::uuid IS NULL
        OR (entry.${orderColumn}, entry.id) ${compare} (anchor.${orderColumn}, anchor.id)
      ORDER BY entry.${orderColumn} ${direction}, entry.id ${direction}
      LIMIT ${page.limit + 1}
    ) row ON true
    ORDER BY row.${orderColumn} ${direction}, row.id ${direction}`;
  if (rows[0]?.missingCursor)
    throw new BadRequestException({
      code: 'INVALID_FILTER',
      message: 'Invalid cursor',
    });
  return rows.flatMap(({ id }) => (id ? [id] : []));
}
