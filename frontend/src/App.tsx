import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import Layout from "./components/Layout";
import ClonePage from "./pages/ClonePage";
import LibraryPage from "./pages/LibraryPage";
import StudioPage from "./pages/StudioPage";
import VoicesPage from "./pages/VoicesPage";

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Layout />}>
          <Route index element={<StudioPage />} />
          <Route path="clone" element={<ClonePage />} />
          <Route path="library" element={<LibraryPage />} />
          <Route path="voices" element={<VoicesPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
