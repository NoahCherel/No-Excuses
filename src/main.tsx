import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@/styles/index.css";
import { App } from "@/app/App";
import { registerServiceWorker } from "@/app/swUpdate";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Service worker (production) : coquille hors ligne, relances push et mises à jour.
if (import.meta.env.PROD) registerServiceWorker();
