import { createHash } from 'node:crypto';
import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../persistence/prisma.service';
import { SPEED_GENERATOR_VERSION } from '../../../../packages/typing-core/dist/index';
import { SPEED_POOL_VERSION, SPEED_WORDS } from '../seed/speed-seed';
import {
  choice,
  conflict,
  integer,
  invalid,
  number,
  printableText,
  record,
  speed,
  string,
  uuid,
} from './admin.validation';

const hash = (text: string) => createHash('sha256').update(text).digest('hex');
const pool = SPEED_WORDS.join(' ');
const notFound = (): never => {
  throw new NotFoundException({
    code: 'NOT_FOUND',
    message: 'Resource not found',
  });
};
type Actor = { userId: string; requestId: string };

@Injectable()
export class AdminContentService {
  constructor(private readonly db: PrismaService) {}

  private audit(
    tx: Prisma.TransactionClient,
    actor: Actor,
    action: string,
    targetType: string,
    targetId: string,
    before: unknown,
    after: unknown,
  ) {
    return tx.adminAuditLog.create({
      data: {
        actorId: actor.userId,
        action,
        targetType,
        targetId,
        beforeJson: before as Prisma.InputJsonValue,
        afterJson: after as Prisma.InputJsonValue,
        requestId: actor.requestId,
      },
    });
  }
  courses(query: Record<string, string>) {
    record(query, ['status']);
    const status = query.status
      ? choice(query.status, 'status', [
          'DRAFT',
          'PUBLISHED',
          'ARCHIVED',
        ] as const)
      : undefined;
    return this.db.course.findMany({
      where: status ? { status } : {},
      orderBy: [{ title: 'asc' }, { id: 'asc' }],
    });
  }
  sections(query: Record<string, string>) {
    record(query, ['courseId']);
    return this.db.section.findMany({
      where: query.courseId ? { courseId: uuid(query.courseId) } : {},
      orderBy: [{ courseId: 'asc' }, { orderIndex: 'asc' }],
    });
  }
  lessons(query: Record<string, string>) {
    record(query, ['courseId', 'status']);
    const status = query.status
      ? choice(query.status, 'status', [
          'DRAFT',
          'PUBLISHED',
          'ARCHIVED',
        ] as const)
      : undefined;
    return this.db.lesson.findMany({
      where: {
        ...(query.courseId ? { courseId: uuid(query.courseId) } : {}),
        ...(status ? { status } : {}),
      },
      include: {
        practiceTarget: {
          include: {
            contentVersions: {
              orderBy: { versionNo: 'desc' },
              select: {
                id: true,
                versionNo: true,
                publishedAt: true,
                contentText: true,
                configJson: true,
              },
            },
          },
        },
      },
      orderBy: [{ courseId: 'asc' }, { courseOrdinal: 'asc' }],
    });
  }
  speedConfigs(query: Record<string, string>) {
    record(query, ['mode', 'status']);
    const mode = query.mode
      ? choice(query.mode, 'mode', ['TIME', 'WORDS'] as const)
      : undefined;
    const status = query.status
      ? choice(query.status, 'status', [
          'DRAFT',
          'PUBLISHED',
          'ARCHIVED',
        ] as const)
      : undefined;
    return this.db.speedTestConfig.findMany({
      where: { ...(mode ? { mode } : {}), ...(status ? { status } : {}) },
      include: {
        practiceTarget: {
          include: {
            contentVersions: {
              orderBy: { versionNo: 'desc' },
              select: {
                id: true,
                versionNo: true,
                publishedAt: true,
                configJson: true,
              },
            },
          },
        },
      },
      orderBy: { slug: 'asc' },
    });
  }

  async createCourse(body: unknown, actor: Actor) {
    const data = record(body, ['slug', 'title', 'locale', 'description']);
    const slug = string(data.slug, 'slug', 160);
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) invalid('Invalid slug');
    const title = string(data.title, 'title');
    const locale = choice(data.locale, 'locale', ['en', 'vi'] as const);
    const description =
      data.description === undefined || data.description === null
        ? null
        : string(data.description, 'description', 2000);
    return this.db.$transaction(async (tx) => {
      if (await tx.course.findUnique({ where: { slug } }))
        conflict('Course slug exists');
      const row = await tx.course.create({
        data: { slug, title, locale, description },
      });
      await this.audit(
        tx,
        actor,
        'COURSE_CREATE',
        'COURSE',
        row.id,
        {},
        { slug, title, locale },
      );
      return row;
    });
  }
  async patchCourse(id: string, body: unknown, actor: Actor) {
    uuid(id);
    const data = record(body, [
      'slug',
      'title',
      'locale',
      'description',
      'status',
    ]);
    if (!Object.keys(data).length) invalid('No changes');
    const change: Prisma.CourseUpdateInput = {};
    let nextSlug: string | undefined;
    if ('slug' in data) {
      nextSlug = string(data.slug, 'slug', 160);
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(nextSlug)) invalid('Invalid slug');
      change.slug = nextSlug;
    }
    if ('title' in data) change.title = string(data.title, 'title');
    if ('locale' in data)
      change.locale = choice(data.locale, 'locale', ['en', 'vi'] as const);
    if ('description' in data)
      change.description =
        data.description === null
          ? null
          : string(data.description, 'description', 2000);
    if ('status' in data)
      change.status = choice(data.status, 'status', [
        'DRAFT',
        'PUBLISHED',
        'ARCHIVED',
      ] as const);
    return this.db.$transaction(async (tx) => {
      const before = await tx.course.findUnique({ where: { id } });
      if (!before) return notFound();
      if (
        nextSlug &&
        nextSlug !== before.slug &&
        (await tx.course.findUnique({ where: { slug: nextSlug } }))
      )
        conflict('Course slug exists');
      if (
        change.status === 'PUBLISHED' &&
        !(await tx.lesson.count({
          where: { courseId: id, status: 'PUBLISHED' },
        }))
      )
        invalid('Course has no published lesson');
      const row = await tx.course.update({
        where: { id },
        data: {
          ...change,
          ...(change.status === 'PUBLISHED' && !before.publishedAt
            ? { publishedAt: new Date() }
            : {}),
        },
      });
      await this.audit(
        tx,
        actor,
        'COURSE_UPDATE',
        'COURSE',
        id,
        { title: before.title, status: before.status },
        { title: row.title, status: row.status },
      );
      return row;
    });
  }
  async createSection(body: unknown, actor: Actor) {
    const data = record(body, ['courseId', 'title', 'orderIndex']);
    const courseId = uuid(data.courseId),
      title = string(data.title, 'title'),
      orderIndex = integer(data.orderIndex, 'orderIndex', 1, 10000);
    return this.db.$transaction(async (tx) => {
      if (!(await tx.course.findUnique({ where: { id: courseId } })))
        return notFound();
      if (
        await tx.section.findUnique({
          where: { courseId_orderIndex: { courseId, orderIndex } },
        })
      )
        conflict('Section order exists');
      const row = await tx.section.create({
        data: { courseId, title, orderIndex },
      });
      await this.audit(
        tx,
        actor,
        'SECTION_CREATE',
        'SECTION',
        row.id,
        {},
        { courseId, title, orderIndex },
      );
      return row;
    });
  }
  async patchSection(id: string, body: unknown, actor: Actor) {
    uuid(id);
    const data = record(body, ['title', 'orderIndex']);
    if (!Object.keys(data).length) invalid('No changes');
    const change: Prisma.SectionUpdateInput = {};
    if ('title' in data) change.title = string(data.title, 'title');
    if ('orderIndex' in data)
      change.orderIndex = integer(data.orderIndex, 'orderIndex', 1, 10000);
    return this.db.$transaction(async (tx) => {
      const before = await tx.section.findUnique({ where: { id } });
      if (!before) return notFound();
      if (
        change.orderIndex &&
        change.orderIndex !== before.orderIndex &&
        (await tx.section.findUnique({
          where: {
            courseId_orderIndex: {
              courseId: before.courseId,
              orderIndex: change.orderIndex as number,
            },
          },
        }))
      )
        conflict('Section order exists');
      const row = await tx.section.update({ where: { id }, data: change });
      await this.audit(
        tx,
        actor,
        'SECTION_UPDATE',
        'SECTION',
        id,
        { title: before.title, orderIndex: before.orderIndex },
        { title: row.title, orderIndex: row.orderIndex },
      );
      return row;
    });
  }
  async createLesson(body: unknown, actor: Actor) {
    const data = record(body, [
      'courseId',
      'sectionId',
      'courseOrdinal',
      'slug',
      'title',
      'lessonType',
    ]);
    const courseId = uuid(data.courseId),
      sectionId = uuid(data.sectionId);
    const courseOrdinal = integer(
      data.courseOrdinal,
      'courseOrdinal',
      1,
      100000,
    );
    const slug = string(data.slug, 'slug', 160);
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) invalid('Invalid slug');
    const title = string(data.title, 'title');
    const lessonType = choice(data.lessonType, 'lessonType', [
      'INTRO',
      'KEY_DRILL',
      'REVIEW',
      'PRACTICE',
    ] as const);
    return this.db.$transaction(async (tx) => {
      if (!(await tx.section.findFirst({ where: { id: sectionId, courseId } })))
        return notFound();
      if (
        await tx.lesson.findFirst({
          where: { courseId, OR: [{ slug }, { courseOrdinal }] },
        })
      )
        conflict('Lesson slug or ordinal exists');
      const row = await tx.lesson.create({
        data: {
          courseId,
          sectionId,
          courseOrdinal,
          slug,
          title,
          lessonType,
          status: 'DRAFT',
          policyJson: {},
        },
      });
      await tx.practiceTarget.create({
        data: { kind: 'LESSON', lessonId: row.id },
      });
      await this.audit(
        tx,
        actor,
        'LESSON_CREATE',
        'LESSON',
        row.id,
        {},
        { courseId, courseOrdinal, slug, lessonType },
      );
      return row;
    });
  }
  async patchLesson(id: string, body: unknown, actor: Actor) {
    uuid(id);
    const data = record(body, [
      'title',
      'sectionId',
      'courseOrdinal',
      'lessonType',
      'contentText',
      'goalWpm',
      'minAccuracy',
      'minPassWpm',
      'status',
    ]);
    if (!Object.keys(data).length) invalid('No changes');
    const text =
      'contentText' in data ? printableText(data.contentText) : undefined;
    const title = 'title' in data ? string(data.title, 'title') : undefined;
    const sectionId = 'sectionId' in data ? uuid(data.sectionId) : undefined;
    const courseOrdinal =
      'courseOrdinal' in data
        ? integer(data.courseOrdinal, 'courseOrdinal', 1, 100000)
        : undefined;
    const lessonType =
      'lessonType' in data
        ? choice(data.lessonType, 'lessonType', [
            'INTRO',
            'KEY_DRILL',
            'REVIEW',
            'PRACTICE',
          ] as const)
        : undefined;
    const status =
      'status' in data
        ? choice(data.status, 'status', [
            'DRAFT',
            'PUBLISHED',
            'ARCHIVED',
          ] as const)
        : undefined;
    return this.db.$transaction(async (tx) => {
      const before = await tx.lesson.findUnique({
        where: { id },
        include: {
          practiceTarget: {
            include: {
              contentVersions: { orderBy: { versionNo: 'desc' }, take: 1 },
            },
          },
        },
      });
      if (!before?.practiceTarget) return notFound();
      if (
        sectionId &&
        !(await tx.section.findFirst({
          where: { id: sectionId, courseId: before.courseId },
        }))
      )
        invalid('Section belongs to another course');
      if (
        courseOrdinal &&
        courseOrdinal !== before.courseOrdinal &&
        (await tx.lesson.findUnique({
          where: {
            courseId_courseOrdinal: {
              courseId: before.courseId,
              courseOrdinal,
            },
          },
        }))
      )
        conflict('Lesson ordinal exists');
      const latest = before.practiceTarget.contentVersions[0];
      const isContentEdit = [
        'contentText',
        'goalWpm',
        'minAccuracy',
        'minPassWpm',
      ].some((key) => key in data);
      let draft = null;
      if (isContentEdit) {
        const contentText = text ?? latest?.contentText;
        if (!contentText) invalid('Content text required');
        const goalWpm =
          before.lessonType === 'INTRO'
            ? null
            : number(
                data.goalWpm ??
                  (latest?.configJson as Record<string, unknown> | undefined)
                    ?.goalWpm ??
                  before.goalWpm?.toNumber(),
                'goalWpm',
                1,
                300,
              );
        const minAccuracy =
          before.lessonType === 'INTRO'
            ? null
            : number(
                data.minAccuracy ??
                  (latest?.configJson as Record<string, unknown> | undefined)
                    ?.minAccuracy ??
                  before.minAccuracy?.toNumber(),
                'minAccuracy',
                0,
                100,
              );
        const minPassWpm =
          before.lessonType === 'INTRO'
            ? null
            : number(
                data.minPassWpm ??
                  (latest?.configJson as Record<string, unknown> | undefined)
                    ?.minPassWpm ??
                  before.minPassWpm?.toNumber(),
                'minPassWpm',
                1,
                300,
              );
        if (goalWpm !== null && minPassWpm !== null && minPassWpm > goalWpm)
          invalid('minPassWpm exceeds goalWpm');
        draft = await tx.contentVersion.create({
          data: {
            targetId: before.practiceTarget.id,
            versionNo: (latest?.versionNo ?? 0) + 1,
            contentKind: before.lessonType === 'INTRO' ? 'INTRO' : 'TEXT',
            contentText,
            contentHash: hash(contentText),
            configJson: {
              layout: 'US_QWERTY',
              scoringVersion:
                before.lessonType === 'INTRO' ? 'intro-v1' : 'lesson-v1',
              goalWpm,
              minAccuracy,
              minPassWpm,
            },
            createdById: actor.userId,
          },
        });
      }
      const row = await tx.lesson.update({
        where: { id },
        data: {
          ...(title ? { title } : {}),
          ...(sectionId ? { sectionId } : {}),
          ...(courseOrdinal ? { courseOrdinal } : {}),
          ...(lessonType ? { lessonType } : {}),
          ...(status ? { status } : {}),
        },
      });
      await this.audit(
        tx,
        actor,
        'LESSON_DRAFT',
        'LESSON',
        id,
        { title: before.title, courseOrdinal: before.courseOrdinal },
        {
          title: row.title,
          courseOrdinal: row.courseOrdinal,
          draftVersionId: draft?.id ?? null,
        },
      );
      return { ...row, draftVersionId: draft?.id ?? null };
    });
  }
  async publishLesson(id: string, body: unknown, actor: Actor) {
    uuid(id);
    const data = record(body, ['contentVersionId', 'expectedStatus']);
    const contentVersionId = uuid(data.contentVersionId);
    if (data.expectedStatus !== undefined)
      choice(data.expectedStatus, 'expectedStatus', [
        'DRAFT',
        'PUBLISHED',
      ] as const);
    return this.db.$transaction(async (tx) => {
      const row = await tx.lesson.findUnique({
        where: { id },
        include: { practiceTarget: true },
      });
      if (!row?.practiceTarget) return notFound();
      if (data.expectedStatus && row.status !== data.expectedStatus)
        conflict('Lesson status changed');
      const version = await tx.contentVersion.findFirst({
        where: { id: contentVersionId, targetId: row.practiceTarget.id },
      });
      if (!version) return notFound();
      if (
        version.publishedAt ||
        row.practiceTarget.currentContentVersionId === version.id
      )
        conflict('Version already published');
      const config = version.configJson as Record<string, unknown>;
      if (
        !version.contentText ||
        hash(version.contentText) !== version.contentHash ||
        (row.lessonType === 'INTRO') !== (version.contentKind === 'INTRO')
      )
        invalid('Invalid content version');
      const goalWpm =
        row.lessonType === 'INTRO'
          ? null
          : number(config.goalWpm, 'goalWpm', 1, 300);
      const minAccuracy =
        row.lessonType === 'INTRO'
          ? null
          : number(config.minAccuracy, 'minAccuracy', 0, 100);
      const minPassWpm =
        row.lessonType === 'INTRO'
          ? null
          : number(config.minPassWpm, 'minPassWpm', 1, 300);
      if (goalWpm !== null && minPassWpm !== null && minPassWpm > goalWpm)
        invalid('Invalid pass WPM');
      const published = await tx.contentVersion.updateMany({
        where: { id: version.id, publishedAt: null },
        data: { publishedAt: new Date() },
      });
      if (!published.count) conflict('Version already published');
      await tx.practiceTarget.update({
        where: { id: row.practiceTarget.id },
        data: { currentContentVersionId: version.id },
      });
      const updated = await tx.lesson.update({
        where: { id },
        data: { status: 'PUBLISHED', goalWpm, minAccuracy, minPassWpm },
      });
      await this.audit(
        tx,
        actor,
        'LESSON_PUBLISH',
        'LESSON',
        id,
        { versionId: row.practiceTarget.currentContentVersionId },
        { versionId: version.id },
      );
      return { ...updated, contentVersionId: version.id };
    });
  }
  async createSpeed(body: unknown, actor: Actor) {
    const data = record(body, [
      'slug',
      'mode',
      'timeLimitSec',
      'wordTarget',
      'punctuationEnabled',
      'numbersEnabled',
    ]);
    const slug = string(data.slug, 'slug', 160);
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) invalid('Invalid slug');
    const config = speed(data);
    return this.db.$transaction(async (tx) => {
      if (await tx.speedTestConfig.findUnique({ where: { slug } }))
        conflict('Speed config slug exists');
      const row = await tx.speedTestConfig.create({
        data: {
          slug,
          ...config,
          wordPoolVersion: SPEED_POOL_VERSION,
          generatorVersion: SPEED_GENERATOR_VERSION,
        },
      });
      await tx.practiceTarget.create({
        data: { kind: 'SPEED_TEST', speedConfigId: row.id },
      });
      await this.audit(
        tx,
        actor,
        'SPEED_CREATE',
        'SPEED_CONFIG',
        row.id,
        {},
        { slug, ...config },
      );
      return row;
    });
  }
  async patchSpeed(id: string, body: unknown, actor: Actor) {
    uuid(id);
    const data = record(body, [
      'mode',
      'timeLimitSec',
      'wordTarget',
      'punctuationEnabled',
      'numbersEnabled',
      'status',
    ]);
    if (!Object.keys(data).length) invalid('No changes');
    const status =
      'status' in data
        ? choice(data.status, 'status', ['ARCHIVED'] as const)
        : undefined;
    const configEdit = [
      'mode',
      'timeLimitSec',
      'wordTarget',
      'punctuationEnabled',
      'numbersEnabled',
    ].some((key) => key in data);
    return this.db.$transaction(async (tx) => {
      const row = await tx.speedTestConfig.findUnique({
        where: { id },
        include: {
          practiceTarget: {
            include: {
              contentVersions: { orderBy: { versionNo: 'desc' }, take: 1 },
            },
          },
        },
      });
      if (!row?.practiceTarget) return notFound();
      if (!configEdit) {
        const updated = await tx.speedTestConfig.update({
          where: { id },
          data: { status },
        });
        await this.audit(
          tx,
          actor,
          'SPEED_ARCHIVE',
          'SPEED_CONFIG',
          id,
          { status: row.status },
          { status: updated.status },
        );
        return { ...updated, draftVersionId: null };
      }
      const latest = row.practiceTarget.contentVersions[0];
      const prior = (latest?.configJson ?? {}) as Record<string, unknown>;
      const config = speed({
        mode: 'mode' in data ? data.mode : (prior.mode ?? row.mode),
        timeLimitSec:
          'timeLimitSec' in data
            ? data.timeLimitSec
            : 'timeLimitSec' in prior
              ? prior.timeLimitSec
              : row.timeLimitSec,
        wordTarget:
          'wordTarget' in data
            ? data.wordTarget
            : 'wordTarget' in prior
              ? prior.wordTarget
              : row.wordTarget,
        punctuationEnabled:
          'punctuationEnabled' in data
            ? data.punctuationEnabled
            : (prior.punctuationEnabled ?? row.punctuationEnabled),
        numbersEnabled:
          'numbersEnabled' in data
            ? data.numbersEnabled
            : (prior.numbersEnabled ?? row.numbersEnabled),
      });
      const draft = await tx.contentVersion.create({
        data: {
          targetId: row.practiceTarget.id,
          versionNo: (latest?.versionNo ?? 0) + 1,
          contentKind: 'SPEED_CONFIG',
          contentText: pool,
          contentHash: hash(pool),
          configJson: {
            ...config,
            preset:
              config.mode === 'TIME' ? config.timeLimitSec : config.wordTarget,
            wordPoolVersion: SPEED_POOL_VERSION,
            generatorVersion: SPEED_GENERATOR_VERSION,
          },
          createdById: actor.userId,
        },
      });
      if (status)
        await tx.speedTestConfig.update({ where: { id }, data: { status } });
      await this.audit(
        tx,
        actor,
        'SPEED_DRAFT',
        'SPEED_CONFIG',
        id,
        {},
        { draftVersionId: draft.id },
      );
      return { ...row, draftVersionId: draft.id };
    });
  }
  async publishSpeed(id: string, body: unknown, actor: Actor) {
    uuid(id);
    const data = record(body, ['contentVersionId']);
    const contentVersionId = uuid(data.contentVersionId);
    return this.db.$transaction(async (tx) => {
      const row = await tx.speedTestConfig.findUnique({
        where: { id },
        include: { practiceTarget: true },
      });
      if (!row?.practiceTarget) return notFound();
      const version = await tx.contentVersion.findFirst({
        where: { id: contentVersionId, targetId: row.practiceTarget.id },
      });
      if (!version) return notFound();
      if (
        version.publishedAt ||
        row.practiceTarget.currentContentVersionId === version.id
      )
        conflict('Version already published');
      const data = version.configJson as Record<string, unknown>;
      const config = speed({
        mode: data.mode,
        timeLimitSec: data.timeLimitSec,
        wordTarget: data.wordTarget,
        punctuationEnabled: data.punctuationEnabled,
        numbersEnabled: data.numbersEnabled,
      });
      if (
        version.contentKind !== 'SPEED_CONFIG' ||
        version.contentText !== pool ||
        hash(pool) !== version.contentHash ||
        data.wordPoolVersion !== SPEED_POOL_VERSION ||
        data.generatorVersion !== SPEED_GENERATOR_VERSION ||
        data.preset !==
          (config.mode === 'TIME' ? config.timeLimitSec : config.wordTarget)
      )
        invalid('Invalid Speed version');
      const published = await tx.contentVersion.updateMany({
        where: { id: version.id, publishedAt: null },
        data: { publishedAt: new Date() },
      });
      if (!published.count) conflict('Version already published');
      await tx.practiceTarget.update({
        where: { id: row.practiceTarget.id },
        data: { currentContentVersionId: version.id },
      });
      const updated = await tx.speedTestConfig.update({
        where: { id },
        data: { ...config, status: 'PUBLISHED' },
      });
      await this.audit(
        tx,
        actor,
        'SPEED_PUBLISH',
        'SPEED_CONFIG',
        id,
        { versionId: row.practiceTarget.currentContentVersionId },
        { versionId: version.id },
      );
      return { ...updated, contentVersionId: version.id };
    });
  }
}
