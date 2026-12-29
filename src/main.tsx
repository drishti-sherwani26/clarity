import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import "@fontsource-variable/inter/index.css";
import "@fontsource-variable/playfair-display/index.css";
import "./styles/index.css";
import Gate from "./Gate";
createRoot(document.getElementById("root")!).render(
  <BrowserRouter>
    <Gate />
  </BrowserRouter>,
);
if (import.meta.env.PROD && "serviceWorker" in navigator)
  navigator.serviceWorker
    .register("/sw.js")
    .catch(() => console.warn("Offline shell unavailable"));
