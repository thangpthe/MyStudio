import { useEffect, useMemo, useState } from "react";
import { Player } from "@remotion/player";
import {
  ArrowDown,
  ArrowUp,
  Download,
  Film,
  Loader2,
  Plus,
  Trash2,
  Wand2,
} from "lucide-react";
import {
  AudioRecord,
  deleteVideoHistoryItem,
  fetchHistory,
  fetchImageHistory,
  fetchVideoHistory,
  getComfyUIImageUrl,
  getHistoryAudioUrl,
  getVideoFileUrl,
  ImageRecord,
  renderRemotionVideo,
  VideoRecord,
} from "../api";
import { SubtitleCue, VideoScene } from "../../../remotion/src/types";
import { VideoComposition } from "../../../remotion/src/VideoComposition";

interface TimelineScene {
  uid: string;
  imageId: string;
  imagePath: string;
  imageUrl: string;
  prompt: string;
  durationSeconds: number;
}

function parseSubtitlesInput(raw: string): SubtitleCue[] {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const cues: SubtitleCue[] = [];
  for (const line of lines) {
    // Format: "0.0 - 3.5 | Subtitle text"
    const match = line.match(
      /^(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*\|\s*(.+)$/
    );
    if (match) {
      const start = Number(match[1]);
      const end = Number(match[2]);
      const text = match[3].trim();
      if (text && end > start) {
        cues.push({ start, end, text });
      }
    }
  }
  return cues;
}

export default function VideoPage() {
  const [title, setTitle] = useState("My Video");
  const [images, setImages] = useState<ImageRecord[]>([]);
  const [audios, setAudios] = useState<AudioRecord[]>([]);
  const [videos, setVideos] = useState<VideoRecord[]>([]);

  const [timeline, setTimeline] = useState<TimelineScene[]>([]);
  const [selectedAudioId, setSelectedAudioId] = useState<string>("");
  const [subtitlesRaw, setSubtitlesRaw] = useState(
    "0.0 - 3.5 | Xin chào! Video này được dựng tự động bằng Remotion.\n3.5 - 7.0 | Kết hợp ảnh từ ComfyUI và giọng đọc AI."
  );

  const [rendering, setRendering] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetchImageHistory()
      .then((items) => {
        setImages(items);
        if (items.length > 0) {
          setTimeline((prev) =>
            prev.length > 0
              ? prev
              : items.slice(0, 3).map((img, i) => ({
                  uid: `${img.id}-${i}`,
                  imageId: img.id,
                  imagePath: img.image_url,
                  imageUrl: getComfyUIImageUrl(img.image_url),
                  prompt: img.prompt,
                  durationSeconds: 4,
                }))
          );
        }
      })
      .catch(() => {});

    void fetchHistory()
      .then((res) => {
        setAudios(res.items);
        if (res.items.length > 0) {
          setSelectedAudioId((prev) => prev || res.items[0].id);
        }
      })
      .catch(() => {});

    void fetchVideoHistory().then(setVideos).catch(() => {});
  }, []);

  const selectedAudio = useMemo(
    () => audios.find((a) => a.id === selectedAudioId) || null,
    [audios, selectedAudioId]
  );

  const parsedSubtitles = useMemo(
    () => parseSubtitlesInput(subtitlesRaw),
    [subtitlesRaw]
  );

  const fps = 30;
  const totalSeconds = useMemo(
    () =>
      timeline.reduce(
        (sum, s) => sum + Math.max(0.5, s.durationSeconds || 3),
        0
      ),
    [timeline]
  );
  const durationInFrames = Math.max(30, Math.round(totalSeconds * fps));

  const playerScenes: VideoScene[] = useMemo(
    () =>
      timeline.map((s) => ({
        imageUrl: s.imageUrl,
        durationSeconds: s.durationSeconds,
      })),
    [timeline]
  );

  const addScene = (img: ImageRecord) => {
    setTimeline((prev) => [
      ...prev,
      {
        uid: `${img.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        imageId: img.id,
        imagePath: img.image_url,
        imageUrl: getComfyUIImageUrl(img.image_url),
        prompt: img.prompt,
        durationSeconds: 4,
      },
    ]);
  };

  const moveScene = (index: number, delta: -1 | 1) => {
    setTimeline((prev) => {
      const next = [...prev];
      const target = index + delta;
      if (target < 0 || target >= next.length) return prev;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const removeScene = (uid: string) => {
    setTimeline((prev) => prev.filter((s) => s.uid !== uid));
  };

  const matchDurationToAudio = () => {
    if (!selectedAudio || timeline.length === 0) return;
    const perScene = Number(
      Math.max(1, selectedAudio.duration_seconds / timeline.length).toFixed(2)
    );
    setTimeline((prev) =>
      prev.map((s) => ({ ...s, durationSeconds: perScene }))
    );
  };

  const handleRender = async () => {
    if (timeline.length === 0) {
      setError("Vui lòng thêm ít nhất 1 ảnh vào Timeline.");
      return;
    }

    setRendering(true);
    setError(null);

    try {
      const created = await renderRemotionVideo({
        title: title.trim(),
        scenes: timeline.map((s) => ({
          image_url: s.imagePath,
          duration_seconds: s.durationSeconds,
        })),
        audio_url: selectedAudio ? selectedAudio.audio_url : undefined,
        subtitles: parsedSubtitles,
        fps,
        width: 1280,
        height: 720,
      });
      setVideos((prev) => [created, ...prev]);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Render video thất bại."
      );
    } finally {
      setRendering(false);
    }
  };

  const handleDeleteVideo = async (id: string) => {
    try {
      await deleteVideoHistoryItem(id);
      setVideos((prev) => prev.filter((v) => v.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể xóa video.");
    }
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-white">
            Video Studio (Remotion)
          </h2>
          <p className="text-sm text-slate-400 mt-1">
            Ghép ảnh ComfyUI, giọng đọc TTS và phụ đề để xem trước & xuất MP4
            1280×720.
          </p>
        </div>

        <button
          type="button"
          disabled={rendering || timeline.length === 0}
          onClick={() => void handleRender()}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-400 to-indigo-500 px-5 py-2.5 text-sm font-semibold text-slate-950 shadow-lg shadow-sky-500/20 hover:opacity-95 disabled:opacity-50 cursor-pointer"
        >
          {rendering ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Đang render MP4...
            </>
          ) : (
            <>
              <Film className="h-4 w-4" />
              Xuất Video MP4 ({totalSeconds.toFixed(1)}s)
            </>
          )}
        </button>
      </header>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {error}
        </div>
      )}

      {/* Live Remotion Player */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
        <div className="flex items-center justify-between text-xs text-slate-400">
          <span>Xem trước trực tiếp (1280×720 • 30 FPS)</span>
          <span>Tổng thời lượng: {totalSeconds.toFixed(1)}s</span>
        </div>
        <div className="w-full overflow-hidden rounded-xl border border-slate-800 bg-slate-950">
          <Player
            component={VideoComposition}
            inputProps={{
              title,
              scenes: playerScenes,
              audioUrl: selectedAudio
                ? getHistoryAudioUrl(selectedAudio.audio_url)
                : undefined,
              subtitles: parsedSubtitles,
              fps,
            }}
            durationInFrames={durationInFrames}
            compositionWidth={1280}
            compositionHeight={720}
            fps={fps}
            controls
            style={{ width: "100%", aspectRatio: "16 / 9" }}
          />
        </div>
      </div>

      {/* Controls Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left: Timeline & Settings */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                Tiêu đề Video
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-2 text-sm text-slate-100"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Giọng đọc (Audio)
                </label>
                {selectedAudio && timeline.length > 0 && (
                  <button
                    type="button"
                    onClick={matchDurationToAudio}
                    className="inline-flex items-center gap-1 text-[11px] text-sky-400 hover:text-sky-300 cursor-pointer"
                  >
                    <Wand2 className="h-3 w-3" />
                    Khớp thời lượng
                  </button>
                )}
              </div>
              <select
                value={selectedAudioId}
                onChange={(e) => setSelectedAudioId(e.target.value)}
                className="w-full rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-2 text-sm text-slate-100"
              >
                <option value="">Không dùng audio</option>
                {audios.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.title} ({a.duration_seconds.toFixed(1)}s)
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Timeline Cảnh ({timeline.length})
            </h3>
            {timeline.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center border border-dashed border-slate-800 rounded-xl">
                Chọn ảnh từ thư viện bên phải để thêm vào Timeline.
              </p>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {timeline.map((scene, idx) => (
                  <div
                    key={scene.uid}
                    className="flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-950/70 p-2"
                  >
                    <img
                      src={scene.imageUrl}
                      alt={scene.prompt}
                      className="w-20 aspect-video object-cover rounded-lg shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs text-slate-200 truncate">
                        #{idx + 1} • {scene.prompt}
                      </p>
                      <div className="flex items-center gap-2 mt-1">
                        <span className="text-[11px] text-slate-400">
                          Thời lượng (s):
                        </span>
                        <input
                          type="number"
                          min={0.5}
                          max={60}
                          step={0.5}
                          value={scene.durationSeconds}
                          onChange={(e) => {
                            const val = Math.max(0.5, Number(e.target.value));
                            setTimeline((prev) =>
                              prev.map((item) =>
                                item.uid === scene.uid
                                  ? { ...item, durationSeconds: val }
                                  : item
                              )
                            );
                          }}
                          className="w-16 rounded-md border border-slate-800 bg-slate-900 px-2 py-0.5 text-xs text-slate-100"
                        />
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => moveScene(idx, -1)}
                        className="p-1 rounded bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
                      >
                        <ArrowUp className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveScene(idx, 1)}
                        className="p-1 rounded bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
                      >
                        <ArrowDown className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeScene(scene.uid)}
                        className="p-1 rounded bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
              Phụ đề (định dạng: bắt_đầu - kết_thúc | nội dung)
            </label>
            <textarea
              rows={3}
              value={subtitlesRaw}
              onChange={(e) => setSubtitlesRaw(e.target.value)}
              className="w-full rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-2 text-xs text-slate-200 font-mono"
            />
          </div>
        </section>

        {/* Right: Image Picker */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Kho ảnh ComfyUI ({images.length}) — Nhấn để thêm vào Video
          </h3>
          {images.length === 0 ? (
            <p className="text-xs text-slate-500 py-10 text-center border border-dashed border-slate-800 rounded-xl">
              Chưa có ảnh nào. Hãy tạo ảnh ở tab Image Gen trước.
            </p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-[420px] overflow-y-auto pr-1">
              {images.map((img) => (
                <button
                  key={img.id}
                  type="button"
                  onClick={() => addScene(img)}
                  className="group relative rounded-xl border border-slate-800 bg-slate-950 overflow-hidden text-left hover:border-sky-500/50 cursor-pointer"
                >
                  <img
                    src={getComfyUIImageUrl(img.image_url)}
                    alt={img.prompt}
                    className="w-full aspect-video object-cover"
                  />
                  <span className="absolute top-1.5 right-1.5 h-6 w-6 rounded-full bg-slate-950/80 text-sky-400 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                    <Plus className="h-3.5 w-3.5" />
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Rendered Videos Gallery */}
      {videos.length > 0 && (
        <section className="space-y-4">
          <h3 className="text-lg font-semibold text-white">
            Video đã xuất ({videos.length})
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {videos.map((v) => {
              const url = getVideoFileUrl(v.video_url);
              return (
                <article
                  key={v.id}
                  className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-3"
                >
                  <video
                    controls
                    src={url}
                    className="w-full aspect-video rounded-xl bg-slate-950"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <h4 className="text-sm font-semibold text-white truncate">
                        {v.title}
                      </h4>
                      <p className="text-[11px] text-slate-400">
                        {v.width}×{v.height} • {v.duration_seconds}s •{" "}
                        {v.scene_count} cảnh
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <a
                        href={url}
                        download={`${v.id}.mp4`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-sky-500/15 text-sky-300 border border-sky-500/30 hover:bg-sky-500/25"
                      >
                        <Download className="h-3.5 w-3.5" />
                        MP4
                      </a>
                      <button
                        type="button"
                        onClick={() => void handleDeleteVideo(v.id)}
                        className="p-1.5 rounded-lg bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
