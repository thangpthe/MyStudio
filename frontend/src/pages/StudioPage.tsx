import { FormEvent, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Loader2, Sparkles, Wand2 } from "lucide-react";
import {
  fetchVoices,
  LanguageOption,
  synthesizeSpeech,
  VoiceOption,
} from "../api";
import AudioPlayerCard from "../components/AudioPlayerCard";

const FALLBACK_LANGUAGES: LanguageOption[] = [
  { code: "a", label: "American English" },
  { code: "b", label: "British English" },
  { code: "vi", label: "Vietnamese (VieNeu-TTS)" },
];

const FALLBACK_VOICES: VoiceOption[] = [
  { id: "af_heart", label: "Heart", lang: "a", gender: "Female" },
  { id: "af_bella", label: "Bella", lang: "a", gender: "Female" },
  { id: "am_adam", label: "Adam", lang: "a", gender: "Male" },
  { id: "bf_emma", label: "Emma", lang: "b", gender: "Female" },
  { id: "bm_george", label: "George", lang: "b", gender: "Male" },
  {
    id: "default",
    label: "VieNeu Default (Vietnamese)",
    lang: "vi",
    gender: "Preset",
  },
];

const SAMPLE_PROMPTS = [
  "Welcome to Kokoro Studio! Your text is synthesized locally into crisp 24 kilohertz audio.",
  "Xin chào! Đây là hệ thống tổng hợp giọng nói tiếng Việt chạy trực tiếp trên máy bằng VieNeu-TTS.",
  "In a quiet valley surrounded by pine trees, the morning mist slowly lifted as the sun rose.",
];

export default function StudioPage() {
  const [searchParams] = useSearchParams();
  const initialLang = searchParams.get("lang") || "a";
  const initialVoice = searchParams.get("voice") || "af_heart";

  const [title, setTitle] = useState("");
  const [text, setText] = useState(SAMPLE_PROMPTS[0]);
  const [languages, setLanguages] =
    useState<LanguageOption[]>(FALLBACK_LANGUAGES);
  const [voices, setVoices] = useState<VoiceOption[]>(FALLBACK_VOICES);
  const [langCode, setLangCode] = useState(initialLang);
  const [voice, setVoice] = useState(initialVoice);
  const [speed, setSpeed] = useState(1.0);
  const [saveToHistory, setSaveToHistory] = useState(true);
  const [loading, setLoading] = useState(false);
  const [loadingPresets, setLoadingPresets] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [durationSeconds, setDurationSeconds] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    fetchVoices()
      .then((data) => {
        if (!active) return;
        if (data.languages.length > 0) setLanguages(data.languages);
        if (data.voices.length > 0) setVoices(data.voices);
      })
      .catch(() => {
        // Keep fallback options when backend is offline.
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
  }, [audioUrl]);

  const filteredVoices = useMemo(() => {
    const matching = voices.filter((v) => v.lang === langCode);
    return matching.length > 0 ? matching : voices;
  }, [voices, langCode]);

  const handleLanguageChange = (nextLang: string) => {
    setLangCode(nextLang);
    const firstMatch = voices.find((v) => v.lang === nextLang);
    if (firstMatch) setVoice(firstMatch.id);
  };

  const handleLoadViPresets = async () => {
    setLoadingPresets(true);
    setError(null);
    try {
      const data = await fetchVoices(undefined, true);
      if (data.languages.length > 0) setLanguages(data.languages);
      if (data.voices.length > 0) {
        setVoices(data.voices);
        const firstVi = data.voices.find((v) => v.lang === "vi");
        if (firstVi && langCode === "vi") setVoice(firstVi.id);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to load VieNeu preset voices."
      );
    } finally {
      setLoadingPresets(false);
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!text.trim()) {
      setError("Please enter some text to synthesize.");
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const result = await synthesizeSpeech({
        text,
        lang_code: langCode,
        voice,
        speed,
        save_to_history: saveToHistory,
        title: title.trim() || undefined,
      });

      const nextUrl = URL.createObjectURL(result.blob);
      setAudioUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return nextUrl;
      });
      setDurationSeconds(result.durationSeconds);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to generate audio."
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
            Speech Studio
          </h2>
          <p className="text-sm text-slate-400 mt-1">
            Convert scripts into natural speech using Kokoro TTS and save clips
            to your library.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            const next =
              SAMPLE_PROMPTS[
                Math.floor(Math.random() * SAMPLE_PROMPTS.length)
              ];
            setText(next);
          }}
          className="inline-flex items-center gap-1.5 self-start px-3 py-2 rounded-xl text-xs font-medium bg-slate-900 border border-slate-800 text-slate-300 hover:text-white hover:border-slate-700 transition-colors cursor-pointer"
        >
          <Wand2 className="h-3.5 w-3.5 text-sky-400" />
          Sample Prompt
        </button>
      </header>

      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-slate-800/90 bg-slate-900/60 p-6 space-y-5 shadow-xl shadow-black/20"
      >
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="md:col-span-2">
            <label
              htmlFor="clip-title"
              className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2"
            >
              Clip Title (Optional)
            </label>
            <input
              id="clip-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Intro Narration"
              maxLength={120}
              className="w-full rounded-xl border border-slate-800 bg-slate-950/80 px-3.5 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <div className="flex items-end">
            <label className="w-full flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/80 px-3.5 py-2.5 text-sm text-slate-300 cursor-pointer">
              <span>Save to Library</span>
              <input
                type="checkbox"
                checked={saveToHistory}
                onChange={(e) => setSaveToHistory(e.target.checked)}
                className="h-4 w-4 accent-sky-400"
              />
            </label>
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-2">
            <label
              htmlFor="tts-text"
              className="text-xs font-semibold uppercase tracking-wider text-slate-400"
            >
              Script Text
            </label>
            <span className="text-xs text-slate-500">
              {text.length} / 5000
            </span>
          </div>
          <textarea
            id="tts-text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={5000}
            rows={5}
            placeholder="Type or paste text to convert to audio..."
            className="w-full rounded-xl border border-slate-800 bg-slate-950/80 px-4 py-3 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500 resize-y"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label
              htmlFor="tts-lang"
              className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2"
            >
              Language
            </label>
            <select
              id="tts-lang"
              value={langCode}
              onChange={(e) => handleLanguageChange(e.target.value)}
              className="w-full rounded-xl border border-slate-800 bg-slate-950/80 px-3.5 py-2.5 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
            >
              {languages.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label
                htmlFor="tts-voice"
                className="text-xs font-semibold uppercase tracking-wider text-slate-400"
              >
                Voice
              </label>
              {langCode === "vi" && (
                <button
                  type="button"
                  disabled={loadingPresets}
                  onClick={() => void handleLoadViPresets()}
                  className="text-[11px] font-medium text-sky-400 hover:text-sky-300 disabled:opacity-50 cursor-pointer"
                >
                  {loadingPresets ? "Loading..." : "Load VieNeu Presets"}
                </button>
              )}
            </div>
            <select
              id="tts-voice"
              value={voice}
              onChange={(e) => setVoice(e.target.value)}
              className="w-full rounded-xl border border-slate-800 bg-slate-950/80 px-3.5 py-2.5 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
            >
              {filteredVoices.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label} ({v.gender})
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label
                htmlFor="tts-speed"
                className="text-xs font-semibold uppercase tracking-wider text-slate-400"
              >
                Speed
              </label>
              <span className="text-xs font-semibold text-sky-400">
                {speed.toFixed(2)}x
              </span>
            </div>
            <input
              id="tts-speed"
              type="range"
              min={0.5}
              max={2.0}
              step={0.05}
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
              className="w-full accent-sky-400 mt-2"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-400 to-indigo-500 px-5 py-3 text-sm font-semibold text-slate-950 shadow-lg shadow-sky-500/20 hover:opacity-95 disabled:opacity-50 disabled:cursor-not-allowed transition-opacity cursor-pointer"
        >
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Synthesizing Audio...
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4" />
              Generate Audio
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
          title={title.trim() || "Generated Speech"}
          subtitle={`Voice: ${voice} • Speed: ${speed.toFixed(2)}x`}
          audioUrl={audioUrl}
          durationSeconds={durationSeconds}
        />
      )}
    </div>
  );
}
