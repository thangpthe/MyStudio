import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import {
  AudioLines,
  AudioWaveform,
  Captions,
  FolderKanban,
  FolderOpen,
  Image as ImageIcon,
  Library,
  Mic2,
  Sparkles,
} from "lucide-react";
import { fetchHealth, HealthResponse } from "../api";
const NAV_ITEMS = [
  { to: "/projects", label: "Dự án", icon: FolderKanban, end: false },
  { to: "/studio", label: "Studio", icon: Sparkles, end: true },
  { to: "/clone", label: "Voice Clone", icon: AudioLines, end: false },
  { to: "/images", label: "Image Gen", icon: ImageIcon, end: false },
  { to: "/assets", label: "Tài nguyên", icon: FolderOpen, end: false },
  { to: "/library", label: "Audio Library", icon: Library, end: false },
  { to: "/voices", label: "Voices", icon: Mic2, end: false },
  { to: "/subtitles", label: "Subtitles", icon: Captions, end: false },
];

export default function Layout() {
  const location = useLocation();
  const isEditorRoute = location.pathname.startsWith("/projects/");
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [online, setOnline] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    const check = () => {
      fetchHealth()
        .then((res) => {
          if (!active) return;
          setHealth(res);
          setOnline(true);
        })
        .catch(() => {
          if (!active) return;
          setOnline(false);
        });
    };
    check();
    const timer = window.setInterval(check, 15000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col md:flex-row">
      <aside className="w-full md:w-64 border-b md:border-b-0 md:border-r border-slate-800/80 bg-slate-900/60 backdrop-blur-xl flex flex-col justify-between p-4 md:p-6">
        <div className="space-y-6">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-sky-400 to-indigo-500 flex items-center justify-center shadow-lg shadow-sky-500/20">
              <AudioWaveform className="h-5 w-5 text-slate-950" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight text-white">
                MyStudio
              </h1>
              <p className="text-xs text-slate-400">Local Neural TTS</p>
            </div>
          </div>
          <nav className="flex md:flex-col gap-1.5 overflow-x-auto">
            {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? "bg-sky-500/15 text-sky-300 border border-sky-500/30"
                      : "text-slate-400 hover:text-slate-100 hover:bg-slate-800/60 border border-transparent"
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{label}</span>
              </NavLink>
            ))}
          </nav>
        </div>

        <div className="hidden md:block pt-6 border-t border-slate-800/80">
          <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3.5 space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400">FastAPI Backend</span>
              <span
                className={`inline-flex items-center gap-1.5 font-medium ${
                  online ? "text-emerald-400" : "text-rose-400"
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    online ? "bg-emerald-400 animate-pulse" : "bg-rose-400"
                  }`}
                />
                {online ? "Online" : "Offline"}
              </span>
            </div>
            {health && (
              <p className="text-[11px] text-slate-500">
                {health.sample_rate / 1000} kHz WAV • {health.cached_pipelines}{" "}
                cached pipeline{health.cached_pipelines === 1 ? "" : "s"}
              </p>
            )}
          </div>
        </div>
      </aside>

      <main className={`flex-1 overflow-y-auto ${isEditorRoute ? "min-h-0" : ""}`}>
        <div className={isEditorRoute ? "h-full w-full p-3 md:p-4" : "max-w-5xl mx-auto p-5 md:p-8"}>
          <Outlet />
        </div>
      </main>
    </div>
  );
}
