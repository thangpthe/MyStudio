import { Component, lazy, Suspense, type ErrorInfo, type ReactNode } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import Layout from "./components/Layout";
import ProjectsPage from "./pages/ProjectsPage";

const AssetsPage = lazy(() => import("./pages/AssetsPage"));
const ClonePage = lazy(() => import("./pages/ClonePage"));
const ImageGenPage = lazy(() => import("./pages/ImageGenPage"));
const LibraryPage = lazy(() => import("./pages/LibraryPage"));
const SceneEditorPage = lazy(() => import("./pages/SceneEditorPage"));
const TimelineEditorPage = lazy(() => import("./pages/TimelineEditorPage"));
const StudioPage = lazy(() => import("./pages/StudioPage"));
const SubtitlesPage = lazy(() => import("./pages/SubtitlesPage"));
const VoicesPage = lazy(() => import("./pages/VoicesPage"));
const WorkflowPage = lazy(() => import("./pages/WorkflowPage"));

function RouteLoading() {
  return (
    <div className="flex min-h-72 items-center justify-center text-sm text-slate-400">
      Loading workspace…
    </div>
  );
}

class RouteErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Failed to load route", error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-5 text-sm text-rose-200">
          <p className="font-semibold">This workspace could not be loaded.</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-3 rounded-lg bg-rose-500/20 px-3 py-2 text-xs font-semibold hover:bg-rose-500/30"
          >
            Retry
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <BrowserRouter>
      <RouteErrorBoundary>
        <Suspense fallback={<RouteLoading />}>
          <Routes>
            <Route path="/" element={<Layout />}>
              <Route index element={<ProjectsPage />} />
              <Route path="projects" element={<ProjectsPage />} />
              <Route path="projects/:projectId" element={<TimelineEditorPage />} />
              <Route path="projects/:projectId/legacy" element={<SceneEditorPage />} />
              <Route path="studio" element={<StudioPage />} />
              <Route path="workflow" element={<WorkflowPage />} />
              <Route path="assets" element={<AssetsPage />} />
              <Route path="clone" element={<ClonePage />} />
              <Route path="images" element={<ImageGenPage />} />
              <Route path="video" element={<Navigate to="/projects" replace />} />
              <Route path="library" element={<LibraryPage />} />
              <Route path="voices" element={<VoicesPage />} />
              <Route path="/subtitles" element={<SubtitlesPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </Suspense>
      </RouteErrorBoundary>
    </BrowserRouter>
  );
}
