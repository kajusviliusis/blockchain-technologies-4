import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";

const rootElement = document.getElementById("root");

if (!rootElement) {
  throw new Error("Nerastas pagrindinis puslapio elementas");
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
