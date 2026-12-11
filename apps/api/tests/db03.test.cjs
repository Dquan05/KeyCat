const assert = require('node:assert/strict');
const test = require('node:test');
const { PrismaPg } = require('@prisma/adapter-pg');
const { PrismaClient } = require('../dist/generated/prisma/client.js');
const { seedLessons, validateSeed } = require('../dist/seed/lesson-seed.js');

const testUrl = process.env.TEST_DATABASE_URL;
const isolated = (() => {
  if (!testUrl) return false;
  const parsed = new URL(testUrl);
  return (
    ['localhost', '127.0.0.1'].includes(parsed.hostname) &&
    /(?:_db01_|_test|_ci)/.test(parsed.pathname)
  );
})();

test('lesson seed content passes typing validation', () => {
  validateSeed();
});

test(
  'DB-03 seed is valid, idempotent and publishes the last lesson without prerequisites',
  { skip: !isolated && 'Set TEST_DATABASE_URL to an isolated local DB' },
  async () => {
    const prisma = new PrismaClient({
      adapter: new PrismaPg({ connectionString: testUrl }),
    });
    try {
      await seedLessons(prisma);
      const course = await prisma.course.findUniqueOrThrow({
        where: { slug: 'keycat-rows-v1' },
      });
      const firstCount = await prisma.lesson.count({
        where: { courseId: course.id },
      });
      await seedLessons(prisma);
      const secondCount = await prisma.lesson.count({
        where: { courseId: course.id },
      });
      assert.equal(firstCount, 9);
      assert.equal(secondCount, 9);
      assert.equal(course.status, 'PUBLISHED');
      const lastLesson = await prisma.lesson.findFirstOrThrow({
        where: { courseId: course.id },
        orderBy: { courseOrdinal: 'desc' },
      });
      assert.equal(lastLesson.courseOrdinal, 9);
      assert.equal(lastLesson.lessonType, 'REVIEW');
      assert.equal(lastLesson.status, 'PUBLISHED');
      assert.equal(lastLesson.isActive, true);
      const target = await prisma.practiceTarget.findUniqueOrThrow({
        where: { lessonId: lastLesson.id },
      });
      const version = await prisma.contentVersion.findUniqueOrThrow({
        where: { id: target.currentContentVersionId },
      });
      assert.equal(version.targetId, target.id);
      assert.equal(version.license, 'CC0-1.0');
      assert.equal(version.sourceName, 'KeyCat Original');
      assert.ok(version.contentText.length >= 20);
      const mixedRows = await prisma.section.findUniqueOrThrow({
        where: { courseId_orderIndex: { courseId: course.id, orderIndex: 4 } },
        include: { lessons: { orderBy: { courseOrdinal: 'asc' } } },
      });
      assert.equal(mixedRows.title, 'Mixed Rows');
      assert.deepEqual(
        mixedRows.lessons.map(({ courseOrdinal, slug }) => [
          courseOrdinal,
          slug,
        ]),
        [
          [7, 'mixed-rows-letters'],
          [8, 'mixed-rows-shift'],
          [9, 'mixed-rows-punctuation'],
        ],
      );

      const literature = await prisma.course.findUniqueOrThrow({
        where: { slug: 'keycat-vietnamese-literature-v1' },
        include: {
          sections: {
            orderBy: { orderIndex: 'asc' },
            include: { lessons: { orderBy: { courseOrdinal: 'asc' } } },
          },
        },
      });
      const works = [
        [
          'trao-duyen',
          'Trao duyên (trích Truyện Kiều)',
          'Nguyễn Du',
          'Public domain',
          2,
        ],
        ['voi-vang', 'Vội vàng', 'Xuân Diệu', 'All rights reserved', 3],
        ['song', 'Sóng', 'Xuân Quỳnh', 'All rights reserved', 3],
        ['vo-nhat', 'Vợ nhặt', 'Kim Lân', 'All rights reserved', 3],
      ];
      assert.equal(literature.title, 'Luyện văn học tiếng Việt');
      assert.equal(literature.status, 'PUBLISHED');
      assert.equal(literature.sections.length, works.length);
      let ordinal = 0;
      for (const [sectionIndex, section] of literature.sections.entries()) {
        const [slug, sourceName, attribution, license, count] =
          works[sectionIndex];
        assert.equal(section.title, `${sourceName} - ${attribution}`);
        assert.equal(section.orderIndex, sectionIndex + 1);
        assert.equal(section.lessons.length, count);
        for (const [index, lesson] of section.lessons.entries()) {
          ordinal += 1;
          assert.equal(lesson.slug, `vi-${slug}-${index + 1}`);
          assert.equal(lesson.courseOrdinal, ordinal);
          assert.equal(lesson.lessonType, 'PRACTICE');
          assert.equal(lesson.status, 'PUBLISHED');
          const target = await prisma.practiceTarget.findUniqueOrThrow({
            where: { lessonId: lesson.id },
          });
          const version = await prisma.contentVersion.findUniqueOrThrow({
            where: { id: target.currentContentVersionId },
          });
          assert.equal(version.sourceName, sourceName);
          assert.equal(version.attribution, attribution);
          assert.equal(version.license, license);
          assert.match(version.sourceUrl, /^https:\/\//);
          assert.ok(version.contentText.length >= 20);
        }
      }
    } finally {
      await prisma.$disconnect();
    }
  },
);
