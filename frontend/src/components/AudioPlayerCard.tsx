import { Download, Volume2 } from "lucide-react";

interface AudioPlayerCardProps {
  title: string;
  audioUrl: string;
  durationSeconds?: number | null;
  subtitle?: string;
  downloadName?: string;
}

export default function AudioPlayerCard({
  title,
  audioUrl,
  durationSeconds,
  subtitle,
  downloadName = "speech.wav",
}: AudioPlayerCardProps) {
  return (
    <div className="rounded-2xl border border-sky-500/25 bg-slate-900/80 p-5 space-y-4 shadow-lg shadow-black/30">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-lg bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400">
            <Volume2 className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-white">{title}</h3>
            {subtitle && <p className="text-xs text-slate-400">{subtitle}</p>}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {durationSeconds !== null && durationSeconds !== undefined && (
            <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-slate-800 text-slate-300 border border-slate-700">
              {durationSeconds.toFixed(2)}s
            </span>
          )}
          <a
            href={audioUrl}
            download={downloadName}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-sky-500/15 text-sky-300 border border-sky-500/30 hover:bg-sky-500/25 transition-colors"
          >
            <Download className="h-3.5 w-3.5" />
            Download WAV
          </a>
        </div>
      </div>

      <audio controls src={audioUrl} autoPlay className="w-full" />
    </div>
  );
}
