import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App.tsx";
import { ErrorBoundary } from "./components/ErrorBoundary.tsx";
import { APP_NAME } from "./constants/branding.ts";
import { manifoldReady } from "./lib/manifold.ts";
import { integrated, connectWorkshop } from "./desktop";

document.title = APP_NAME;

// Which build is running, and which boolean engine — the two facts that
// settle "is this the new version?" without opening a debugger.
console.info(`${APP_NAME} build ${__BUILD_ID__}`);
void manifoldReady.then((ok) => {
  console.info(ok ? "Boolean engine: Manifold" : "Boolean engine: three-bvh-csg (Manifold unavailable)");
});

if (integrated) void connectWorkshop();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
