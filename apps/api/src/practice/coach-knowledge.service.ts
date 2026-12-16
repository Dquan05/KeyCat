import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { requireUuid } from '../catalog/catalog.service';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../persistence/prisma.service';
import { type CoachInput, type Locale } from './assessment-coach';
import {
  GeminiCoachProvider,
  type CoachChannel,
  type CoachSource,
} from './gemini-coach.provider';

const topics = ['home', 'top', 'bottom', 'numbers', 'accuracy'];
const fallbackSource = (input: CoachInput) => ({
  ref: input.guidance.ref,
  title: input.guidance.title,
  excerpt: input.guidance.evidence,
});

@Injectable()
export class CoachKnowledgeService {
  readonly provider = new GeminiCoachProvider();
  constructor(private readonly db: PrismaService) {}

  async retrieve(
    channel: CoachChannel,
    input: CoachInput,
    topic: string,
  ): Promise<CoachSource[]> {
    const tagQuery = [
      ...input.latest.keyErrors.map(({ key }) => key),
      topic,
    ].join(' OR ');
    const [ext] = await this.db.$queryRaw<{ schema: string }[]>`
      SELECT namespace.nspname AS schema FROM pg_extension ext
      JOIN pg_namespace namespace ON namespace.oid = ext.extnamespace WHERE ext.extname = 'vector'`;
    const extension =
      ext?.schema === 'extensions'
        ? Prisma.sql`extensions`
        : ext?.schema === 'public'
          ? Prisma.sql`public`
          : undefined;
    let vectorScore = Prisma.sql`0::float8`;
    if (extension) {
      const [indexed] = await this.db.$queryRaw<{ present: boolean }[]>`
        SELECT EXISTS(SELECT 1 FROM knowledge_chunks WHERE embedding_model = ${this.provider.embeddingModel}) AS present`;
      if (indexed?.present) {
        try {
          const [vector] = await this.provider.embed(
            channel,
            [`${input.guidance.title}: ${tagQuery}`],
            true,
          );
          vectorScore = Prisma.sql`CASE WHEN chunk.embedding_model = ${this.provider.embeddingModel}
            THEN COALESCE(1 - (chunk.embedding::${extension}.vector OPERATOR(${extension}.<=>) ${JSON.stringify(vector)}::${extension}.vector), 0)
            ELSE 0 END`;
        } catch {
          // Full-text and topic scoring still work if embeddings are unavailable.
        }
      }
    }
    const rows = await this.db.$queryRaw<CoachSource[]>`
      SELECT 'knowledge:' || chunk.id::text AS ref, doc.title, chunk.excerpt
      FROM knowledge_chunks chunk JOIN knowledge_documents doc ON doc.id = chunk.document_id
      WHERE doc.active AND doc.locale = ${input.locale}
      ORDER BY ((doc.topic = ${topic})::int + ts_rank(chunk.terms, websearch_to_tsquery('simple', ${tagQuery})) + ${vectorScore}) DESC,
        doc.updated_at DESC, chunk.id ASC LIMIT 3`;
    return rows.length ? rows : [fallbackSource(input)];
  }

  async list() {
    return this.db.$queryRaw<
      {
        id: string;
        title: string;
        topic: string;
        locale: Locale;
        updatedAt: Date;
        active: boolean;
        excerpts: string[];
      }[]
    >`
      SELECT doc.id, doc.title, doc.topic, doc.locale, doc.updated_at AS "updatedAt", doc.active,
        array_agg(chunk.excerpt ORDER BY chunk.position) AS excerpts
      FROM knowledge_documents doc JOIN knowledge_chunks chunk ON chunk.document_id = doc.id
      GROUP BY doc.id ORDER BY doc.updated_at DESC, doc.id DESC LIMIT 100`;
  }

  async save(
    body: unknown,
    actor: { userId: string; requestId: string },
    requestedId?: string,
  ) {
    const row =
      body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
    const title = typeof row.title === 'string' ? row.title.trim() : '';
    const { topic, locale, active } = row;
    const excerpts =
      typeof row.text === 'string'
        ? row.text
            .split(/\r?\n(?:\s*\r?\n)+/)
            .map((part) => part.trim())
            .filter(Boolean)
        : [];
    if (
      !title ||
      title.length > 160 ||
      typeof topic !== 'string' ||
      !topics.includes(topic) ||
      (locale !== 'vi' && locale !== 'en') ||
      typeof active !== 'boolean' ||
      !excerpts.length ||
      excerpts.length > 8 ||
      excerpts.some((text) => text.length > 1500)
    )
      throw new BadRequestException(
        'Provide title, language, topic and 1–8 paragraphs of up to 1500 characters',
      );
    const id = requestedId ? requireUuid(requestedId) : randomUUID();
    await this.db.$transaction(async (tx) => {
      if (requestedId) {
        const updated = await tx.$executeRaw`UPDATE knowledge_documents
          SET title = ${title}, locale = ${locale}, topic = ${topic}, active = ${active}, updated_at = now()
          WHERE id = ${id}::uuid`;
        if (!updated) throw new NotFoundException();
        await tx.$executeRaw`DELETE FROM knowledge_chunks WHERE document_id = ${id}::uuid`;
      } else {
        await tx.$executeRaw`INSERT INTO knowledge_documents(id, title, locale, topic, active)
          VALUES (${id}::uuid, ${title}, ${locale}, ${topic}, ${active})`;
      }
      const chunks = excerpts.map(
        (excerpt, index) =>
          Prisma.sql`(${randomUUID()}::uuid, ${id}::uuid, ${index}, ${excerpt})`,
      );
      await tx.$executeRaw`INSERT INTO knowledge_chunks(id, document_id, position, excerpt) VALUES ${Prisma.join(chunks)}`;
      await tx.adminAuditLog.create({
        data: {
          actorId: actor.userId,
          requestId: actor.requestId,
          targetId: id,
          targetType: 'KNOWLEDGE_DOCUMENT',
          action: requestedId ? 'KNOWLEDGE_UPDATE' : 'KNOWLEDGE_CREATE',
          afterJson: { locale, topic, active, chunkCount: excerpts.length },
        },
      });
    });
    return { id };
  }

  async reindex(id: string) {
    requireUuid(id);
    const chunks = await this.db.$queryRaw<{ id: string; excerpt: string }[]>`
      SELECT id, excerpt FROM knowledge_chunks WHERE document_id = ${id}::uuid ORDER BY position`;
    if (!chunks.length) throw new NotFoundException();
    const vectors = await this.provider.embed(
      'admin',
      chunks.map(({ excerpt }) => excerpt),
      false,
    );
    return this.db.$transaction(async (tx) => {
      let updated = 0;
      for (const [index, chunk] of chunks.entries()) {
        updated += await tx.$executeRaw`UPDATE knowledge_chunks
          SET embedding = ARRAY(SELECT value::real FROM jsonb_array_elements_text(${JSON.stringify(vectors[index])}::jsonb)),
            embedding_model = ${this.provider.embeddingModel}
          WHERE id = ${chunk.id}::uuid`;
      }
      return { updated };
    });
  }
}
