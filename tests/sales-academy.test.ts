import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CAPSTONE_EXAM_QUESTIONS,
  FREE_CERTIFIED_COURSES,
  INTERACTIVE_DEAL_LABS,
  OBJECTION_SIMULATOR_SCENARIOS,
  ROLE_CERTIFICATION_ROADMAPS,
  SALES_CLASS_LESSONS,
} from '@/lib/academy/sales-academy-course';

const ROOT = process.cwd();

describe('Betterway OS Sales Mastery Academy (Digital Videos, Interactive Labs & Free Certifications)', () => {
  it('ships all 6 HD lesson MP4 videos, poster thumbnails, and editorial course images under public/academy/', () => {
    expect(SALES_CLASS_LESSONS).toHaveLength(6);
    for (const lesson of SALES_CLASS_LESSONS) {
      const vidPath = path.join(ROOT, 'public', lesson.videoUrl);
      const posterPath = path.join(ROOT, 'public', lesson.posterUrl);
      expect(fs.existsSync(vidPath), `Missing video ${lesson.videoUrl}`).toBe(true);
      expect(fs.statSync(vidPath).size).toBeGreaterThan(200_000);
      expect(fs.existsSync(posterPath), `Missing poster ${lesson.posterUrl}`).toBe(true);
      expect(lesson.quiz.length).toBe(3);
      for (const q of lesson.quiz) {
        expect(q.correctIndex).toBeGreaterThanOrEqual(0);
        expect(q.correctIndex).toBeLessThan(q.options.length);
      }
    }
    const middlewareSrc = fs.readFileSync(path.join(ROOT, 'src/middleware.ts'), 'utf8');
    expect(middlewareSrc).toContain("'/academy/'");
  });

  it('provides 12 A.C.E. objection scenarios, 5 CBUAE deal labs, and a 12-question capstone exam', () => {
    expect(OBJECTION_SIMULATOR_SCENARIOS).toHaveLength(12);
    for (const obj of OBJECTION_SIMULATOR_SCENARIOS) {
      expect(obj.choices).toHaveLength(3);
      expect(obj.choices.filter((c) => c.quality === 'master')).toHaveLength(1);
    }

    expect(INTERACTIVE_DEAL_LABS).toHaveLength(5);
    for (const lab of INTERACTIVE_DEAL_LABS) {
      expect(lab.correctIndex).toBeGreaterThanOrEqual(0);
      expect(lab.correctIndex).toBeLessThan(lab.options.length);
      expect(lab.cbuaeBreakdown.length).toBeGreaterThanOrEqual(3);
    }

    expect(CAPSTONE_EXAM_QUESTIONS).toHaveLength(12);
  });

  it('curates 18 verified free external certified courses and 5 position certification roadmaps', () => {
    expect(FREE_CERTIFIED_COURSES).toHaveLength(18);
    for (const course of FREE_CERTIFIED_COURSES) {
      expect(course.url).toMatch(/^https:\/\//);
      expect(course.targetPositions.length).toBeGreaterThan(0);
    }
    expect(ROLE_CERTIFICATION_ROADMAPS).toHaveLength(5);
  });

  it('remains strictly positions-only with zero individual staff names in the Sales Mastery Academy source', () => {
    const courseSrc = fs.readFileSync(path.join(ROOT, 'src/lib/academy/sales-academy-course.ts'), 'utf8');
    const uiSrc = fs.readFileSync(path.join(ROOT, 'src/components/os/academy/SalesAcademySuite.tsx'), 'utf8');
    const combined = `${courseSrc}\n${uiSrc}`;
    const forbidden = /\b(warda|kapadia|shabib|siraj|daniel|xavier|elton|frank|rahaba|azeez|nusrik|mohammad|muhammad|asif|khan|reshma|rajan)\b/i;
    expect(forbidden.test(combined)).toBe(false);
  });
});
