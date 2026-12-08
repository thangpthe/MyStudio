export interface LanguageOption {
  code: string;
  label: string;
}

export interface VoiceOption {
  id: string;
  label: string;
  lang: string;
  gender: string;
}

export interface VoicesResponse {
  languages: LanguageOption[];
  voices: VoiceOption[];
}

export interface HealthResponse {
  status: string;
  cached_pipelines: number;
  sample_rate: number;
}

export interface AudioRecord {
  id: string;
  title: string;
  text: string;
  lang_code: string;
  voice: string;
  speed: number;
  duration_seconds: number;
  size_bytes: number;
  created_at: string;
  audio_url: string;
}

export interface HistoryResponse {
  items: AudioRecord[];
}

export interface TTSRequestPayload {
  text: string;
  lang_code: string;
  voice: string;
  speed: number;
  temperature?: number;
  top_p?: number;
  save_to_history?: boolean;
  title?: string;
}

export interface TTSResult {
  blob: Blob;
  durationSeconds: number | null;
  audioId: string | null;
}

export interface CloneVoicePayload {
  text: string;
  referenceAudio: File;
  refDenoise: number;
  refStart: number;
  useRefCodes: boolean;
  temperature: number;
  topP: number;
  saveVoiceName?: string;
  saveToHistory: boolean;
  title?: string;
  mode: "v3turbo" | "v3nano";
  speed: number;
  outputDenoise: number;
}

export interface CloneVoiceResult extends TTSResult {
  clonedVoice: string | null;
}


export interface TranscriptionWord {
  start: number | null;
  end: number | null;
  word: string;
  probability: number | null;
}

export interface TranscriptionSegment {
  id: number;
  start: number;
  end: number;
  text: string;
  words: TranscriptionWord[];
}

export interface TranscriptionResult {
  language: string;
  language_probability: number;
  duration: number;
  model: string;
  device: string;
  compute_type: string;
  segments: TranscriptionSegment[];
}

export interface TranscriptionPayload {
  audio: File;
  model_size?: string;
  language?: string;
  device?: string;
  compute_type?: string;
  word_timestamps?: boolean;
  vad_filter?: boolean;
}


const DEFAULT_API_SERVER_URL = "http://127.0.0.1:8000";
const configuredApiUrl = import.meta.env.VITE_API_URL?.replace(/\/$/, "");

export const API_BASE_URL =
  configuredApiUrl || (import.meta.env.DEV ? "/api" : DEFAULT_API_SERVER_URL);
const RENDER_API_BASE_URL = configuredApiUrl || DEFAULT_API_SERVER_URL;

export async function fetchHealth(): Promise<HealthResponse> {
  const response = await fetch(`${API_BASE_URL}/health`);
  if (!response.ok) {
    throw new Error(`Health check failed (${response.status})`);
  }
  return response.json() as Promise<HealthResponse>;
}

export async function fetchVoices(
  lang?: string,
  loadViPresets = false
): Promise<VoicesResponse> {
  const params = new URLSearchParams();
  if (lang) params.set("lang", lang);
  if (loadViPresets) params.set("load_vi_presets", "true");
  const query = params.toString() ? `?${params.toString()}` : "";
  const response = await fetch(`${API_BASE_URL}/voices${query}`);
  if (!response.ok) {
    throw new Error(`Failed to load voices (${response.status})`);
  }
  return response.json() as Promise<VoicesResponse>;
}

export async function synthesizeSpeech(
  payload: TTSRequestPayload
): Promise<TTSResult> {
  const response = await fetch(`${API_BASE_URL}/tts`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    let detail = `Request failed (${response.status})`;
    try {
      const errorData = (await response.json()) as { detail?: string };
      if (errorData.detail) {
        detail = errorData.detail;
      }
    } catch {
      // Keep fallback message when error body is not JSON.
    }
    throw new Error(detail);
  }

  const durationHeader = response.headers.get("X-Audio-Duration");
  const audioId = response.headers.get("X-Audio-Id");
  const blob = await response.blob();

  return {
    blob,
    durationSeconds: durationHeader ? Number(durationHeader) : null,
    audioId,
  };
}

export async function fetchHistory(): Promise<HistoryResponse> {
  const response = await fetch(`${API_BASE_URL}/history`);
  if (!response.ok) {
    throw new Error(`Failed to load history (${response.status})`);
  }
  return response.json() as Promise<HistoryResponse>;
}

export async function deleteHistoryItem(itemId: string): Promise<void> {
  const response = await fetch(`${API_BASE_URL}/history/${itemId}`, {
    method: "DELETE",
  });
  if (!response.ok) {
    throw new Error(`Failed to delete clip (${response.status})`);
  }
}

export function getHistoryAudioUrl(audioPath: string): string {
  if (audioPath.startsWith("http")) return audioPath;
  return `${API_BASE_URL}${audioPath}`;
}

export async function cloneVoice(
  payload: CloneVoicePayload
): Promise<CloneVoiceResult> {
  const formData = new FormData();
  formData.append("text", payload.text);
  formData.append("reference_audio", payload.referenceAudio);
  formData.append("ref_denoise", String(payload.refDenoise));
  formData.append("ref_start", String(payload.refStart));
  formData.append("use_ref_codes", String(payload.useRefCodes));
  formData.append("temperature", String(payload.temperature));
  formData.append("top_p", String(payload.topP));
  formData.append("save_to_history", String(payload.saveToHistory));
  formData.append("mode", payload.mode);
  formData.append("speed", String(payload.speed));
  formData.append("output_denoise", String(payload.outputDenoise));
  if (payload.saveVoiceName?.trim()) {
    formData.append("save_voice_name", payload.saveVoiceName.trim());
  }
  if (payload.title?.trim()) {
    formData.append("title", payload.title.trim());
  }

  const response = await fetch(`${API_BASE_URL}/clone`, {
    method: "POST",
    body: formData,
  });

  if (!response.ok) {
    let detail = `Voice cloning failed (${response.status})`;
    try {
      const errorData = (await response.json()) as { detail?: string };
      if (errorData.detail) {
        detail = errorData.detail;
      }
    } catch {
      // Keep fallback message when error body is not JSON.
    }
    throw new Error(detail);
  }

  const durationHeader = response.headers.get("X-Audio-Duration");
  const audioId = response.headers.get("X-Audio-Id");
  const clonedVoice = response.headers.get("X-Cloned-Voice");
  const blob = await response.blob();

  return {
    blob,
    durationSeconds: durationHeader ? Number(durationHeader) : null,
    audioId,
    clonedVoice,
  };
}

export interface PreviewReferencePayload {
  referenceAudio: File;
  refDenoise: number;
  refStart: number;
  mode: "v3turbo" | "v3nano";
}

export interface PreviewReferenceResult {
  blob: Blob;
  durationSeconds: number | null;
}

/** Fetch the reference clip exactly as the cloning engine will receive it. */
export async function previewReference(
  payload: PreviewReferencePayload
): Promise<PreviewReferenceResult> {
  const formData = new FormData();
  formData.append("reference_audio", payload.referenceAudio);
  formData.append("ref_denoise", String(payload.refDenoise));
  formData.append("ref_start", String(payload.refStart));
  formData.append("mode", payload.mode);

  const response = await fetch(`${API_BASE_URL}/clone/preview-reference`, {
    method: "POST",
    body: formData,
  });

  if (!response.ok) {
    let detail = `Reference preview failed (${response.status})`;
    try {
      const errorData = (await response.json()) as { detail?: string };
      if (errorData.detail) {
        detail = errorData.detail;
      }
    } catch {
      // Keep fallback message when error body is not JSON.
    }
    throw new Error(detail);
  }

  const durationHeader = response.headers.get("X-Audio-Duration");
  return {
    blob: await response.blob(),
    durationSeconds: durationHeader ? Number(durationHeader) : null,
  };
}

export async function transcribeAudio(
  payload: TranscriptionPayload,
): Promise<TranscriptionResult> {
  const formData = new FormData();

  formData.append("audio", payload.audio);
  formData.append("model_size", payload.model_size ?? "small");
  formData.append("language", payload.language ?? "auto");
  formData.append("device", payload.device ?? "auto");
  formData.append("compute_type", payload.compute_type ?? "auto");
  formData.append(
    "word_timestamps",
    String(payload.word_timestamps ?? true),
  );
  formData.append(
    "vad_filter",
    String(payload.vad_filter ?? true),
  );

  const response = await fetch(`${API_BASE_URL}/transcribe`, {
    method: "POST",
    body: formData,
  });

  if (!response.ok) {
    let message = "Không thể tạo phụ đề.";

    try {
      const errorData = await response.json();
      message = errorData.detail || message;
    } catch {
      // Giữ thông báo mặc định nếu response không phải JSON.
    }

    throw new Error(message);
  }

  return (await response.json()) as TranscriptionResult;
}

export interface ComfyUIStatusResponse {
  online: boolean;
  comfyui_url: string;
  checkpoints: string[];
  samplers: string[];
  schedulers: string[];
  error?: string | null;
}

export interface ImageGeneratePayload {
  prompt: string;
  negative_prompt?: string;
  checkpoint?: string;
  width: number;
  height: number;
  steps: number;
  cfg: number;
  sampler_name: string;
  scheduler: string;
  seed: number;
  comfyui_url?: string;
  workflow_json?: Record<string, unknown>;
}

export interface ImageRecord {
  id: string;
  prompt: string;
  negative_prompt: string;
  checkpoint: string;
  width: number;
  height: number;
  steps: number;
  cfg: number;
  seed: number;
  created_at: string;
  image_url: string;
}

export async function fetchComfyUIStatus(
  comfyuiUrl?: string
): Promise<ComfyUIStatusResponse> {
  const query = comfyuiUrl?.trim()
    ? `?comfyui_url=${encodeURIComponent(comfyuiUrl.trim())}`
    : "";
  const response = await fetch(`${API_BASE_URL}/comfyui/status${query}`);
  if (!response.ok) {
    throw new Error(`Failed to check ComfyUI status (${response.status})`);
  }
  return response.json() as Promise<ComfyUIStatusResponse>;
}

export async function generateComfyUIImage(
  payload: ImageGeneratePayload
): Promise<ImageRecord> {
  const response = await fetch(`${API_BASE_URL}/comfyui/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    let detail = `Image generation failed (${response.status})`;
    try {
      const errorData = (await response.json()) as { detail?: string };
      if (errorData.detail) detail = errorData.detail;
    } catch {
      // Keep fallback message.
    }
    throw new Error(detail);
  }
  return response.json() as Promise<ImageRecord>;
}

export async function fetchImageHistory(): Promise<ImageRecord[]> {
  const response = await fetch(`${API_BASE_URL}/comfyui/history`);
  if (!response.ok) {
    throw new Error(`Failed to load image history (${response.status})`);
  }
  const data = (await response.json()) as { items: ImageRecord[] };
  return data.items;
}

export interface VideoScenePayload {
  image_url: string;
  duration_seconds: number;
}

export interface SubtitleCuePayload {
  start: number;
  end: number;
  text: string;
}

export interface VideoRenderPayload {
  title?: string;
  scenes: VideoScenePayload[];
  audio_url?: string;
  subtitles?: SubtitleCuePayload[];
  fps?: number;
  width?: number;
  height?: number;
  api_base_url?: string;
}

export interface VideoRecord {
  id: string;
  title: string;
  duration_seconds: number;
  scene_count: number;
  width: number;
  height: number;
  fps: number;
  size_bytes: number;
  created_at: string;
  video_url: string;
}

export async function renderRemotionVideo(
  payload: VideoRenderPayload
): Promise<VideoRecord> {
  const response = await fetch(`${API_BASE_URL}/video/render`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...payload, api_base_url: RENDER_API_BASE_URL }),
  });
  if (!response.ok) {
    let detail = `Video render failed (${response.status})`;
    try {
      const errorData = (await response.json()) as { detail?: string };
      if (errorData.detail) detail = errorData.detail;
    } catch {
      // Keep fallback message.
    }
    throw new Error(detail);
  }
  return response.json() as Promise<VideoRecord>;
}

export async function fetchVideoHistory(): Promise<VideoRecord[]> {
  const response = await fetch(`${API_BASE_URL}/video/history`);
  if (!response.ok) {
    throw new Error(`Failed to load video history (${response.status})`);
  }
  const data = (await response.json()) as { items: VideoRecord[] };
  return data.items;
}

export async function deleteVideoHistoryItem(videoId: string): Promise<void> {
  const response = await fetch(`${API_BASE_URL}/video/history/${videoId}`, {
    method: "DELETE",
  });
  if (!response.ok) {
    throw new Error(`Failed to delete video (${response.status})`);
  }
}

export function getVideoFileUrl(videoPath: string): string {
  if (videoPath.startsWith("http")) return videoPath;
  return `${API_BASE_URL}${videoPath}`;
}

export interface ProjectSummary {
  id: string;
  name: string;
  description: string;
  currentVersion: number;
  lessonCount: number;
  updatedAt: string;
}

export interface StudioSceneData {
  subtitle?: string | null;
  badge?: string | null;
  body?: string | null;
  bullets: string[];
  imageUrl?: string | null;
  steps: { label: string; description?: string | null }[];
  leftColumn?: { heading: string; points: string[] } | null;
  rightColumn?: { heading: string; points: string[] } | null;
  stats: { value: string; label: string; accent?: "blue" | "green" | "orange" | "red" }[];
}

export interface StudioScene {
  id: string;
  type: string;
  title: string;
  narration: string;
  startFrame: number;
  durationInFrames: number;
  templateId:
    | "Title"
    | "Section"
    | "TextImage"
    | "Process"
    | "Comparison"
    | "Infographic"
    | "Warning"
    | "Summary";
  background: "white" | "mint" | "sky" | "warm" | "alert";
  elements: unknown[];
  animation: {
    enter: string;
    exit: string;
    durationFrames: number;
    delayFrames: number;
    easing: string;
  };
  assets: string[];
  notes: string;
  data: StudioSceneData;
}

export interface StudioAudioTrack {
  id: string;
  assetId?: string;
  url: string;
  title: string;
  durationSeconds: number;
  startFrame: number;
  volume: number;
  trimStartFrame?: number | null;
  clipDurationInFrames?: number | null;
}

export type StudioTimelineClipType = "image" | "video" | "audio" | "text";

export interface StudioTimelineClip {
  id: string;
  type: StudioTimelineClipType;
  startFrame: number;
  durationInFrames: number;
  layer: number;
  sourceUrl?: string | null;
  sourceOffsetInFrames?: number;
  volume?: number;
  text?: string | null;
  style?: Record<string, string | number>;
}

export interface StudioTimeline {
  clips: StudioTimelineClip[];
}

export interface StudioLesson {
  id: string;
  title: string;
  fps: number;
  width: number;
  height: number;
  scenes: StudioScene[];
  audioTracks: StudioAudioTrack[];
  subtitles: { start: number; end: number; text: string }[];
  timeline?: StudioTimeline | null;
}

export interface StudioProject {
  id: string;
  name: string;
  description: string;
  themeId: string;
  currentVersion: number;
  versions: { version: number; savedAt: string; note: string }[];
  lessons: StudioLesson[];
  assets: unknown[];
  createdAt: string;
  updatedAt: string;
}

export interface PlannedSceneItem {
  scene: StudioScene;
  illustrationPromptVi: string;
  illustrationPromptEn: string;
}

export interface AssetItem {
  id: string;
  name: string;
  filePath: string;
  storedName: string;
  fileType: string;
  dimensions?: { width: number; height: number } | null;
  tags: string[];
  description: string;
  projectId?: string | null;
  missing?: boolean;
}

export interface RenderJobRecord {
  job_id: string;
  title: string;
  status: "queued" | "rendering" | "completed" | "failed" | "cancelled";
  composition_id: string;
  width: number;
  height: number;
  fps: number;
  created_at: string;
  updated_at: string;
  output?: VideoRecord | null;
  error?: string | null;
}

export async function listProjects(): Promise<ProjectSummary[]> {
  const res = await fetch(`${API_BASE_URL}/projects`);
  if (!res.ok) throw new Error(`Failed to load projects (${res.status})`);
  return res.json() as Promise<ProjectSummary[]>;
}

export async function createProject(payload: {
  name: string;
  description?: string;
  lessonTitle?: string;
}): Promise<StudioProject> {
  const res = await fetch(`${API_BASE_URL}/projects`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`Failed to create project (${res.status})`);
  return res.json() as Promise<StudioProject>;
}

export async function getProject(projectId: string): Promise<StudioProject> {
  const res = await fetch(`${API_BASE_URL}/projects/${projectId}`);
  if (!res.ok) throw new Error(`Failed to load project (${res.status})`);
  return res.json() as Promise<StudioProject>;
}

export async function updateProject(
  projectId: string,
  payload: {
    name?: string;
    description?: string;
    lessons?: StudioLesson[];
    versionNote?: string;
  }
): Promise<StudioProject> {
  const res = await fetch(`${API_BASE_URL}/projects/${projectId}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`Failed to save project (${res.status})`);
  return res.json() as Promise<StudioProject>;
}

export async function duplicateProject(
  projectId: string
): Promise<StudioProject> {
  const res = await fetch(`${API_BASE_URL}/projects/${projectId}/duplicate`, {
    method: "POST",
  });
  if (!res.ok) throw new Error(`Failed to duplicate project (${res.status})`);
  return res.json() as Promise<StudioProject>;
}

export async function deleteProject(projectId: string): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/projects/${projectId}`, {
    method: "DELETE",
  });
  if (!res.ok) throw new Error(`Failed to delete project (${res.status})`);
}

export interface SourceDocument {
  id: string;
  filename: string;
  fileType: string;
  extractedText: string;
  uploadedAt: string;
}

export interface ProjectBrief {
  projectId: string;
  version: number;
  ideaText: string;
  topic: string;
  goal: string;
  targetAudience: string;
  keyMessages: string[];
  complexity: "basic" | "intermediate" | "advanced";
  accuracyRequirement: "standard" | "high" | "strict_factual";
  durationConstraintSeconds: number;
  missingOrConflictingInfo: string[];
  claims: {
    id: string;
    text: string;
    classification: string;
    sourceRef?: string | null;
  }[];
  sourceDocuments: SourceDocument[];
  updatedAt: string;
}

async function readApiError(response: Response, fallback: string): Promise<Error> {
  try {
    const data = (await response.json()) as { detail?: string };
    if (data.detail) return new Error(data.detail);
  } catch {
    // Keep the caller's fallback message.
  }
  return new Error(fallback);
}

export async function listProjectSources(
  projectId: string
): Promise<SourceDocument[]> {
  const res = await fetch(`${API_BASE_URL}/projects/${projectId}/sources`);
  if (!res.ok) throw await readApiError(res, `Failed to load sources (${res.status})`);
  return res.json() as Promise<SourceDocument[]>;
}

export async function uploadProjectSource(
  projectId: string,
  file: File
): Promise<SourceDocument> {
  const formData = new FormData();
  formData.append("file", file);
  const res = await fetch(`${API_BASE_URL}/projects/${projectId}/sources`, {
    method: "POST",
    body: formData,
  });
  if (!res.ok) throw await readApiError(res, `Failed to upload source (${res.status})`);
  return res.json() as Promise<SourceDocument>;
}

export async function deleteProjectSource(
  projectId: string,
  documentId: string
): Promise<void> {
  const res = await fetch(
    `${API_BASE_URL}/projects/${projectId}/sources/${documentId}`,
    { method: "DELETE" }
  );
  if (!res.ok) throw await readApiError(res, `Failed to delete source (${res.status})`);
}

export async function getProjectBrief(
  projectId: string
): Promise<ProjectBrief | null> {
  const res = await fetch(`${API_BASE_URL}/production/${projectId}/brief`);
  if (!res.ok) throw await readApiError(res, `Failed to load brief (${res.status})`);
  return res.json() as Promise<ProjectBrief | null>;
}

export async function submitProjectBrief(
  projectId: string,
  payload: {
    ideaText: string;
    targetAudience?: string;
    durationConstraintSeconds?: number;
  }
): Promise<ProjectBrief> {
  const res = await fetch(`${API_BASE_URL}/production/${projectId}/brief`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw await readApiError(res, `Failed to generate brief (${res.status})`);
  return res.json() as Promise<ProjectBrief>;
}

export async function importScriptFile(
  file: File
): Promise<{ filename: string; text: string }> {
  const formData = new FormData();
  formData.append("file", file);
  const res = await fetch(`${API_BASE_URL}/planner/import`, {
    method: "POST",
    body: formData,
  });
  if (!res.ok) throw new Error(`Failed to import file (${res.status})`);
  return res.json() as Promise<{ filename: string; text: string }>;
}

export async function planScenesFromScript(payload: {
  script: string;
  lessonTitle: string;
  fps?: number;
}): Promise<PlannedSceneItem[]> {
  const res = await fetch(`${API_BASE_URL}/planner/plan`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`Failed to plan scenes (${res.status})`);
  const data = (await res.json()) as { items: PlannedSceneItem[] };
  return data.items;
}

export async function listAssets(params?: {
  q?: string;
  file_type?: string;
}): Promise<AssetItem[]> {
  const qs = new URLSearchParams();
  if (params?.q) qs.set("q", params.q);
  if (params?.file_type) qs.set("file_type", params.file_type);
  const query = qs.toString() ? `?${qs.toString()}` : "";
  const res = await fetch(`${API_BASE_URL}/assets${query}`);
  if (!res.ok) throw new Error(`Failed to load assets (${res.status})`);
  const data = (await res.json()) as { items: AssetItem[] };
  return data.items;
}

export async function uploadAsset(
  file: File,
  tags = "",
  description = ""
): Promise<AssetItem> {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("tags", tags);
  formData.append("description", description);
  const res = await fetch(`${API_BASE_URL}/assets/upload`, {
    method: "POST",
    body: formData,
  });
  if (!res.ok) throw new Error(`Failed to upload asset (${res.status})`);
  return res.json() as Promise<AssetItem>;
}

export async function deleteAsset(assetId: string): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/assets/${assetId}`, {
    method: "DELETE",
  });
  if (!res.ok) throw new Error(`Failed to delete asset (${res.status})`);
}

export function getAssetUrl(filePath: string): string {
  if (filePath.startsWith("http")) return filePath;
  return `${API_BASE_URL}${filePath}`;
}

export async function enqueueLectureRenderJob(payload: {
  projectName: string;
  lesson: StudioLesson;
}): Promise<RenderJobRecord> {
  const res = await fetch(`${API_BASE_URL}/video/jobs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...payload, api_base_url: RENDER_API_BASE_URL }),
  });
  if (!res.ok) throw new Error(`Failed to enqueue render (${res.status})`);
  return res.json() as Promise<RenderJobRecord>;
}

export async function listRenderJobs(): Promise<RenderJobRecord[]> {
  const res = await fetch(`${API_BASE_URL}/video/jobs`);
  if (!res.ok) throw new Error(`Failed to load render jobs (${res.status})`);
  return res.json() as Promise<RenderJobRecord[]>;
}

export async function cancelRenderJob(jobId: string): Promise<RenderJobRecord> {
  const res = await fetch(`${API_BASE_URL}/video/jobs/${jobId}/cancel`, {
    method: "POST",
  });
  if (!res.ok) throw new Error(`Failed to cancel job (${res.status})`);
  return res.json() as Promise<RenderJobRecord>;
}

export type WorkflowStage =
  | "input"
  | "analysis"
  | "planning"
  | "approval"
  | "script"
  | "storyboard"
  | "audio"
  | "transcript"
  | "visual"
  | "video"
  | "qc"
  | "export";

export type WorkflowTaskStatus =
  | "pending"
  | "queued"
  | "running"
  | "completed"
  | "blocked"
  | "failed"
  | "cancelled";

export interface WorkflowStageMeta {
  stage: WorkflowStage;
  label: string;
  purpose: string;
  output: string;
}

export interface WorkflowStageState {
  stage: WorkflowStage;
  status: WorkflowTaskStatus;
  version: number;
  invalidated: boolean;
  updatedAt: string;
  note: string;
}

export interface WorkflowTransitionLog {
  timestamp: string;
  stage: WorkflowStage;
  fromStatus: WorkflowTaskStatus;
  toStatus: WorkflowTaskStatus;
  note: string;
}

export interface WorkflowState {
  currentStage: WorkflowStage;
  planApproved: boolean;
  approvedPlanVersion: number | null;
  stages: Record<WorkflowStage, WorkflowStageState>;
  history: WorkflowTransitionLog[];
}

export async function fetchWorkflowStages(): Promise<WorkflowStageMeta[]> {
  const res = await fetch(`${API_BASE_URL}/workflow/stages`);
  if (!res.ok) throw new Error(`Failed to load stages (${res.status})`);
  const data = (await res.json()) as { stages: WorkflowStageMeta[] };
  return data.stages;
}

export async function fetchProjectWorkflow(
  projectId: string
): Promise<WorkflowState> {
  const res = await fetch(`${API_BASE_URL}/workflow/${projectId}`);
  if (!res.ok) throw new Error(`Failed to load workflow (${res.status})`);
  return res.json() as Promise<WorkflowState>;
}

export async function advanceWorkflowStage(
  projectId: string,
  payload: { stage: WorkflowStage; status: WorkflowTaskStatus; note?: string }
): Promise<WorkflowState> {
  const res = await fetch(`${API_BASE_URL}/workflow/${projectId}/advance`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    let detail = `Transition failed (${res.status})`;
    try {
      const err = (await res.json()) as { detail?: string };
      if (err.detail) detail = err.detail;
    } catch {
      // Keep fallback.
    }
    throw new Error(detail);
  }
  return res.json() as Promise<WorkflowState>;
}

export async function approveWorkflowPlan(
  projectId: string,
  payload: { planVersion?: number; note?: string } = {}
): Promise<WorkflowState> {
  const res = await fetch(
    `${API_BASE_URL}/workflow/${projectId}/approve-plan`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }
  );
  if (!res.ok) {
    let detail = `Approval failed (${res.status})`;
    try {
      const err = (await res.json()) as { detail?: string };
      if (err.detail) detail = err.detail;
    } catch {
      // Keep fallback.
    }
    throw new Error(detail);
  }
  return res.json() as Promise<WorkflowState>;
}

export async function invalidateWorkflowFromStage(
  projectId: string,
  payload: { fromStage: WorkflowStage; note?: string }
): Promise<WorkflowState> {
  const res = await fetch(`${API_BASE_URL}/workflow/${projectId}/invalidate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`Invalidation failed (${res.status})`);
  return res.json() as Promise<WorkflowState>;
}

export async function deleteImageHistoryItem(imageId: string): Promise<void> {
  const response = await fetch(`${API_BASE_URL}/comfyui/history/${imageId}`, {
    method: "DELETE",
  });
  if (!response.ok) {
    throw new Error(`Failed to delete image (${response.status})`);
  }
}

export function getComfyUIImageUrl(imagePath: string): string {
  if (imagePath.startsWith("http")) return imagePath;
  return `${API_BASE_URL}${imagePath}`;
}

export interface UpscaleImagePayload {
  image?: File;
  sourceImageId?: string;
  modelName?: string;
  promptLabel?: string;
}

export async function upscaleComfyUIImage(
  payload: UpscaleImagePayload
): Promise<ImageRecord> {
  const formData = new FormData();
  if (payload.image) formData.append("image", payload.image);
  if (payload.sourceImageId) {
    formData.append("source_image_id", payload.sourceImageId);
  }
  if (payload.modelName) formData.append("model_name", payload.modelName);
  if (payload.promptLabel) formData.append("prompt_label", payload.promptLabel);

  const response = await fetch(`${API_BASE_URL}/comfyui/upscale`, {
    method: "POST",
    body: formData,
  });

  if (!response.ok) {
    let detail = `Upscale failed (${response.status})`;
    try {
      const errorData = (await response.json()) as { detail?: string };
      if (errorData.detail) detail = errorData.detail;
    } catch {
      // Keep fallback message.
    }
    throw new Error(detail);
  }

  return response.json() as Promise<ImageRecord>;
}

export interface InpaintImagePayload {
  image?: File;
  sourceImageId?: string;
  mask: Blob;
  prompt: string;
  negativePrompt?: string;
  checkpoint?: string;
  steps?: number;
  cfg?: number;
  denoise?: number;
  seed?: number;
}

export interface BatchImageGeneratePayload {
  prompts: string[];
  variations_per_prompt?: number;
  width?: number;
  height?: number;
  steps?: number;
  cfg?: number;
  sampler_name?: string;
  scheduler?: string;
}

export async function generateComfyUIBatch(
  payload: BatchImageGeneratePayload
): Promise<ImageRecord[]> {
  const response = await fetch(`${API_BASE_URL}/comfyui/batch`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    let detail = `Batch image generation failed (${response.status})`;
    try {
      const errorData = (await response.json()) as { detail?: string };
      if (errorData.detail) detail = errorData.detail;
    } catch {
      // Keep fallback message.
    }
    throw new Error(detail);
  }
  const data = (await response.json()) as { items: ImageRecord[] };
  return data.items;
}

export async function inpaintComfyUIImage(
  payload: InpaintImagePayload
): Promise<ImageRecord> {
  const formData = new FormData();
  if (payload.image) formData.append("image", payload.image);
  if (payload.sourceImageId) {
    formData.append("source_image_id", payload.sourceImageId);
  }
  formData.append("mask", payload.mask, "mask.png");
  formData.append("prompt", payload.prompt);
  if (payload.negativePrompt !== undefined) {
    formData.append("negative_prompt", payload.negativePrompt);
  }
  if (payload.checkpoint) formData.append("checkpoint", payload.checkpoint);
  if (payload.steps !== undefined) formData.append("steps", String(payload.steps));
  if (payload.cfg !== undefined) formData.append("cfg", String(payload.cfg));
  if (payload.denoise !== undefined) {
    formData.append("denoise", String(payload.denoise));
  }
  if (payload.seed !== undefined) formData.append("seed", String(payload.seed));

  const response = await fetch(`${API_BASE_URL}/comfyui/inpaint`, {
    method: "POST",
    body: formData,
  });

  if (!response.ok) {
    let detail = `Inpainting failed (${response.status})`;
    try {
      const errorData = (await response.json()) as { detail?: string };
      if (errorData.detail) detail = errorData.detail;
    } catch {
      // Keep fallback message.
    }
    throw new Error(detail);
  }

  return response.json() as Promise<ImageRecord>;
}
