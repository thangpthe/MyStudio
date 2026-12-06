"""Pydantic schemas for MyStudio Workflow stages, statuses, and transitions."""

from typing import Literal

from pydantic import BaseModel, Field

WORKFLOW_STAGES = (
    "input",
    "analysis",
    "planning",
    "approval",
    "script",
    "storyboard",
    "audio",
    "transcript",
    "visual",
    "video",
    "qc",
    "export",
)

WorkflowStage = Literal[
    "input",
    "analysis",
    "planning",
    "approval",
    "script",
    "storyboard",
    "audio",
    "transcript",
    "visual",
    "video",
    "qc",
    "export",
]

TaskStatus = Literal[
    "pending",
    "queued",
    "running",
    "completed",
    "blocked",
    "failed",
    "cancelled",
]

PRODUCTION_STAGES: tuple[WorkflowStage, ...] = (
    "script",
    "storyboard",
    "audio",
    "transcript",
    "visual",
    "video",
    "qc",
    "export",
)


class WorkflowStageState(BaseModel):
    stage: WorkflowStage
    status: TaskStatus = "pending"
    version: int = Field(1, ge=1)
    invalidated: bool = False
    updatedAt: str
    note: str = ""


class WorkflowTransitionLog(BaseModel):
    timestamp: str
    stage: WorkflowStage
    fromStatus: TaskStatus
    toStatus: TaskStatus
    note: str = ""


class WorkflowState(BaseModel):
    currentStage: WorkflowStage = "input"
    planApproved: bool = False
    approvedPlanVersion: int | None = None
    stages: dict[WorkflowStage, WorkflowStageState]
    history: list[WorkflowTransitionLog] = Field(default_factory=list)


class WorkflowAdvanceRequest(BaseModel):
    stage: WorkflowStage
    status: TaskStatus
    note: str = ""


class WorkflowApproveRequest(BaseModel):
    planVersion: int = Field(1, ge=1)
    note: str = "Approved by user"


class WorkflowInvalidateRequest(BaseModel):
    fromStage: WorkflowStage
    note: str = "Upstream input changed"
