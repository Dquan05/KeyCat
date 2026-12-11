import { createHash } from 'node:crypto';
import {
  isValidTypingText,
  normalizeTypingText,
} from '../../../../packages/typing-core/dist/index';
import { PrismaClient } from '../generated/prisma/client';

type LessonSource = {
  sourceName: string;
  sourceUrl?: string;
  license: string;
  attribution: string;
};
type LessonSeed = {
  slug: string;
  title: string;
  text: string;
  lessonType?: 'INTRO' | 'KEY_DRILL' | 'REVIEW' | 'PRACTICE';
  source?: LessonSource;
};
type SectionSeed = { title: string; lessons: LessonSeed[] };
type CourseSeed = {
  slug: string;
  title: string;
  locale: 'en' | 'vi';
  description: string;
  sections: SectionSeed[];
};

const originalSource: LessonSource = {
  sourceName: 'KeyCat Original',
  license: 'CC0-1.0',
  attribution: 'KeyCat',
};

const courses: CourseSeed[] = [
  {
    slug: 'keycat-rows-v1',
    title: 'US QWERTY Foundations',
    locale: 'en',
    description:
      'Core 10-finger touch typing across Home, Top, and Bottom rows.',
    sections: [
      {
        title: 'Home Row',
        lessons: [
          {
            slug: 'home-row-1',
            title: 'Home Row 1',
            text: 'asdf jkl; asdf jkl; fdsa ;lkj fdsa ;lkj',
          },
          {
            slug: 'home-row-2',
            title: 'Home Row 2',
            text: 'a s d f j k l ; a s d f j k l ; fj dk sl a;',
          },
        ],
      },
      {
        title: 'Top Row',
        lessons: [
          {
            slug: 'top-row-1',
            title: 'Top Row 1',
            text: 'qwer uiop qwer uiop rewq poi u rewq poi u',
          },
          {
            slug: 'top-row-2',
            title: 'Top Row 2',
            text: 'q w e r u i o p qwe rui opq wer uio p',
          },
        ],
      },
      {
        title: 'Bottom Row',
        lessons: [
          {
            slug: 'bottom-row-1',
            title: 'Bottom Row 1',
            text: 'zxcv m,./ zxcv m,./ vcxz /.,m vcxz /.,m',
          },
          {
            slug: 'bottom-row-2',
            title: 'Bottom Row 2',
            text: 'z x c v m , . / zx cv m, ./ xz cv m. /',
          },
        ],
      },
      {
        title: 'Mixed Rows',
        lessons: [
          {
            slug: 'mixed-rows-letters',
            title: 'Mixed Rows: Letters',
            text: 'jkl asd qwe uiop zxc vbn fdsa rewq nmv jkl',
            lessonType: 'REVIEW',
          },
          {
            slug: 'mixed-rows-shift',
            title: 'Mixed Rows: Shift',
            text: 'Fj Dk Sl Aq Ju Wm Zp Cv Fj Dk Sl Aq',
            lessonType: 'REVIEW',
          },
          {
            slug: 'mixed-rows-punctuation',
            title: 'Mixed Rows: Punctuation',
            text: 'qwe, asd; zxc. jkl / uiop? vbn! wer, fgh; mkl.',
            lessonType: 'REVIEW',
          },
        ],
      },
    ],
  },
  {
    slug: 'keycat-code-v1',
    title: 'Numbers, Symbols & Code',
    locale: 'en',
    description:
      'Practice digits, punctuation, programming symbols, and multiline code blocks.',
    sections: [
      {
        title: 'Numbers & Punctuation',
        lessons: [
          {
            slug: 'numbers-row',
            title: 'Number Row & Symbols',
            text: '1234 5678 9012 404 2026 99.5% $100 #1 @user 80/20',
            lessonType: 'KEY_DRILL',
          },
          {
            slug: 'punctuation-pro',
            title: 'Punctuation Practice',
            text: 'Hello, world! Wait: is it "ready"? Yes; it\'s (100%) done.',
            lessonType: 'PRACTICE',
          },
        ],
      },
      {
        title: 'Programming Symbols',
        lessons: [
          {
            slug: 'code-brackets',
            title: 'Brackets & Arrows',
            text: '() [] {} <> () => {} [0, 1] { key: "val" } Map<string, number>',
            lessonType: 'KEY_DRILL',
          },
          {
            slug: 'code-operators',
            title: 'Operators & Logic',
            text: 'a === b && c !== d || x >= 10 && y <= 20; count += 1; flag = !ok;',
            lessonType: 'PRACTICE',
          },
        ],
      },
      {
        title: 'Multiline Code Drills',
        lessons: [
          {
            slug: 'code-js-func',
            title: 'JavaScript Function',
            text: 'function add(a, b) {\n  return a + b;\n}\nconst total = add(10, 25);',
            lessonType: 'PRACTICE',
          },
          {
            slug: 'code-ts-loop',
            title: 'TypeScript Loop & Condition',
            text: 'const items = [1, 2, 3];\nfor (const n of items) {\n  if (n > 1) console.log(n);\n}',
            lessonType: 'PRACTICE',
          },
        ],
      },
    ],
  },
  {
    slug: 'keycat-vietnamese-v1',
    title: 'Luyện gõ Tiếng Việt',
    locale: 'vi',
    description:
      'Luyện gõ tiếng Việt có dấu (Telex / VNI) từ dấu thanh cơ bản đến đoạn văn hoàn chỉnh.',
    sections: [
      {
        title: 'Dấu thanh & Nguyên âm',
        lessons: [
          {
            slug: 'vi-dau-thanh',
            title: 'Sáu thanh điệu cơ bản',
            text: 'ma má mà mả mã mạ ba bá bà bả bã bạ ca cá cà cả cã cạ',
            lessonType: 'KEY_DRILL',
          },
          {
            slug: 'vi-nguyen-am',
            title: 'Nguyên âm mở rộng & Đ/đ',
            text: 'ăn ân ôm ơn ưn ươn iên uyên đánh vần tiếng Việt chuẩn xác',
            lessonType: 'KEY_DRILL',
          },
        ],
      },
      {
        title: 'Câu & Đoạn văn Tiếng Việt',
        lessons: [
          {
            slug: 'vi-cau-ngan',
            title: 'Câu ngắn hằng ngày',
            text: 'Mèo con luyện gõ mười ngón mỗi ngày để gõ nhanh và chuẩn xác hơn.',
            lessonType: 'PRACTICE',
          },
          {
            slug: 'vi-doan-van',
            title: 'Đoạn văn Tiếng Việt',
            text: 'Hà Nội, Đà Nẵng và Thành phố Hồ Chí Minh đều có rất nhiều lập trình viên yêu thích gõ phím cơ mỗi ngày.',
            lessonType: 'PRACTICE',
          },
        ],
      },
    ],
  },
  {
    slug: 'keycat-vietnamese-literature-v1',
    title: 'Luyện văn học tiếng Việt',
    locale: 'vi',
    description: 'Luyện gõ tiếng Việt qua các trích đoạn thơ và văn xuôi.',
    sections: [
      {
        slug: 'trao-duyen',
        sourceName: 'Trao duyên (trích Truyện Kiều)',
        attribution: 'Nguyễn Du',
        license: 'Public domain',
        excerpts: [
          {
            text: 'Cậy em, em có chịu lời,\nNgồi lên cho chị lạy rồi sẽ thưa.',
            sourceUrl:
              'https://nghengu.vn/tho-van-hoc/trao-duyen-12-cau-dau-6176.html',
          },
          {
            text: 'Chiếc vành với bức tờ mây,\nDuyên này thì giữ, vật này của chung.',
            sourceUrl:
              'https://www.chinhnghia.com/kim-van-kieu-ebook.pdf#page=140',
          },
        ],
      },
      {
        slug: 'voi-vang',
        sourceName: 'Vội vàng',
        attribution: 'Xuân Diệu',
        license: 'All rights reserved',
        sourceUrl:
          'https://www.thivien.net/Xu%C3%A2n-Di%E1%BB%87u/V%E1%BB%99i-v%C3%A0ng/poem-IyS6PGZk72z5lfRoUlCUtg',
        excerpts: [
          { text: 'Tôi muốn tắt nắng đi' },
          { text: 'Tháng giêng ngon như một cặp môi gần;' },
          { text: '- Hỡi xuân hồng, ta muốn cắn vào ngươi!' },
        ],
      },
      {
        slug: 'song',
        sourceName: 'Sóng',
        attribution: 'Xuân Quỳnh',
        license: 'All rights reserved',
        sourceUrl:
          'https://www.thivien.net/Xu%C3%A2n-Qu%E1%BB%B3nh/S%C3%B3ng/poem-fsd-MCqhqwgCayHKWx-MPg',
        excerpts: [
          { text: 'Dữ dội và dịu êm\nỒn ào và lặng lẽ' },
          { text: 'Từ nơi nào sóng lên?' },
          { text: 'Làm sao được tan ra\nThành trăm con sóng nhỏ' },
        ],
      },
      {
        slug: 'vo-nhat',
        sourceName: 'Vợ nhặt',
        attribution: 'Kim Lân',
        license: 'All rights reserved',
        sourceUrl:
          'https://www.sgkvn.com/lop-12-15/giao-duc-viet-nam-5/tuan-20-ngu-van-nang-cao-631/vo-nhat-2965.html',
        excerpts: [
          { text: 'Thị có vẻ rón rén, e thẹn.' },
          { text: 'Bà lão cúi đầu nín lặng. Bà lão hiểu rồi.' },
          { text: 'Hắn đã có một gia đình.' },
        ],
      },
    ].map(({ slug, excerpts, ...source }) => ({
      title: `${source.sourceName} - ${source.attribution}`,
      lessons: excerpts.map(({ text, ...reference }, index): LessonSeed => ({
        slug: `vi-${slug}-${index + 1}`,
        title: `${source.sourceName} - Đoạn ${index + 1}`,
        text,
        lessonType: 'PRACTICE',
        source: { ...source, ...reference },
      })),
    })),
  },
];

export function validateSeed(): void {
  for (const course of courses) {
    const allLessons = course.sections.flatMap((section) => section.lessons);
    if (
      new Set(allLessons.map((lesson) => lesson.slug)).size !==
      allLessons.length
    )
      throw new Error(`Duplicate seed lesson slug in ${course.slug}`);
    for (const lesson of allLessons) {
      const normalized = normalizeTypingText(lesson.text);
      if (
        normalized.length < 20 ||
        normalized.length > 500 ||
        !isValidTypingText(normalized)
      ) {
        throw new Error(`Invalid seed content for ${lesson.slug}`);
      }
    }
  }
}

export async function seedLessons(prisma: PrismaClient): Promise<void> {
  validateSeed();
  await prisma.$transaction(async (tx) => {
    for (const courseInput of courses) {
      const course = await tx.course.upsert({
        where: { slug: courseInput.slug },
        create: {
          slug: courseInput.slug,
          title: courseInput.title,
          locale: courseInput.locale,
          description: courseInput.description,
          status: 'PUBLISHED',
          publishedAt: new Date(),
        },
        update: {},
      });
      let ordinal = 0;
      for (const [
        sectionIndex,
        sectionInput,
      ] of courseInput.sections.entries()) {
        const section = await tx.section.upsert({
          where: {
            courseId_orderIndex: {
              courseId: course.id,
              orderIndex: sectionIndex + 1,
            },
          },
          create: {
            courseId: course.id,
            orderIndex: sectionIndex + 1,
            title: sectionInput.title,
          },
          update: {},
        });
        for (const lessonInput of sectionInput.lessons) {
          ordinal += 1;
          const text = normalizeTypingText(lessonInput.text);
          const lesson = await tx.lesson.upsert({
            where: {
              courseId_slug: { courseId: course.id, slug: lessonInput.slug },
            },
            create: {
              courseId: course.id,
              sectionId: section.id,
              courseOrdinal: ordinal,
              slug: lessonInput.slug,
              title: lessonInput.title,
              lessonType: lessonInput.lessonType ?? 'KEY_DRILL',
              goalWpm: 20,
              minAccuracy: 90,
              minPassWpm: 16,
              status: 'PUBLISHED',
              isActive: true,
              policyJson: {},
            },
            update: {},
          });
          const target = await tx.practiceTarget.upsert({
            where: { lessonId: lesson.id },
            create: { kind: 'LESSON', lessonId: lesson.id },
            update: {},
          });
          const hash = createHash('sha256').update(text).digest('hex');
          const version = await tx.contentVersion.upsert({
            where: {
              targetId_versionNo: { targetId: target.id, versionNo: 1 },
            },
            create: {
              targetId: target.id,
              versionNo: 1,
              contentKind: 'TEXT',
              contentText: text,
              configJson: { layout: 'US_QWERTY', scoringVersion: 'lesson-v1' },
              contentHash: hash,
              ...(lessonInput.source ?? originalSource),
              publishedAt: new Date(),
            },
            update: {},
          });
          if (version.contentHash !== hash || version.contentText !== text)
            throw new Error(`Seed version conflict for ${lessonInput.slug}`);
          if (!target.currentContentVersionId) {
            await tx.practiceTarget.update({
              where: { id: target.id },
              data: { currentContentVersionId: version.id },
            });
          }
        }
      }
    }
  });
}
