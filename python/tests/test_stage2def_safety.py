import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from app.schemas import RenderJobRecord
from app.schemas_project import ProjectCreateRequest, ProjectUpdateRequest
from app.services import assets, projects, video


class Stage2DefSafetyTests(unittest.TestCase):
    def test_freeform_scene_positions_survive_save_reload_and_second_save(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            index_file = root / "projects_index.json"
            with patch.object(projects, "PROJECTS_DIR", root / "projects"), patch.object(
                projects, "PROJECTS_INDEX_FILE", index_file
            ):
                created = projects.create_project(
                    ProjectCreateRequest(name="Disposable", lessonTitle="Timeline")
                )
                lesson = created.lessons[0]
                scenes = [
                    lesson.scenes[0].model_copy(update={"id": "a", "startFrame": 45, "durationInFrames": 90}),
                    lesson.scenes[0].model_copy(update={"id": "b", "startFrame": 240, "durationInFrames": 60}),
                    lesson.scenes[0].model_copy(update={"id": "c", "startFrame": 255, "durationInFrames": 75}),
                ]
                saved = projects.update_project(
                    created.id,
                    ProjectUpdateRequest(
                        lessons=[lesson.model_copy(update={"scenes": scenes})],
                        versionNote="freeform test",
                    ),
                )
                self.assertIsNotNone(saved)
                first_reload = projects.get_project(created.id)
                self.assertEqual(
                    [(s.id, s.startFrame, s.durationInFrames) for s in first_reload.lessons[0].scenes],
                    [("a", 45, 90), ("b", 240, 60), ("c", 255, 75)],
                )
                projects.update_project(
                    created.id,
                    ProjectUpdateRequest(description="unrelated update"),
                )
                second_reload = projects.get_project(created.id)
                self.assertEqual(
                    [(s.id, s.startFrame, s.durationInFrames) for s in second_reload.lessons[0].scenes],
                    [("a", 45, 90), ("b", 240, 60), ("c", 255, 75)],
                )

    def test_legacy_missing_start_frames_get_sequential_defaults_but_explicit_zero_does_not(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            index_file = root / "projects_index.json"
            with patch.object(projects, "PROJECTS_DIR", root / "projects"), patch.object(
                projects, "PROJECTS_INDEX_FILE", index_file
            ):
                created = projects.create_project(
                    ProjectCreateRequest(name="Legacy", lessonTitle="Timeline")
                )
                raw = created.model_dump()
                raw["lessons"][0]["scenes"].append(
                    {**raw["lessons"][0]["scenes"][0], "id": "legacy_b"}
                )
                for scene in raw["lessons"][0]["scenes"]:
                    scene.pop("startFrame", None)
                legacy = projects._parse_project_data(raw)
                self.assertEqual([s.startFrame for s in legacy.lessons[0].scenes], [0, 120])

                raw["lessons"][0]["scenes"][0]["startFrame"] = 0
                explicit = projects._parse_project_data(raw)
                self.assertEqual(explicit.lessons[0].scenes[0].startFrame, 0)
                self.assertEqual(explicit.lessons[0].scenes[1].startFrame, 0)
    def test_project_delete_removes_only_project_directory(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            project_id = "proj_disposable"
            projects_dir = root / "projects"
            projects_dir.mkdir()
            project_file = projects_dir / f"{project_id}.json"
            project_file.write_text("{}", encoding="utf-8")
            (projects_dir / project_id / "sources").mkdir(parents=True)
            (projects_dir / project_id / "sources" / "document.txt").write_text(
                "source", encoding="utf-8"
            )
            index_file = projects_dir / "projects_index.json"
            index_file.write_text(
                json.dumps([{"id": project_id}]), encoding="utf-8"
            )

            with patch.object(projects, "PROJECTS_DIR", projects_dir), patch.object(
                projects, "PROJECTS_INDEX_FILE", index_file
            ):
                self.assertTrue(projects.delete_project(project_id))

            self.assertFalse(project_file.exists())
            self.assertFalse((projects_dir / project_id).exists())
            self.assertTrue(projects_dir.exists())

    def test_asset_reference_detection_blocks_referenced_file(self):
        with tempfile.TemporaryDirectory() as temp:
            projects_dir = Path(temp)
            (projects_dir / "project.json").write_text(
                json.dumps(
                    {"lessons": [{"scenes": [{"data": {"imageUrl": "/assets/files/asset.png"}}]}]}
                ),
                encoding="utf-8",
            )
            with patch.object(assets, "PROJECTS_DIR", projects_dir):
                self.assertTrue(assets.is_asset_referenced("asset_1", "asset.png"))
                self.assertFalse(assets.is_asset_referenced("asset_2", "other.png"))

    def test_empty_visual_lesson_duration_includes_audio_end(self):
        lesson = {
            "scenes": [],
            "audioTracks": [
                {
                    "startFrame": 45,
                    "durationSeconds": 6,
                    "trimStartFrame": 0,
                    "clipDurationInFrames": 180,
                }
            ],
            "subtitles": [],
        }

        self.assertEqual(video._lesson_duration_in_frames(lesson, 30), 225)
        self.assertEqual(
            video._lesson_duration_in_frames(
                {"scenes": [], "audioTracks": [], "subtitles": []}, 30
            ),
            150,
        )

    def test_lesson_duration_uses_scene_timeline_end_including_gaps(self):
        lesson = {
            "scenes": [
                {"startFrame": 0, "durationInFrames": 90},
                {"startFrame": 120, "durationInFrames": 60},
            ],
            "audioTracks": [],
            "subtitles": [],
        }

        self.assertEqual(video._lesson_duration_in_frames(lesson, 30), 180)

    def test_render_job_history_is_bounded(self):
        original_jobs = video._JOBS.copy()
        try:
            video._JOBS.clear()
            for index in range(105):
                job_id = f"job_{index:03d}"
                video._JOBS[job_id] = RenderJobRecord(
                    job_id=job_id,
                    title=job_id,
                    status="completed",
                    composition_id="MedicalLectureComposition",
                    width=1280,
                    height=720,
                    fps=30,
                    created_at=f"2026-01-01T00:00:{index:02d}+00:00",
                    updated_at=f"2026-01-01T00:00:{index:02d}+00:00",
                )
            with video._JOBS_LOCK:
                video._prune_jobs_unlocked()
            self.assertEqual(len(video._JOBS), 100)
            self.assertNotIn("job_000", video._JOBS)
        finally:
            video._JOBS.clear()
            video._JOBS.update(original_jobs)

    def test_partial_render_cleanup_is_safe(self):
        with tempfile.TemporaryDirectory() as temp:
            output = Path(temp) / "partial.mp4"
            output.write_bytes(b"partial")
            video._cleanup_output(output)
            self.assertFalse(output.exists())


if __name__ == "__main__":
    unittest.main()
