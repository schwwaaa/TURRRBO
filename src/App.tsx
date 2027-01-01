/* src/App.tsx */
import { useEffect, useCallback } from "react";
import { invoke } from "@tauri-apps/api/tauri";
import { Masthead } from "./components/Masthead";
import { ModelCatalog } from "./components/ModelCatalog";
import { ParameterControls } from "./components/ParameterControls";
import { PreviewPanel } from "./components/PreviewPanel";
import { useGeneratorStore } from "./store/generatorStore";
import "./styles/app.css";

/** The key shown for shortcuts. Both always work. */
export const CMD = /Mac/.test(navigator.platform) ? "⌘" : "Ctrl";

export interface BackendStatus {
  healthy: boolean;
  gpu_available: boolean;
  device: string;
  loaded_model: string | null;
  version: string;
}

export default function App() {
  const { setBackendStatus, setBackendError, generate, randomizeSeed, generating } = useGeneratorStore();

  // Poll backend health until ready
  useEffect(() => {
    let stopped = false;
    const check = async () => {
      try {
        const status = await invoke<BackendStatus>("get_backend_status");
        setBackendStatus(status);
        if (status.healthy) return;
      } catch (e) {
        // Still starting, unless the app reports that the backend gave up.
        const msg = String(e);
        if (msg.startsWith("BACKEND_FAILED:")) setBackendError(msg.slice("BACKEND_FAILED:".length));
      }
      if (!stopped) setTimeout(check, 1000);
    };
    check();
    return () => { stopped = true; };
  }, []);

  // Keyboard shortcuts
  const handleKey = useCallback((e: KeyboardEvent) => {
    // Both need Cmd or Ctrl, so they are safe while a slider or the prompt box has focus.
    // Cmd+Enter or Ctrl+Enter to generate
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      if (!generating) generate();
    }
    if (e.key === "r" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      randomizeSeed();
    }
  }, [generate, randomizeSeed, generating]);

  useEffect(() => {
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [handleKey]);

  return (
    <div className="app-shell">
      <Masthead />
      <aside className="meat meat--tiger"><ModelCatalog /></aside>
      <main className="stage"><PreviewPanel /></main>
      <aside className="meat meat--hair"><ParameterControls /></aside>
    </div>
  );
}
