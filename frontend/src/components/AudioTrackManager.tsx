import { ChangeEvent, useEffect, useRef, useState } from "react";
import {
  AudioRecord,
  AssetItem,
  getAssetUrl,
  getHistoryAudioUrl,
  listAssets,
  StudioAudioTrack,
  uploadAsset,
} from "../api";

const SUPPORTED_AUDIO_EXTENSIONS = new Set([".mp3", ".wav", ".ogg", ".flac"]);
const MAX_AUDIO_UPLOAD_BYTES = 500 * 1024 * 1024;

interface AudioTrackManagerProps {
  audioHistory: AudioRecord[];
  audioTracks: StudioAudioTrack[];
  selectedAudioTrackId: string | null;
  fps: number;
  videoDurationSeconds: number;
  onSelectAudioTrack: (trackId: string) => void;
  onAudioTracksChange: (
    updater: (tracks: StudioAudioTrack[]) => StudioAudioTrack[]
  ) => void;
}

interface AudioPreviewSource {
  key: string;
  url: string;
}

export function resolveStudioAudioUrl(url: string): string {
  if (/^(?:https?:\/\/|data:)/i.test(url)) return url;
  if (url.startsWith("/assets/files/")) return getAssetUrl(url);
  return getHistoryAudioUrl(url);
}

export function getAudioUploadError(
  fileName: string,
  fileSize: number
): string | null {
  const extension = fileName.slice(fileName.lastIndexOf(".")).toLowerCase();
  if (!SUPPORTED_AUDIO_EXTENSIONS.has(extension)) {
    return "Supported audio formats are MP3, WAV, OGG, and FLAC.";
  }
  if (!Number.isFinite(fileSize) || fileSize < 0) {
    return "The selected file has an invalid size.";
  }
  if (fileSize === 0) {
    return "Audio files must not be empty.";
  }
  if (fileSize > MAX_AUDIO_UPLOAD_BYTES) {
    return "Audio files must be 500 MiB or smaller.";
  }
  return null;
}

function createTrackId(): string {
  return `audio_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function formatDuration(duration: number | null | undefined): string {
  if (
    typeof duration !== "number" ||
    !Number.isFinite(duration) ||
    duration <= 0
  ) {
    return "Duration unavailable";
  }
  return `${duration.toFixed(1)}s`;
}

function readAudioDuration(url: string): Promise<number | null> {
  return new Promise((resolve) => {
    const audio = new Audio();
    let settled = false;
    let timeoutId = 0;

    const finish = (duration: number | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      audio.removeEventListener("loadedmetadata", handleLoadedMetadata);
      audio.removeEventListener("error", handleError);
      audio.removeAttribute("src");
      audio.load();
      resolve(duration);
    };

    const handleLoadedMetadata = () => {
      finish(
        Number.isFinite(audio.duration) && audio.duration > 0
          ? audio.duration
          : null
      );
    };
    const handleError = () => finish(null);

    audio.preload = "metadata";
    audio.addEventListener("loadedmetadata", handleLoadedMetadata);
    audio.addEventListener("error", handleError);
    timeoutId = window.setTimeout(() => finish(null), 15000);
    audio.src = url;
    audio.load();
  });
}

export default function AudioTrackManager({
  audioHistory,
  audioTracks,
  selectedAudioTrackId,
  fps,
  videoDurationSeconds,
  onSelectAudioTrack,
  onAudioTracksChange,
}: AudioTrackManagerProps) {
  const [assets, setAssets] = useState<AssetItem[]>([]);
  const [assetDurations, setAssetDurations] = useState<
    Record<string, number | null>
  >({});
  const [assetsLoading, setAssetsLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [selectedHistoryId, setSelectedHistoryId] = useState("");
  const [previewSource, setPreviewSource] =
    useState<AudioPreviewSource | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    setAssetsLoading(true);
    setError(null);

    void listAssets({ file_type: "audio" })
      .then(async (items) => {
        const available = items.filter((asset) => !asset.missing);
        if (cancelled) return;
        setAssets(available);
        setAssetsLoading(false);

        const durations = await Promise.all(
          available.map(async (asset) => [
            asset.id,
            await readAudioDuration(getAssetUrl(asset.filePath)),
          ] as const)
        );
        if (!cancelled) setAssetDurations(Object.fromEntries(durations));
      })
      .catch((reason: unknown) => {
        if (!cancelled) {
          setError(
            reason instanceof Error
              ? reason.message
              : "Could not load audio assets."
          );
        }
      })
      .finally(() => {
        if (!cancelled) setAssetsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const isAssetAdded = (asset: AssetItem) =>
    audioTracks.some(
      (track) => track.assetId === asset.id || track.url === asset.filePath
    );

  const addAssetTrack = (asset: AssetItem, duration: number | null) => {
    if (duration === null || !Number.isFinite(duration) || duration <= 0) {
      setError("This audio file has no readable duration or cannot be played.");
      return;
    }

    onAudioTracksChange((tracks) => {
      if (
        tracks.some(
          (track) => track.assetId === asset.id || track.url === asset.filePath
        )
      ) {
        return tracks;
      }
      return [
        ...tracks,
        {
          id: createTrackId(),
          assetId: asset.id,
          url: asset.filePath,
          title: asset.name,
          durationSeconds: duration,
          startFrame: 0,
          volume: 1,
        },
      ];
    });
    setError(null);
  };

  const handleUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;

    const validationError = getAudioUploadError(file.name, file.size);
    if (validationError) {
      setError(validationError);
      return;
    }

    setUploading(true);
    setError(null);
    try {
      const asset = await uploadAsset(file);
      if (asset.fileType.toLowerCase() !== "audio") {
        throw new Error("The uploaded file was not recognized as audio.");
      }

      setAssets((current) => [
        asset,
        ...current.filter((item) => item.id !== asset.id),
      ]);
      const duration = await readAudioDuration(getAssetUrl(asset.filePath));
      setAssetDurations((current) => ({
        ...current,
        [asset.id]: duration,
      }));
      if (duration === null) {
        setError(
          "The file uploaded, but this browser could not read or play its audio."
        );
        return;
      }
      addAssetTrack(asset, duration);
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Could not upload audio."
      );
    } finally {
      setUploading(false);
    }
  };

  const addHistoryTrack = () => {
    const record = audioHistory.find((item) => item.id === selectedHistoryId);
    if (!record) return;

    onAudioTracksChange((tracks) => {
      if (tracks.some((track) => track.url === record.audio_url)) return tracks;
      return [
        ...tracks,
        {
          id: createTrackId(),
          url: record.audio_url,
          title: record.title,
          durationSeconds: record.duration_seconds,
          startFrame: 0,
          volume: 1,
        },
      ];
    });
    setSelectedHistoryId("");
    setError(null);
  };

  const updateTrack = (
    trackId: string,
    patch: Partial<Pick<StudioAudioTrack, "startFrame" | "volume">>
  ) => {
    onAudioTracksChange((tracks) =>
      tracks.map((track) =>
        track.id === trackId ? { ...track, ...patch } : track
      )
    );
  };

  const replaceTrack = (trackId: string, selection: string) => {
    const [sourceType, sourceId] = selection.split(":", 2);
    let replacement: Pick<
      StudioAudioTrack,
      "assetId" | "url" | "title" | "durationSeconds"
    > | null = null;

    if (sourceType === "asset") {
      const asset = assets.find((item) => item.id === sourceId);
      const duration = assetDurations[sourceId];
      if (asset && duration !== null && duration !== undefined) {
        replacement = {
          assetId: asset.id,
          url: asset.filePath,
          title: asset.name,
          durationSeconds: duration,
        };
      }
    } else if (sourceType === "history") {
      const record = audioHistory.find((item) => item.id === sourceId);
      if (record) {
        replacement = {
          assetId: undefined,
          url: record.audio_url,
          title: record.title,
          durationSeconds: record.duration_seconds,
        };
      }
    }

    if (!replacement) {
      setError("Could not replace the audio track with that source.");
      return;
    }

    onAudioTracksChange((tracks) =>
      tracks.map((track) =>
        track.id === trackId
          ? {
              ...track,
              ...replacement,
              trimStartFrame: undefined,
              clipDurationInFrames: undefined,
            }
          : track
      )
    );
    setError(null);
  };

  const changeTrackSource = (trackId: string, value: string) => {
    if (!value) return;
    if (value.startsWith("asset:") || value.startsWith("history:")) {
      replaceTrack(trackId, value);
    }
  };

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 space-y-3">
      <div className="flex items-center justify-between gap-2 text-xs">
        <h3 className="font-semibold text-slate-300">Audio tracks</h3>
        <span className="text-slate-500">
          Video: {videoDurationSeconds.toFixed(1)}s
        </span>
      </div>

      <div className="flex gap-2">
        <select
          aria-label="Add TTS audio from history"
          value={selectedHistoryId}
          onChange={(event) => setSelectedHistoryId(event.target.value)}
          className="min-w-0 flex-1 rounded-lg border border-slate-800 bg-slate-900 px-2 py-1.5 text-xs text-slate-200"
        >
          <option value="">Add from TTS history…</option>
          {audioHistory.map((record) => (
            <option key={record.id} value={record.id}>
              {record.title} ({formatDuration(record.duration_seconds)})
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={addHistoryTrack}
          disabled={!selectedHistoryId}
          className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs text-slate-200 disabled:opacity-50"
        >
          Add
        </button>
      </div>

      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-xs font-medium text-slate-300">Audio library</p>
          <p className="text-[10px] text-slate-500">
            MP3, WAV, OGG, or FLAC · up to 500 MiB
          </p>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept=".mp3,.wav,.ogg,.flac,audio/mpeg,audio/wav,audio/ogg,audio/flac"
          onChange={(event) => void handleUpload(event)}
          className="hidden"
          aria-label="Upload an audio file"
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading}
          className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs text-slate-200 disabled:opacity-50"
        >
          {uploading ? "Uploading…" : "Upload audio"}
        </button>
      </div>

      <div className="max-h-36 space-y-1 overflow-y-auto">
        {assetsLoading ? (
          <p className="text-xs text-slate-500">Loading audio assets…</p>
        ) : assets.length === 0 ? (
          <p className="text-xs text-slate-500">No audio assets found.</p>
        ) : (
          assets.map((asset) => {
            const duration = assetDurations[asset.id];
            const added = isAssetAdded(asset);
            return (
              <div
                key={asset.id}
                className="flex items-center gap-2 rounded-lg bg-slate-900/80 px-2 py-1.5"
              >
                <button
                  type="button"
                  onClick={() =>
                    setPreviewSource({
                      key: `asset:${asset.id}`,
                      url: getAssetUrl(asset.filePath),
                    })
                  }
                  className="shrink-0 text-[11px] text-sky-300 hover:text-sky-200"
                >
                  Preview
                </button>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs text-slate-200">{asset.name}</p>
                  <p className="text-[10px] text-slate-500">
                    {duration === undefined
                      ? "Reading metadata…"
                      : formatDuration(duration)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => addAssetTrack(asset, duration ?? null)}
                  disabled={
                    added ||
                    duration === undefined ||
                    duration === null ||
                    duration <= 0
                  }
                  className="rounded bg-slate-800 px-2 py-1 text-[10px] text-slate-200 disabled:opacity-50"
                >
                  {added ? "Added" : "Add"}
                </button>
              </div>
            );
          })
        )}
      </div>

      <div className="space-y-2 border-t border-slate-800 pt-2">
        <p className="text-xs font-medium text-slate-300">
          Tracks ({audioTracks.length})
        </p>
        {audioTracks.length === 0 ? (
          <p className="text-xs text-slate-500">No audio tracks assigned.</p>
        ) : (
          audioTracks.map((track) => (
            <div
              key={track.id}
              className={`space-y-2 rounded-lg border p-2 ${
                selectedAudioTrackId === track.id
                  ? "border-violet-400/70 bg-violet-500/10 ring-1 ring-violet-400/40"
                  : "border-transparent bg-slate-900/80"
              }`}
            >
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setPreviewSource({
                      key: `track:${track.id}`,
                      url: resolveStudioAudioUrl(track.url),
                    })
                  }
                  className="shrink-0 text-[11px] text-sky-300 hover:text-sky-200"
                  aria-label={`Preview ${track.title}`}
                >
                  Preview
                </button>
                <button
                  type="button"
                  aria-pressed={selectedAudioTrackId === track.id}
                  aria-label={`Select audio track ${track.title}`}
                  onClick={() => onSelectAudioTrack(track.id)}
                  className="min-w-0 flex-1 truncate text-left text-xs text-slate-200 hover:text-white"
                  title={track.title}
                >
                  {track.title} · {formatDuration(track.durationSeconds)}
                </button>
                <select
                  aria-label={`Replace source for ${track.title}`}
                  value=""
                  onChange={(event) =>
                    changeTrackSource(track.id, event.target.value)
                  }
                  className="max-w-32 rounded border border-slate-800 bg-slate-950 px-1.5 py-1 text-[10px] text-slate-300"
                >
                  <option value="">Replace…</option>
                  {assets.map((asset) => (
                    <option
                      key={`asset:${asset.id}`}
                      value={`asset:${asset.id}`}
                      disabled={
                        assetDurations[asset.id] === undefined ||
                        assetDurations[asset.id] === null
                      }
                    >
                      Asset: {asset.name}
                    </option>
                  ))}
                  {audioHistory.map((record) => (
                    <option
                      key={`history:${record.id}`}
                      value={`history:${record.id}`}
                    >
                      TTS: {record.title}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() =>
                    onAudioTracksChange((tracks) =>
                      tracks.filter((item) => item.id !== track.id)
                    )
                  }
                  className="text-slate-500 hover:text-rose-300"
                  aria-label={`Remove ${track.title}`}
                >
                  ×
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="text-[10px] text-slate-400">
                  Start time (s)
                  <input
                    type="number"
                    min={0}
                    step={1 / Math.max(1, fps)}
                    value={track.startFrame / Math.max(1, fps)}
                    onChange={(event) => {
                      if (event.target.value === "") return;
                      const seconds = Number(event.target.value);
                      if (!Number.isFinite(seconds) || seconds < 0) {
                        setError("Track start time must be a non-negative number.");
                        return;
                      }
                      updateTrack(track.id, {
                        startFrame: Math.round(seconds * Math.max(1, fps)),
                      });
                      setError(null);
                    }}
                    className="mt-1 w-full rounded border border-slate-800 bg-slate-950 px-2 py-1 text-xs text-slate-100"
                    aria-label={`Start time for ${track.title} in seconds`}
                  />
                </label>
                <label className="text-[10px] text-slate-400">
                  Volume ({Math.round(track.volume * 100)}%)
                  <input
                    type="range"
                    min={0}
                    max={2}
                    step={0.05}
                    value={track.volume}
                    onChange={(event) => {
                      const volume = Number(event.target.value);
                      if (!Number.isFinite(volume) || volume < 0 || volume > 2) {
                        setError("Track volume must be between 0 and 2.");
                        return;
                      }
                      updateTrack(track.id, { volume });
                      setError(null);
                    }}
                    className="mt-2 w-full accent-sky-400"
                    aria-label={`Volume for ${track.title}`}
                  />
                </label>
              </div>
            </div>
          ))
        )}
      </div>

      {previewSource && (
        <audio
          key={previewSource.key}
          src={previewSource.url}
          controls
          preload="none"
          className="w-full"
          onError={() =>
            setError("Could not play this audio source in the browser.")
          }
        />
      )}
      {error && (
        <p role="alert" className="text-xs text-rose-300">
          {error}
        </p>
      )}
    </section>
  );
}
