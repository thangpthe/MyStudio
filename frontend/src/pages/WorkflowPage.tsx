import { useEffect, useState } from "react";
import {
  CheckCircle2,
  GitBranch,
  Loader2,
  Lock,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import {
  advanceWorkflowStage,
  approveWorkflowPlan,
  fetchProjectWorkflow,
  fetchWorkflowStages,
  invalidateWorkflowFromStage,
  listProjects,
  ProjectSummary,
  WorkflowStage,
  WorkflowStageMeta,
  WorkflowState,
  WorkflowTaskStatus,
} from "../api";

const STATUS_STYLE: Record<WorkflowTaskStatus, string> = {
  pending: "bg-slate-800 text-slate-300 border-slate-700",
  queued: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30",
  running: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  completed: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  blocked: "bg-amber-500/10 text-amber-300 border-amber-500/25",
  failed: "bg-rose-500/15 text-rose-300 border-rose-500/30",
  cancelled: "bg-slate-800 text-slate-400 border-slate-700",
};

export default function WorkflowPage() {
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState("");
  const [stagesMeta, setStagesMeta] = useState<WorkflowStageMeta[]>([]);
  const [workflow, setWorkflow] = useState<WorkflowState | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyStage, setBusyStage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void Promise.all([listProjects(), fetchWorkflowStages()])
      .then(([projList, meta]) => {
        setProjects(projList);
        setStagesMeta(meta);
        if (projList.length > 0) {
          setSelectedProjectId(projList[0].id);
        } else {
          setLoading(false);
        }
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : "Không thể tải workflow.");
        setLoading(false);
      });
  }, []);

  useEffect(() => {
    if (!selectedProjectId) return;
    setLoading(true);
    setError(null);
    void fetchProjectWorkflow(selectedProjectId)
      .then(setWorkflow)
      .catch((err) =>
        setError(err instanceof Error ? err.message : "Không thể tải trạng thái.")
      )
      .finally(() => setLoading(false));
  }, [selectedProjectId]);

  const handleAdvance = async (
    stage: WorkflowStage,
    status: WorkflowTaskStatus
  ) => {
    if (!selectedProjectId) return;
    setBusyStage(stage);
    setError(null);
    try {
      const updated = await advanceWorkflowStage(selectedProjectId, {
        stage,
        status,
        note: `Updated to ${status}`,
      });
      setWorkflow(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Chuyển bước thất bại.");
    } finally {
      setBusyStage(null);
    }
  };

  const handleApprovePlan = async () => {
    if (!selectedProjectId) return;
    setBusyStage("approval");
    setError(null);
    try {
      const updated = await approveWorkflowPlan(selectedProjectId, {
        planVersion: (workflow?.approvedPlanVersion ?? 0) + 1,
        note: "Người dùng đã phê duyệt Production Plan",
      });
      setWorkflow(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể duyệt kế hoạch.");
    } finally {
      setBusyStage(null);
    }
  };

  const handleInvalidate = async (stage: WorkflowStage) => {
    if (!selectedProjectId) return;
    setBusyStage(stage);
    setError(null);
    try {
      const updated = await invalidateWorkflowFromStage(selectedProjectId, {
        fromStage: stage,
        note: `Thay đổi từ bước ${stage}`,
      });
      setWorkflow(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể invalidate.");
    } finally {
      setBusyStage(null);
    }
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2">
            <GitBranch className="h-6 w-6 text-sky-400" />
            Workflow Orchestrator
          </h2>
          <p className="text-sm text-slate-400 mt-1">
            Quản lý quy trình 12 bước, Approval Gate và kiểm soát dependency
            từng dự án.
          </p>
        </div>

        <select
          value={selectedProjectId}
          onChange={(e) => setSelectedProjectId(e.target.value)}
          className="rounded-xl border border-slate-800 bg-slate-900 px-3.5 py-2 text-sm text-slate-100"
        >
          {projects.length === 0 ? (
            <option value="">Chưa có dự án</option>
          ) : (
            projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} (v{p.currentVersion})
              </option>
            ))
          )}
        </select>
      </header>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-14 text-slate-400 gap-2 text-sm">
          <Loader2 className="h-4 w-4 animate-spin" />
          Đang tải workflow...
        </div>
      ) : !workflow ? (
        <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/30 p-10 text-center text-sm text-slate-400">
          Hãy tạo một dự án ở tab Dự án để theo dõi workflow.
        </div>
      ) : (
        <>
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              {workflow.planApproved ? (
                <ShieldCheck className="h-5 w-5 text-emerald-400" />
              ) : (
                <Lock className="h-5 w-5 text-amber-400" />
              )}
              <div>
                <p className="text-sm font-semibold text-white">
                  {workflow.planApproved
                    ? `Production Plan đã được duyệt (v${workflow.approvedPlanVersion})`
                    : "Approval Gate: Chưa duyệt Production Plan"}
                </p>
                <p className="text-xs text-slate-400">
                  Bước hiện tại: <strong className="text-sky-300">{workflow.currentStage}</strong>
                </p>
              </div>
            </div>

            {!workflow.planApproved && (
              <button
                type="button"
                disabled={busyStage === "approval"}
                onClick={() => void handleApprovePlan()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/20 text-emerald-300 border border-emerald-500/35 hover:bg-emerald-500/30 px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                <CheckCircle2 className="h-4 w-4" />
                Phê duyệt Production Plan
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {stagesMeta.map((meta, idx) => {
              const st = workflow.stages[meta.stage];
              if (!st) return null;
              return (
                <article
                  key={meta.stage}
                  className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white">
                        {idx + 1}. {meta.label}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase border ${STATUS_STYLE[st.status]}`}
                      >
                        {st.status}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400">{meta.purpose}</p>
                    <p className="text-[11px] text-slate-500">
                      Đầu ra: {meta.output} • v{st.version}
                      {st.invalidated ? " • Cần tạo lại" : ""}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 pt-2 border-t border-slate-800/70">
                    {meta.stage === "approval" ? (
                      <button
                        type="button"
                        disabled={busyStage === meta.stage}
                        onClick={() => void handleApprovePlan()}
                        className="flex-1 rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 px-2.5 py-1.5 text-[11px] font-semibold cursor-pointer"
                      >
                        Approve Plan
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busyStage === meta.stage}
                        onClick={() => void handleAdvance(meta.stage, "completed")}
                        className="flex-1 rounded-lg bg-sky-500/15 text-sky-300 border border-sky-500/30 px-2.5 py-1.5 text-[11px] font-semibold cursor-pointer"
                      >
                        Đánh dấu Hoàn thành
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={busyStage === meta.stage}
                      onClick={() => void handleInvalidate(meta.stage)}
                      className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
                      title="Đánh dấu các bước sau cần chạy lại"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>

          {workflow.history.length > 0 && (
            <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Lịch sử chuyển trạng thái ({workflow.history.length})
              </h3>
              <div className="space-y-1 max-h-48 overflow-y-auto text-xs text-slate-300">
                {[...workflow.history].reverse().map((log, i) => (
                  <div
                    key={i}
                    className="flex flex-wrap items-center justify-between gap-2 py-1 border-b border-slate-800/50 last:border-0"
                  >
                    <span>
                      <strong className="text-sky-300">{log.stage}</strong>:{" "}
                      {log.fromStatus} → {log.toStatus}
                      {log.note ? ` (${log.note})` : ""}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      {new Date(log.timestamp).toLocaleTimeString("vi-VN")}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
