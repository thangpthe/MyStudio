import { useEffect, useRef, useState } from "react";
import {
  Captions,
  Download,
  FileAudio,
  FileText,
  Loader2,
  Play,
  Trash2,
  Upload,
  Wand2,
} from "lucide-react";

import {
  transcribeAudio,
  type TranscriptionResult,
  type TranscriptionSegment,
} from "../api";

type ModelSize =
  | "tiny"
  | "base"
  | "small"
  | "medium"
  | "large-v3"
  | "large-v3-turbo";

type Device = "auto" | "cpu" | "cuda";

type ComputeType =
  | "auto"
  | "int8"
  | "int8_float16"
  | "float16"
  | "float32";

const MODEL_OPTIONS: { value: ModelSize; label: string }[] = [
  { value: "tiny", label: "Tiny – nhanh, độ chính xác thấp" },
  { value: "base", label: "Base – nhẹ" },
  { value: "small", label: "Small – cân bằng" },
  { value: "medium", label: "Medium – độ chính xác cao" },
  { value: "large-v3", label: "Large v3 – chất lượng cao" },
  { value: "large-v3-turbo", label: "Large v3 Turbo – nhanh, chất lượng cao" },
];

const LANGUAGE_OPTIONS = [
  { value: "auto", label: "Tự động nhận diện" },
  { value: "vi", label: "Tiếng Việt" },
  { value: "en", label: "English" },
  { value: "zh", label: "中文" },
  { value: "ja", label: "日本語" },
  { value: "ko", label: "한국어" },
  { value: "fr", label: "Français" },
  { value: "es", label: "Español" },
  { value: "de", label: "Deutsch" },
];

const DEVICE_OPTIONS: { value: Device; label: string }[] = [
  { value: "auto", label: "Tự động" },
  { value: "cpu", label: "CPU" },
  { value: "cuda", label: "NVIDIA CUDA" },
];

const COMPUTE_OPTIONS: { value: ComputeType; label: string }[] = [
  { value: "auto", label: "Auto" },
  { value: "int8", label: "INT8" },
  { value: "int8_float16", label: "INT8 + FLOAT16" },
  { value: "float16", label: "FLOAT16" },
  { value: "float32", label: "FLOAT32" },
];

const ACCEPTED_AUDIO =
  ".wav,.mp3,.m4a,.mp4,.aac,.flac,.ogg,.opus,.webm,.wma,.aiff,.aif";

// Class dùng chung cho tất cả <select>: đặt cả màu nền, màu chữ và color-scheme
// để danh sách option native hiển thị đúng ở cả light và dark mode.
const SELECT_CLASS =
  "w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground shadow-sm outline-none transition-colors focus:border-primary focus:ring-2 focus:ring-primary/20 [color-scheme:dark]";

const OPTION_CLASS = "bg-[#050816] text-white";

function formatTime(seconds: number): string {
  const safeSeconds = Math.max(0, seconds || 0);
  const minutes = Math.floor(safeSeconds / 60);
  const remainingSeconds = safeSeconds - minutes * 60;

  return `${String(minutes).padStart(2, "0")}:${remainingSeconds
    .toFixed(2)
    .padStart(5, "0")}`;
}

function formatSrtTime(seconds: number): string {
  const milliseconds = Math.max(0, Math.round(seconds * 1000));
  const hours = Math.floor(milliseconds / 3_600_000);
  const minutes = Math.floor((milliseconds % 3_600_000) / 60_000);
  const secs = Math.floor((milliseconds % 60_000) / 1000);
  const ms = milliseconds % 1000;

  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(
    2,
    "0",
  )}:${String(secs).padStart(2, "0")},${String(ms).padStart(3, "0")}`;
}

function formatVttTime(seconds: number): string {
  return formatSrtTime(seconds).replace(",", ".");
}

function downloadTextFile(
  content: string,
  filename: string,
  mimeType: string,
) {
  const blob = new Blob([content], {
    type: `${mimeType};charset=utf-8`,
  });

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");

  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();

  URL.revokeObjectURL(url);
}

function buildSrt(segments: TranscriptionSegment[]): string {
  return segments
    .map(
      (segment, index) =>
        `${index + 1}\n${formatSrtTime(segment.start)} --> ${formatSrtTime(
          segment.end,
        )}\n${segment.text.trim()}`,
    )
    .join("\n\n");
}

function buildVtt(segments: TranscriptionSegment[]): string {
  const body = segments
    .map(
      (segment) =>
        `${formatVttTime(segment.start)} --> ${formatVttTime(
          segment.end,
        )}\n${segment.text.trim()}`,
    )
    .join("\n\n");

  return `WEBVTT\n\n${body}`;
}

function buildTxt(segments: TranscriptionSegment[]): string {
  return segments.map((segment) => segment.text.trim()).join("\n");
}

export default function SubtitlesPage() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const segmentRefs = useRef<(HTMLDivElement | null)[]>([]);

  const [file, setFile] = useState<File | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);

  const [modelSize, setModelSize] = useState<ModelSize>("small");
  const [language, setLanguage] = useState("vi");
  const [device, setDevice] = useState<Device>("auto");
  const [computeType, setComputeType] = useState<ComputeType>("auto");

  const [wordTimestamps, setWordTimestamps] = useState(true);
  const [vadFilter, setVadFilter] = useState(true);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<TranscriptionResult | null>(null);

  const [segments, setSegments] = useState<TranscriptionSegment[]>([]);
  const [activeSegment, setActiveSegment] = useState<number | null>(null);

  useEffect(() => {
    return () => {
      if (audioUrl) {
        URL.revokeObjectURL(audioUrl);
      }
    };
  }, [audioUrl]);

  const handleFileChange = (selectedFile?: File) => {
    if (!selectedFile) return;

    const extension = selectedFile.name.split(".").pop()?.toLowerCase();

    const allowedExtensions = ACCEPTED_AUDIO.split(",").map((item) =>
      item.replace(".", ""),
    );

    if (!extension || !allowedExtensions.includes(extension)) {
      setError("Định dạng file không được hỗ trợ.");
      return;
    }

    if (selectedFile.size > 500 * 1024 * 1024) {
      setError("File vượt quá giới hạn 500 MB.");
      return;
    }

    if (audioUrl) {
      URL.revokeObjectURL(audioUrl);
    }

    setFile(selectedFile);
    setAudioUrl(URL.createObjectURL(selectedFile));
    setResult(null);
    setSegments([]);
    setActiveSegment(null);
    setError("");
  };

  const handleTranscribe = async () => {
    if (!file) {
      setError("Vui lòng chọn file âm thanh trước.");
      return;
    }

    setLoading(true);
    setError("");
    setResult(null);
    setSegments([]);

    try {
      const response = await transcribeAudio({
        audio: file,
        model_size: modelSize,
        language,
        device,
        compute_type: computeType,
        word_timestamps: wordTimestamps,
        vad_filter: vadFilter,
      });

      setResult(response);
      setSegments(response.segments || []);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Không thể tạo phụ đề. Vui lòng thử lại.";

      setError(message);
    } finally {
      setLoading(false);
    }
  };

  const updateSegment = (
    index: number,
    field: "text" | "start" | "end",
    value: string,
  ) => {
    setSegments((current) =>
      current.map((segment, currentIndex) => {
        if (currentIndex !== index) return segment;

        if (field === "text") {
          return { ...segment, text: value };
        }

        const parsedValue = Number(value);

        return {
          ...segment,
          [field]: Number.isFinite(parsedValue)
            ? Math.max(0, parsedValue)
            : 0,
        };
      }),
    );
  };

  const deleteSegment = (index: number) => {
    setSegments((current) =>
      current.filter((_, currentIndex) => currentIndex !== index),
    );

    setActiveSegment(null);
  };

  const playSegment = (segment: TranscriptionSegment, index: number) => {
    const audio = audioRef.current;
    if (!audio) return;

    audio.currentTime = Math.max(0, segment.start);
    setActiveSegment(index);

    void audio.play();
  };

  const handleTimeUpdate = () => {
    const audio = audioRef.current;
    if (!audio) return;

    const currentIndex = segments.findIndex(
      (segment) =>
        audio.currentTime >= segment.start &&
        audio.currentTime <= segment.end,
    );

    setActiveSegment(currentIndex >= 0 ? currentIndex : null);
  };

  const exportSrt = () => {
    if (segments.length === 0) return;

    downloadTextFile(buildSrt(segments), "subtitles.srt", "text/plain");
  };

  const exportVtt = () => {
    if (segments.length === 0) return;

    downloadTextFile(buildVtt(segments), "subtitles.vtt", "text/vtt");
  };

  const exportTxt = () => {
    if (segments.length === 0) return;

    downloadTextFile(buildTxt(segments), "transcript.txt", "text/plain");
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 md:p-6">
      <div className="flex items-center gap-3">
        <div className="rounded-xl bg-primary/10 p-3 text-primary">
          <Captions size={26} />
        </div>

        <div>
          <h1 className="text-2xl font-bold">Speech to Text</h1>
          <p className="text-sm text-muted-foreground">
            Chuyển âm thanh thành văn bản và tạo phụ đề bằng faster-whisper.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[360px_1fr]">
        <div className="space-y-5 rounded-xl border bg-card p-5">
          <div>
            <h2 className="mb-3 flex items-center gap-2 font-semibold">
              <FileAudio size={18} />
              File âm thanh
            </h2>

            <input
              ref={fileInputRef}
              type="file"
              accept={ACCEPTED_AUDIO}
              className="hidden"
              onChange={(event) => handleFileChange(event.target.files?.[0])}
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-6 text-center transition hover:border-primary hover:bg-primary/5"
            >
              <Upload size={28} className="text-primary" />
              <span className="font-medium">Chọn file âm thanh</span>
              <span className="text-xs text-muted-foreground">
                WAV, MP3, M4A, MP4, FLAC, OGG...
              </span>
              <span className="text-xs text-muted-foreground">
                Tối đa 500 MB
              </span>
            </button>

            {file && (
              <div className="mt-3 rounded-lg bg-muted p-3">
                <p className="break-all text-sm font-medium">{file.name}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {(file.size / (1024 * 1024)).toFixed(2)} MB
                </p>
              </div>
            )}
          </div>

          {audioUrl && (
            <div>
              <label className="mb-2 block text-sm font-medium">
                Nghe thử
              </label>

              <audio
                ref={audioRef}
                src={audioUrl}
                controls
                className="w-full"
                onTimeUpdate={handleTimeUpdate}
              />
            </div>
          )}

          <div className="border-t pt-4">
            <h2 className="mb-4 font-semibold">Cấu hình nhận dạng</h2>

            <div className="space-y-4">
              <div>
                <label className="mb-1 block text-sm font-medium">
                  Whisper model
                </label>

                <select
                  value={modelSize}
                  onChange={(event) =>
                    setModelSize(event.target.value as ModelSize)
                  }
                  className={SELECT_CLASS}
                >
                  {MODEL_OPTIONS.map((option) => (
                    <option
                      key={option.value}
                      value={option.value}
                      className={OPTION_CLASS}
                    >
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium">
                  Ngôn ngữ
                </label>

                <select
                  value={language}
                  onChange={(event) => setLanguage(event.target.value)}
                  className={SELECT_CLASS}
                >
                  {LANGUAGE_OPTIONS.map((option) => (
                    <option
                      key={option.value}
                      value={option.value}
                      className={OPTION_CLASS}
                    >
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium">
                  Thiết bị xử lý
                </label>

                <select
                  value={device}
                  onChange={(event) => setDevice(event.target.value as Device)}
                  className={SELECT_CLASS}
                >
                  {DEVICE_OPTIONS.map((option) => (
                    <option
                      key={option.value}
                      value={option.value}
                      className={OPTION_CLASS}
                    >
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium">
                  Compute type
                </label>

                <select
                  value={computeType}
                  onChange={(event) =>
                    setComputeType(event.target.value as ComputeType)
                  }
                  className={SELECT_CLASS}
                >
                  {COMPUTE_OPTIONS.map((option) => (
                    <option
                      key={option.value}
                      value={option.value}
                      className={OPTION_CLASS}
                    >
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={wordTimestamps}
                  onChange={(event) => setWordTimestamps(event.target.checked)}
                  className="h-4 w-4"
                />
                Nhận diện mốc thời gian từng từ
              </label>

              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={vadFilter}
                  onChange={(event) => setVadFilter(event.target.checked)}
                  className="h-4 w-4"
                />
                Lọc khoảng lặng (VAD)
              </label>
            </div>
          </div>

          <button
            type="button"
            onClick={handleTranscribe}
            disabled={!file || loading}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-3 font-semibold text-primary-foreground transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? (
              <>
                <Loader2 size={18} className="animate-spin" />
                Đang nhận dạng...
              </>
            ) : (
              <>
                <Wand2 size={18} />
                Tạo phụ đề
              </>
            )}
          </button>

          {error && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-600">
              {error}
            </div>
          )}
        </div>

        <div className="min-w-0 space-y-4">
          <div className="rounded-xl border bg-card p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 font-semibold">
                  <FileText size={18} />
                  Nội dung phụ đề
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {segments.length > 0
                    ? `${segments.length} đoạn phụ đề`
                    : "Chưa có dữ liệu phụ đề"}
                </p>
              </div>

              {segments.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={exportSrt}
                    className="rounded-lg border px-3 py-2 text-sm hover:bg-muted"
                  >
                    <Download size={15} className="mr-1 inline" />
                    SRT
                  </button>

                  <button
                    type="button"
                    onClick={exportVtt}
                    className="rounded-lg border px-3 py-2 text-sm hover:bg-muted"
                  >
                    <Download size={15} className="mr-1 inline" />
                    VTT
                  </button>

                  <button
                    type="button"
                    onClick={exportTxt}
                    className="rounded-lg border px-3 py-2 text-sm hover:bg-muted"
                  >
                    <Download size={15} className="mr-1 inline" />
                    TXT
                  </button>
                </div>
              )}
            </div>

            {result && (
              <div className="mb-4 grid grid-cols-2 gap-3 rounded-lg bg-muted p-3 text-sm md:grid-cols-4">
                <div>
                  <p className="text-xs text-muted-foreground">Ngôn ngữ</p>
                  <p className="font-semibold">{result.language}</p>
                </div>

                <div>
                  <p className="text-xs text-muted-foreground">Thời lượng</p>
                  <p className="font-semibold">
                    {formatTime(result.duration)}
                  </p>
                </div>

                <div>
                  <p className="text-xs text-muted-foreground">Model</p>
                  <p className="font-semibold">{result.model}</p>
                </div>

                <div>
                  <p className="text-xs text-muted-foreground">Thiết bị</p>
                  <p className="font-semibold">
                    {result.device} / {result.compute_type}
                  </p>
                </div>
              </div>
            )}

            {segments.length === 0 ? (
              <div className="flex min-h-72 flex-col items-center justify-center text-center text-muted-foreground">
                <Captions size={42} className="mb-3 opacity-40" />
                <p className="font-medium">Chưa có phụ đề</p>
                <p className="mt-1 text-sm">
                  Chọn file âm thanh và nhấn Tạo phụ đề để bắt đầu.
                </p>
              </div>
            ) : (
              <div className="max-h-[650px] space-y-3 overflow-y-auto pr-1">
                {segments.map((segment, index) => (
                  <div
                    key={`${segment.id}-${index}`}
                    ref={(element) => {
                      segmentRefs.current[index] = element;
                    }}
                    className={`rounded-lg border p-3 transition ${
                      activeSegment === index
                        ? "border-primary bg-primary/5"
                        : "bg-background"
                    }`}
                  >
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-muted-foreground">
                          #{index + 1}
                        </span>

                        <button
                          type="button"
                          onClick={() => playSegment(segment, index)}
                          title="Phát từ đoạn này"
                          className="rounded-md p-1.5 hover:bg-muted"
                        >
                          <Play size={15} />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => deleteSegment(index)}
                        title="Xóa đoạn"
                        className="rounded-md p-1.5 text-red-500 hover:bg-red-500/10"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>

                    <div className="mb-2 grid grid-cols-2 gap-2">
                      <label className="text-xs text-muted-foreground">
                        Bắt đầu (giây)
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={segment.start}
                          onChange={(event) =>
                            updateSegment(index, "start", event.target.value)
                          }
                          className="mt-1 w-full rounded-md border bg-background p-2 text-sm text-foreground"
                        />
                      </label>

                      <label className="text-xs text-muted-foreground">
                        Kết thúc (giây)
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={segment.end}
                          onChange={(event) =>
                            updateSegment(index, "end", event.target.value)
                          }
                          className="mt-1 w-full rounded-md border bg-background p-2 text-sm text-foreground"
                        />
                      </label>
                    </div>

                    <textarea
                      value={segment.text}
                      onChange={(event) =>
                        updateSegment(index, "text", event.target.value)
                      }
                      rows={2}
                      className="w-full resize-y rounded-md border bg-background p-2 text-sm text-foreground"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}