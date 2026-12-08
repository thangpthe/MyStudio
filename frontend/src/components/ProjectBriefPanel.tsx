import { ChangeEvent, useEffect, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  FileText,
  Loader2,
  Trash2,
  Upload,
} from "lucide-react";
import {
  deleteProjectSource,
  getProjectBrief,
  listProjectSources,
  ProjectBrief,
  SourceDocument,
  submitProjectBrief,
  uploadProjectSource,
} from "../api";

const MAX_SOURCE_SIZE = 20 * 1024 * 1024;

function formatBytes(bytes: number): string {
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export default function ProjectBriefPanel({ projectId }: { projectId: string }) {
  const [sources, setSources] = useState<SourceDocument[]>([]);
  const [brief, setBrief] = useState<ProjectBrief | null>(null);
  const [ideaText, setIdeaText] = useState("");
  const [targetAudience, setTargetAudience] = useState("");
  const [duration, setDuration] = useState(120);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [loadedSources, loadedBrief] = await Promise.all([
        listProjectSources(projectId),
        getProjectBrief(projectId),
      ]);
      setSources(loadedSources);
      setBrief(loadedBrief);
      if (loadedBrief) {
        setIdeaText(loadedBrief.ideaText);
        setTargetAudience(loadedBrief.targetAudience);
        setDuration(loadedBrief.durationConstraintSeconds);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load project input.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [projectId]);

  const handleUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const extension = file.name.toLowerCase().slice(file.name.lastIndexOf("."));
    if (!new Set([".txt", ".docx"]).has(extension)) {
      setError("Only .txt and .docx source documents are supported.");
      return;
    }
    if (file.size === 0) {
      setError("Source documents must not be empty.");
      return;
    }
    if (file.size > MAX_SOURCE_SIZE) {
      setError("Source documents must be 20 MB or smaller.");
      return;
    }

    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const uploaded = await uploadProjectSource(projectId, file);
      setSources((current) => [uploaded, ...current]);
      setNotice(`${uploaded.filename} uploaded and extracted.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload source.");
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (source: SourceDocument) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await deleteProjectSource(projectId, source.id);
      setSources((current) => current.filter((item) => item.id !== source.id));
      setNotice(`${source.filename} deleted.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete source.");
    } finally {
      setBusy(false);
    }
  };

  const handleGenerate = async () => {
    if (!ideaText.trim()) {
      setError("Enter a project idea before generating the brief.");
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const generated = await submitProjectBrief(projectId, {
        ideaText: ideaText.trim(),
        targetAudience: targetAudience.trim(),
        durationConstraintSeconds: duration,
      });
      setBrief(generated);
      setSources(generated.sourceDocuments);
      setNotice(
        `Brief v${generated.version} generated from ${generated.sourceDocuments.length} source document${generated.sourceDocuments.length === 1 ? "" : "s"}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate brief.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
            <FileText className="h-4 w-4 text-sky-400" />
            Unified Project Brief
          </h3>
          <p className="mt-1 text-xs text-slate-400">
            Add source documents, then generate a brief grounded in their extracted text.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-slate-500">{sources.length} source{sources.length === 1 ? "" : "s"}</span>
          <button type="button" onClick={() => setExpanded((value) => !value)} className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-2 text-xs text-slate-300 hover:text-white">
            {expanded ? "Collapse" : "Open brief"}<ChevronDown className={`h-3.5 w-3.5 transition-transform ${expanded ? "rotate-180" : ""}`} />
          </button>
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-sky-500/30 bg-sky-500/15 px-3 py-2 text-xs font-semibold text-sky-300">
            <Upload className="h-3.5 w-3.5" />Upload TXT/DOCX
            <input type="file" accept=".txt,.docx,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={(event) => void handleUpload(event)} disabled={busy} className="hidden" />
          </label>
        </div>
      </div>

      {expanded && error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
          {error}
        </div>
      )}
      {expanded && notice && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
          <CheckCircle2 className="h-3.5 w-3.5" />
          {notice}
        </div>
      )}

      {expanded && (loading ? (
        <div className="flex items-center gap-2 py-4 text-xs text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading project input…
        </div>
      ) : (
        <>
          <div className="grid gap-3 md:grid-cols-[1.3fr_1fr_140px]">
            <textarea
              rows={3}
              value={ideaText}
              onChange={(event) => setIdeaText(event.target.value)}
              placeholder="What should this video explain?"
              className="rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-slate-100"
            />
            <input
              value={targetAudience}
              onChange={(event) => setTargetAudience(event.target.value)}
              placeholder="Target audience (optional)"
              className="h-10 rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-slate-100"
            />
            <label className="text-[11px] text-slate-400">
              Duration (seconds)
              <input
                type="number"
                min={15}
                max={3600}
                value={duration}
                onChange={(event) => setDuration(Number(event.target.value))}
                className="mt-1 h-10 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-slate-100"
              />
            </label>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-200">
                Source documents ({sources.length})
              </span>
              <span className="text-[11px] text-slate-500">TXT/DOCX · max 20 MB</span>
            </div>
            {sources.length === 0 ? (
              <p className="text-xs text-slate-500">No source documents uploaded yet.</p>
            ) : (
              <div className="space-y-2">
                {sources.map((source) => (
                  <div key={source.id} className="flex items-start justify-between gap-3 rounded-lg border border-slate-800 px-3 py-2">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-slate-200">{source.filename}</p>
                      <p className="text-[11px] text-slate-500">
                        {source.fileType.toUpperCase()} · extracted {formatBytes(new Blob([source.extractedText]).size)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDelete(source)}
                      disabled={busy}
                      aria-label={`Delete ${source.filename}`}
                      className="rounded-lg p-1.5 text-rose-300 hover:bg-rose-500/10 disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            {brief ? (
              <p className="text-xs text-slate-400">
                Latest brief: <span className="text-slate-200">{brief.topic}</span> · v{brief.version}
              </p>
            ) : (
              <p className="text-xs text-slate-500">No brief generated for this project yet.</p>
            )}
            <button
              type="button"
              onClick={() => void handleGenerate()}
              disabled={busy || !ideaText.trim()}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-sky-400 to-indigo-500 px-4 py-2 text-xs font-semibold text-slate-950 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />}
              Generate brief
            </button>
          </div>
        </>
      ))}
    </section>
  );
}
