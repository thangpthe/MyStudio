"""Unit & backward-compatibility tests for Phase 1 – Workflow Foundation."""

import json
import unittest

from app.schemas_project import ProjectCreateRequest, ProjectModel
from app.services import projects as project_service
from app.services import workflow as workflow_service


class TestWorkflowFoundation(unittest.TestCase):
    def setUp(self) -> None:
        self.project = project_service.create_project(
            ProjectCreateRequest(name="Test Workflow Project", lessonTitle="Lesson 1")
        )

    def tearDown(self) -> None:
        project_service.delete_project(self.project.id)

    def test_approval_gate_blocks_production_before_approval(self) -> None:
        wf = workflow_service.get_or_init_workflow(self.project.id)
        self.assertIsNotNone(wf)
        assert wf is not None
        self.assertFalse(wf.planApproved)
        self.assertEqual(wf.stages["script"].status, "blocked")

        with self.assertRaises(ValueError):
            workflow_service.advance_stage(self.project.id, "script", "running")

    def test_valid_transitions_and_approval_unblock(self) -> None:
        workflow_service.advance_stage(self.project.id, "input", "completed")
        workflow_service.advance_stage(self.project.id, "analysis", "completed")
        workflow_service.advance_stage(self.project.id, "planning", "completed")

        wf = workflow_service.approve_plan(self.project.id, plan_version=1)
        assert wf is not None
        self.assertTrue(wf.planApproved)
        self.assertEqual(wf.stages["approval"].status, "completed")
        self.assertEqual(wf.stages["script"].status, "pending")

        wf2 = workflow_service.advance_stage(self.project.id, "script", "completed")
        assert wf2 is not None
        self.assertEqual(wf2.stages["script"].status, "completed")

    def test_invalidation_revokes_approval_and_marks_downstream(self) -> None:
        workflow_service.advance_stage(self.project.id, "input", "completed")
        workflow_service.advance_stage(self.project.id, "analysis", "completed")
        workflow_service.advance_stage(self.project.id, "planning", "completed")
        workflow_service.approve_plan(self.project.id, plan_version=1)

        wf = workflow_service.invalidate_from_stage(self.project.id, "planning", "Changed scope")
        assert wf is not None
        self.assertFalse(wf.planApproved)
        self.assertTrue(wf.stages["script"].invalidated)
        self.assertEqual(wf.stages["script"].status, "blocked")

    def test_backward_compatibility_without_workflow_field(self) -> None:
        path = project_service._project_file(self.project.id)
        raw = json.loads(path.read_text(encoding="utf-8"))
        raw.pop("workflow", None)
        path.write_text(json.dumps(raw, indent=2), encoding="utf-8")

        loaded = project_service.get_project(self.project.id)
        self.assertIsNotNone(loaded)
        assert loaded is not None
        self.assertIsInstance(loaded, ProjectModel)
        self.assertIsNone(loaded.workflow)

        wf = workflow_service.get_or_init_workflow(self.project.id)
        self.assertIsNotNone(wf)
        assert wf is not None
        self.assertEqual(wf.currentStage, "input")


if __name__ == "__main__":
    unittest.main()
