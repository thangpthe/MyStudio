import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateLessonDurationInFrames,
  MedicalLecturePropsSchema,
  normalizeSceneStartFrames,
  ProjectSchema,
  SCENE_TYPES,
  TEMPLATE_IDS,
} from "../src/schema/project.ts";

test("supports all 12 required scene types and 8 core templates", () => {
  assert.equal(SCENE_TYPES.length, 12);
  assert.equal(TEMPLATE_IDS.length, 8);
  assert.ok(TEMPLATE_IDS.includes("Title"));
  assert.ok(TEMPLATE_IDS.includes("Summary"));
});

test("validates a complete Medical Motion Graphics Project with Zod", () => {
  const sample = {
    id: "proj_1",
    name: "Bài giảng An toàn Tiêm",
    description: "Khóa học điều dưỡng",
    themeId: "medical-clean",
    currentVersion: 1,
    versions: [{ version: 1, savedAt: "2026-12-06T00:00:00Z", note: "Init" }],
    lessons: [
      {
        id: "lesson_1",
        title: "Bài 1: Nguyên tắc 5 đúng",
        fps: 30,
        width: 1280,
        height: 720,
        scenes: [
          {
            id: "s1",
            type: "title",
            title: "Nguyên tắc 5 đúng",
            startFrame: 0,
            durationInFrames: 90,
            templateId: "Title",
            background: "sky",
            data: { badge: "ĐIỀU DƯỠNG", subtitle: "An toàn người bệnh" },
          },
          {
            id: "s2",
            type: "process",
            title: "Quy trình kiểm tra",
            startFrame: 0,
            durationInFrames: 120,
            templateId: "Process",
            background: "white",
            data: {
              steps: [
                { label: "Đúng người bệnh" },
                { label: "Đúng thuốc" },
              ],
            },
          },
        ],
        audioTracks: [],
        subtitles: [],
      },
    ],
    assets: [],
    createdAt: "2026-12-06T00:00:00Z",
    updatedAt: "2026-12-06T00:00:00Z",
  };

  const parsed = ProjectSchema.parse(sample);
  assert.equal(parsed.lessons[0].scenes.length, 2);

  const normalized = normalizeSceneStartFrames(parsed.lessons[0].scenes);
  assert.equal(normalized[0].startFrame, 0);
  assert.equal(normalized[1].startFrame, 90);
  assert.equal(calculateLessonDurationInFrames(normalized), 210);

  const props = MedicalLecturePropsSchema.parse({
    projectName: parsed.name,
    lesson: { ...parsed.lessons[0], scenes: normalized },
  });
  assert.equal(props.lesson.fps, 30);
});

test("rejects invalid scene duration below 15 frames", () => {
  assert.throws(() =>
    ProjectSchema.parse({
      id: "proj_bad",
      name: "Bad",
      lessons: [
        {
          id: "l1",
          title: "L1",
          scenes: [
            {
              id: "s1",
              type: "title",
              title: "Too short",
              durationInFrames: 5,
            },
          ],
        },
      ],
      createdAt: "2026-12-06T00:00:00Z",
      updatedAt: "2026-12-06T00:00:00Z",
    })
  );
});
