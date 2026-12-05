import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, Mic2, RefreshCw } from "lucide-react";
import { fetchVoices, LanguageOption, VoiceOption } from "../api";

export default function VoicesPage() {
  const navigate = useNavigate();
  const [languages, setLanguages] = useState<LanguageOption[]>([]);
  const [voices, setVoices] = useState<VoiceOption[]>([]);
  const [selectedLang, setSelectedLang] = useState<string>("all");
  const [loadingPresets, setLoadingPresets] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadCatalog = async (loadViPresets = false) => {
    if (loadViPresets) setLoadingPresets(true);
    setError(null);
    try {
      const data = await fetchVoices(undefined, loadViPresets);
      setLanguages(data.languages);
      setVoices(data.voices);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load voice catalog."
      );
    } finally {
      setLoadingPresets(false);
    }
  };

  useEffect(() => {
    void loadCatalog(false);
  }, []);

  const visibleVoices = useMemo(() => {
    if (selectedLang === "all") return voices;
    return voices.filter((v) => v.lang === selectedLang);
  }, [voices, selectedLang]);

  const langLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    languages.forEach((l) => map.set(l.code, l.label));
    return map;
  }, [languages]);

  return (
    <div className="space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-white">
            Voice Catalog
          </h2>
          <p className="text-sm text-slate-400 mt-1">
            Explore available Kokoro & VieNeu voices and launch one directly in
            the Studio.
          </p>
        </div>

        <button
          type="button"
          disabled={loadingPresets}
          onClick={() => void loadCatalog(true)}
          className="inline-flex items-center gap-1.5 self-start px-3.5 py-2 rounded-xl text-xs font-medium bg-slate-900 border border-slate-800 text-slate-300 hover:text-white hover:border-slate-700 disabled:opacity-50 transition-colors cursor-pointer"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${loadingPresets ? "animate-spin" : ""}`}
          />
          {loadingPresets ? "Loading VieNeu Presets..." : "Load VieNeu Presets"}
        </button>
      </header>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSelectedLang("all")}
          className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
            selectedLang === "all"
              ? "bg-sky-500/20 text-sky-300 border-sky-500/40"
              : "bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200"
          }`}
        >
          All Languages
        </button>
        {languages.map((lang) => (
          <button
            key={lang.code}
            type="button"
            onClick={() => setSelectedLang(lang.code)}
            className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
              selectedLang === lang.code
                ? "bg-sky-500/20 text-sky-300 border-sky-500/40"
                : "bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200"
            }`}
          >
            {lang.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {error}
        </div>
      )}

      {visibleVoices.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/30 p-10 text-center text-sm text-slate-400">
          No preset voices listed for this language filter yet. You can still
          select the language in Studio.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleVoices.map((voice) => (
            <div
              key={voice.id}
              className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 flex flex-col justify-between gap-4 hover:border-slate-700 transition-colors"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <div className="h-9 w-9 rounded-lg bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-300">
                    <Mic2 className="h-4 w-4" />
                  </div>
                  <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-950 border border-slate-800 text-slate-300">
                    {voice.gender}
                  </span>
                </div>

                <div>
                  <h3 className="text-base font-semibold text-white">
                    {voice.label}
                  </h3>
                  <p className="text-xs text-slate-400">
                    {langLabelMap.get(voice.lang) || voice.lang} •{" "}
                    <code className="text-slate-300">{voice.id}</code>
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() =>
                  navigate(
                    `/?lang=${encodeURIComponent(voice.lang)}&voice=${encodeURIComponent(voice.id)}`
                  )
                }
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors cursor-pointer"
              >
                Use in Studio
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
