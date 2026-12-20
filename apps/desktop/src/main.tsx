import { StartupCheck } from "./components/Diagnostic";
import { report } from "./lib/diagnostic";
import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";

window.addEventListener("error", () => report("Script"));
window.addEventListener("unhandledrejection", () => report("Promesse"));

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <StartupCheck>
      <App />
    </StartupCheck>
  </React.StrictMode>,
);
