import { ChangeEvent, FormEvent, useEffect, useRef, useState } from "react";
import { AudioLines, Loader2, Upload, Volume2, Wand2 } from "lucide-react";
import { cloneVoice, previewReference } from "../api";
import AudioPlayerCard from "../components/AudioPlayerCard";

const REF_MAX_SECONDS = 8;
const REF_MIN_SECONDS = 3;

const VI_SAMPLE_TEXT =
  "Xin chào! Đây là giọng nói tiếng Việt được nhân bản trực tiếp trên máy bằng VieNeu-TTS.";

export default function ClonePage() {
  const [referenceFile, setReferenceFile] = useState<File | null>(null);
  const [refPreviewUrl, setRefPreviewUrl] = useState<string | null>(null);
  const [text, setText] = useState(VI_SAMPLE_TEXT);
  const [title, setTitle] = useState("");
  const [saveVoiceName, setSaveVoiceName] = useState("");
  const [refDenoise, setRefDenoise] = useState(0);
  const [refStart, setRefStart] = useState(0);
  const [refDuration, setRefDuration] = useState<number | null>(null);
  const [processedUrl, setProcessedUrl] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const previewSeq = useRef(0);
  const [useRefCodes, setUseRefCodes] = useState(true);
  const [temperature, setTemperature] = useState(0.5);
  const [topP, setTopP] = useState(0.9);
  const [speed, setSpeed] = useState(1.0);
  const [outputDenoise, setOutputDenoise] = useState(0);
  const [saveToHistory, setSaveToHistory] = useState(true);
  const [mode, setMode] = useState<"v3turbo" | "v3nano">("v3turbo");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [durationSeconds, setDurationSeconds] = useState<number | null>(null);
  const [enrolledVoice, setEnrolledVoice] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (refPreviewUrl) URL.revokeObjectURL(refPreviewUrl);
    };
  }, [refPreviewUrl]);

  useEffect(() => {
    return () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
  }, [audioUrl]);

  useEffect(() => {
    return () => {
      if (processedUrl) URL.revokeObjectURL(processedUrl);
    };
  }, [processedUrl]);

  // A processed preview is only valid for the settings it was made with.
  useEffect(() => {
    previewSeq.current += 1; // also discards any preview request still in flight
    setProcessedUrl(null);
  }, [referenceFile, refDenoise, refStart, mode]);

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] || null;
    setReferenceFile(file);
    setRefStart(0);
    setRefDuration(null);
    setError(null);
    setRefPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return file ? URL.createObjectURL(file) : null;
    });
  };

  const handlePreview = async () => {
    if (!referenceFile) return;
    const seq = previewSeq.current;
    setPreviewing(true);
    setError(null);
    try {
      const result = await previewReference({
        referenceAudio: referenceFile,
        refDenoise,
        refStart,
        mode,
      });
      if (seq !== previewSeq.current) return; // settings changed meanwhile
      setProcessedUrl(URL.createObjectURL(result.blob));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to preview reference."
      );
    } finally {
      setPreviewing(false);
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!referenceFile) {
      setError("Please upload a 3–8 second reference audio file.");
      return;
    }
    if (!text.trim()) {
      setError("Please enter text to synthesize.");
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const result = await cloneVoice({
        text,
        referenceAudio: referenceFile,
        refDenoise,
        refStart,
        useRefCodes,
        temperature,
        topP,
        saveVoiceName,
        saveToHistory,
        title,
        mode,
        speed,
        outputDenoise,
      });

      const nextUrl = URL.createObjectURL(result.blob);
      setAudioUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return nextUrl;
      });
      setDurationSeconds(result.durationSeconds);
      setEnrolledVoice(result.clonedVoice);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to clone voice."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-white">
            Voice Cloning (VieNeu-TTS)
          </h2>
          <p className="text-sm text-slate-400 mt-1">
            Upload a clean 3–8 second voice sample to clone and speak Vietnamese
            or English-Vietnamese text.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setText(VI_SAMPLE_TEXT)}
          className="inline-flex items-center gap-1.5 self-start px-3 py-2 rounded-xl text-xs font-medium bg-slate-900 border border-slate-800 text-slate-300 hover:text-white hover:border-slate-700 transition-colors cursor-pointer"
        >
          <Wand2 className="h-3.5 w-3.5 text-sky-400" />
          Vietnamese Sample
        </button>
      </header>

      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-slate-800/90 bg-slate-900/60 p-6 space-y-5 shadow-xl shadow-black/20"
      >
        <div className="space-y-3">
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400">
            Reference Voice Sample (3–8s WAV / MP3)
          </label>
          <label className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-slate-700 bg-slate-950/60 px-6 py-7 text-center hover:border-sky-500/60 transition-colors cursor-pointer">
            <Upload className="h-6 w-6 text-sky-400" />
            <span className="text-sm font-medium text-slate-200">
              {referenceFile
                ? referenceFile.name
                : "Click to choose a reference audio file"}
            </span>
            <span className="text-xs text-slate-500">
              Clear speech with minimal background noise gives the best clone
            </span>
            <input
              type="file"
              accept="audio/*"
              onChange={handleFileChange}
              className="hidden"
            />
          </label>

          {refPreviewUrl && (
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-1.5">
              <p className="text-xs text-slate-400">Reference Preview</p>
              <audio
                controls
                src={refPreviewUrl}
                className="w-full"
                onLoadedMetadata={(e) => {
                  const d = e.currentTarget.duration;
                  setRefDuration(Number.isFinite(d) ? d : null);
                }}
              />
            </div>
          )}

          {refDuration !== null && refDuration < REF_MIN_SECONDS && (
            <p className="text-xs text-amber-300">
              This sample is only {refDuration.toFixed(1)}s. Under{" "}
              {REF_MIN_SECONDS}s the clone may sound less like the original.
            </p>
          )}

          {refDuration !== null && refDuration > REF_MAX_SECONDS && (
            <div className="rounded-xl border border-slate-800 bg-slate-950/80 px-3.5 py-2.5 space-y-1.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="ref-start"
                  className="text-xs font-semibold uppercase tracking-wider text-slate-400"
                >
                  Sample Window
                </label>
                <span className="text-xs font-semibold text-sky-400">
                  {refStart.toFixed(1)}s – {(refStart + REF_MAX_SECONDS).toFixed(1)}s
                </span>
              </div>
              <input
                id="ref-start"
                type="range"
                min={0}
                max={Math.max(refDuration - REF_MAX_SECONDS, 0)}
                step={0.5}
                value={refStart}
                onChange={(e) => setRefStart(Number(e.target.value))}
                className="w-full accent-sky-400"
              />
              <p className="text-[11px] text-slate-500">
                Only {REF_MAX_SECONDS}s of the sample is used for cloning. Pick
                the cleanest stretch of speech.
              </p>
            </div>
          )}

          <div className="rounded-xl border border-slate-800 bg-slate-950/80 px-3.5 py-2.5 space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="ref-denoise"
                className="text-xs font-semibold uppercase tracking-wider text-slate-400"
              >
                Sample Noise Filter
              </label>
              <span className="text-xs font-semibold text-sky-400">
                {refDenoise === 0 ? "Off" : `${Math.round(refDenoise * 100)}%`}
              </span>
            </div>
            <input
              id="ref-denoise"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={refDenoise}
              onChange={(e) => setRefDenoise(Number(e.target.value))}
              className="w-full accent-sky-400"
            />
            <p className="text-[11px] text-slate-500">
              Cleans noise from the sample before the voice is extracted. Leave
              off for clean recordings; listen to the preview to check the
              voice is not altered.
            </p>
          </div>

          {referenceFile && (
            <div className="space-y-2">
              <button
                type="button"
                onClick={handlePreview}
                disabled={previewing}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-slate-900 border border-slate-800 text-slate-300 hover:text-white hover:border-slate-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                {previewing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-400" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5 text-sky-400" />
                )}
                Preview processed sample
              </button>
              {processedUrl && (
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-1.5">
                  <p className="text-xs text-slate-400">
                    Processed sample (what the engine will hear)
                  </p>
                  <audio controls src={processedUrl} className="w-full" />
                </div>
              )}
            </div>
          )}
        </div>

        <div>
          <div className="flex items-center justify-between mb-2">
            <label
              htmlFor="clone-text"
              className="text-xs font-semibold uppercase tracking-wider text-slate-400"
            >
              Target Text
            </label>
            <span className="text-xs text-slate-500">{text.length} / 5000</span>
          </div>
          <textarea
            id="clone-text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={5000}
            rows={4}
            placeholder="Nhập văn bản tiếng Việt hoặc song ngữ..."
            className="w-full rounded-xl border border-slate-800 bg-slate-950/80 px-4 py-3 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500 resize-y"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label
              htmlFor="clone-mode"
              className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2"
            >
              Engine Mode
            </label>
            <select
              id="clone-mode"
              value={mode}
              onChange={(e) =>
                setMode(e.target.value as "v3turbo" | "v3nano")
              }
              className="w-full rounded-xl border border-slate-800 bg-slate-950/80 px-3.5 py-2.5 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
            >
              <option value="v3turbo">v3 Turbo (48 kHz, Best Quality)</option>
              <option value="v3nano">v3 Nano (24 kHz, Faster on CPU)</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="save-voice-name"
              className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2"
            >
              Save Voice As (Optional)
            </label>
            <input
              id="save-voice-name"
              type="text"
              value={saveVoiceName}
              onChange={(e) => setSaveVoiceName(e.target.value)}
              placeholder="e.g. My_Voice_VN"
              className="w-full rounded-xl border border-slate-800 bg-slate-950/80 px-3.5 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <div>
            <label
              htmlFor="clone-title"
              className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2"
            >
              Clip Title (Optional)
            </label>
            <input
              id="clone-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Cloned Intro"
              maxLength={120}
              className="w-full rounded-xl border border-slate-800 bg-slate-950/80 px-3.5 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="rounded-xl border border-slate-800 bg-slate-950/80 px-3.5 py-2.5 space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="clone-temp"
                className="text-xs font-semibold uppercase tracking-wider text-slate-400"
              >
                Temperature (Stability)
              </label>
              <span className="text-xs font-semibold text-sky-400">
                {temperature.toFixed(2)}
              </span>
            </div>
            <input
              id="clone-temp"
              type="range"
              min={0.1}
              max={1.1}
              step={0.05}
              value={temperature}
              onChange={(e) => setTemperature(Number(e.target.value))}
              className="w-full accent-sky-400"
            />
            <p className="text-[11px] text-slate-500">
              Lower (0.4–0.6) stays closer to the reference voice; higher adds variation.
            </p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/80 px-3.5 py-2.5 space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="clone-top-p"
                className="text-xs font-semibold uppercase tracking-wider text-slate-400"
              >
                Top-P
              </label>
              <span className="text-xs font-semibold text-sky-400">
                {topP.toFixed(2)}
              </span>
            </div>
            <input
              id="clone-top-p"
              type="range"
              min={0.3}
              max={1.0}
              step={0.05}
              value={topP}
              onChange={(e) => setTopP(Number(e.target.value))}
              className="w-full accent-sky-400"
            />
            <p className="text-[11px] text-slate-500">
              Controls sampling diversity (0.85–0.95 recommended).
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="rounded-xl border border-slate-800 bg-slate-950/80 px-3.5 py-2.5 space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="clone-speed"
                className="text-xs font-semibold uppercase tracking-wider text-slate-400"
              >
                Speed
              </label>
              <span className="text-xs font-semibold text-sky-400">
                {speed.toFixed(2)}x
              </span>
            </div>
            <input
              id="clone-speed"
              type="range"
              min={0.8}
              max={1.25}
              step={0.05}
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
              className="w-full accent-sky-400"
            />
            <p className="text-[11px] text-slate-500">
              1.00x keeps the voice untouched; larger changes may add artifacts.
            </p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/80 px-3.5 py-2.5 space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="clone-output-denoise"
                className="text-xs font-semibold uppercase tracking-wider text-slate-400"
              >
                Output Noise Filter
              </label>
              <span className="text-xs font-semibold text-sky-400">
                {outputDenoise === 0 ? "Off" : `${Math.round(outputDenoise * 100)}%`}
              </span>
            </div>
            <input
              id="clone-output-denoise"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={outputDenoise}
              onChange={(e) => setOutputDenoise(Number(e.target.value))}
              className="w-full accent-sky-400"
            />
            <p className="text-[11px] text-slate-500">
              Filters noise from the generated audio. Higher is cleaner but can
              change the voice; 0 = off.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/80 px-3.5 py-2.5 text-sm text-slate-300 cursor-pointer">
            <div>
              <span className="block">Copy Prosody</span>
              <span className="text-[11px] text-slate-500">
                Use reference pacing
              </span>
            </div>
            <input
              type="checkbox"
              checked={useRefCodes}
              onChange={(e) => setUseRefCodes(e.target.checked)}
              className="h-4 w-4 accent-sky-400"
            />
          </label>

          <label className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/80 px-3.5 py-2.5 text-sm text-slate-300 cursor-pointer">
            <span>Save Clip to Library</span>
            <input
              type="checkbox"
              checked={saveToHistory}
              onChange={(e) => setSaveToHistory(e.target.checked)}
              className="h-4 w-4 accent-sky-400"
            />
          </label>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-400 to-indigo-500 px-5 py-3 text-sm font-semibold text-slate-950 shadow-lg shadow-sky-500/20 hover:opacity-95 disabled:opacity-50 disabled:cursor-not-allowed transition-opacity cursor-pointer"
        >
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Cloning Voice & Synthesizing...
            </>
          ) : (
            <>
              <AudioLines className="h-4 w-4" />
              Clone & Generate Speech
            </>
          )}
        </button>
      </form>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {error}
        </div>
      )}

      {audioUrl && (
        <AudioPlayerCard
          title={title.trim() || "Cloned Speech"}
          subtitle={
            enrolledVoice
              ? `Saved custom voice: ${enrolledVoice} (now available in Studio)`
              : `Engine: VieNeu-TTS (${mode}) • Speed: ${speed.toFixed(2)}x`
          }
          audioUrl={audioUrl}
          durationSeconds={durationSeconds}
          downloadName="cloned_speech.wav"
        />
      )}
    </div>
  );
}