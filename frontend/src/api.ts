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

export const API_BASE_URL =
  import.meta.env.VITE_API_URL?.replace(/\/$/, "") || "http://127.0.0.1:8000";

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