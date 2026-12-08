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


      </aside>

      <main className={`flex-1 overflow-y-auto ${isEditorRoute ? "min-h-0" : ""}`}>
        <div className={isEditorRoute ? "h-full w-full p-3 md:p-4" : "max-w-5xl mx-auto p-5 md:p-8"}>
          <Outlet />
        </div>
      </main>
    </div>
  );
}
