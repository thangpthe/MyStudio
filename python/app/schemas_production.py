"""Schemas for Phase 2: ProjectBrief, ProductionPlan, and Approval history."""

from typing import Literal

from pydantic import BaseModel, Field

ClaimClassification = Literal[
    "source_fact",
    "inference",
    "ai_suggestion",
    "unverified",
]

ApprovalAction = Literal[
    "approve",
    "reject",
    "request_changes",
    "approve_revision",
]


class SourceDocumentModel(BaseModel):
    id: str
    filename: str
    fileType: str
    extractedText: str
    uploadedAt: str


class GroundedClaimModel(BaseModel):
    id: str
    text: str
    classification: ClaimClassification
    sourceRef: str | None = None


class ProjectBriefModel(BaseModel):
    projectId: str
    version: int = Field(1, ge=1)
    ideaText: str = ""
    topic: str = ""
    goal: str = ""
    targetAudience: str = ""
    keyMessages: list[str] = Field(default_factory=list)
    complexity: Literal["basic", "intermediate", "advanced"] = "intermediate"
    accuracyRequirement: Literal["standard", "high", "strict_factual"] = "high"
    durationConstraintSeconds: int = Field(120, ge=15, le=3600)
    missingOrConflictingInfo: list[str] = Field(default_factory=list)
    claims: list[GroundedClaimModel] = Field(default_factory=list)
    sourceDocuments: list[SourceDocumentModel] = Field(default_factory=list)
    updatedAt: str


class SceneOutlineItem(BaseModel):
    order: int
    title: str
    visualStyle: str
    visualType: str
    purpose: str
    estimatedSeconds: int = Field(10, ge=3, le=120)


class ProductionPlanModel(BaseModel):
    projectId: str
    version: int = Field(1, ge=1)
    creativeDirection: str
    storytellingApproach: str
    visualDirection: str
    recommendedStyles: list[str] = Field(default_factory=list)
    scenePlan: list[SceneOutlineItem] = Field(default_factory=list)
    animationPlan: str
    audioPlan: str
    assetPlan: str
    technicalPlan: str
    productionEstimate: str
    risksAndConstraints: list[str] = Field(default_factory=list)
    updatedAt: str


class ApprovalRecordModel(BaseModel):
    id: str
    projectId: str
    planVersion: int
    action: ApprovalAction
    actor: str = "user"
    note: str = ""
    changesRequested: str = ""
    timestamp: str


class BriefSubmitRequest(BaseModel):
    ideaText: str = Field(..., min_length=1)
    targetAudience: str = ""
    durationConstraintSeconds: int = Field(120, ge=15, le=3600)


class ApprovalActionRequest(BaseModel):
    action: ApprovalAction
    note: str = ""
    changesRequested: str = ""
    actor: str = "user"
