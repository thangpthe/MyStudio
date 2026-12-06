import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import Layout from "./components/Layout";
import ClonePage from "./pages/ClonePage";
import LibraryPage from "./pages/LibraryPage";
import StudioPage from "./pages/StudioPage";
import VoicesPage from "./pages/VoicesPage";
import SubtitlesPage from "./pages/SubtitlesPage";
import ImageGenPage from "./pages/ImageGenPage";
import VideoPage from "./pages/VideoPage";
import ProjectsPage from "./pages/ProjectsPage";
import SceneEditorPage from "./pages/SceneEditorPage";
import AssetsPage from "./pages/AssetsPage";
import WorkflowPage from "./pages/WorkflowPage";

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Layout />}>
          <Route index element={<StudioPage />} />
          <Route path="projects" element={<ProjectsPage />} />
          <Route path="projects/:projectId" element={<SceneEditorPage />} />
          <Route path="workflow" element={<WorkflowPage />} />
          <Route path="assets" element={<AssetsPage />} />
          <Route path="clone" element={<ClonePage />} />
          <Route path="images" element={<ImageGenPage />} />
          <Route path="video" element={<VideoPage />} />
          <Route path="library" element={<LibraryPage />} />
          <Route path="voices" element={<VoicesPage />} />
          <Route path="/subtitles" element={<SubtitlesPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
