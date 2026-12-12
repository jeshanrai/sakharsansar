import "@fontsource-variable/inter";
import "@fontsource-variable/fraunces/full.css";
import "@fontsource-variable/fraunces/full-italic.css";
import "@fontsource-variable/fredoka";
import "@fontsource/gochi-hand";
import "@fontsource/tiro-devanagari-hindi";
import "./app.css";

import { StrictMode, useEffect, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import Login from "@/app/portfolio/page";
import Dashboard from "@/app/portfolio/dashboard/page";
import Setup from "./Setup";
import { getPath, navigate, subscribe } from "./shims/next-navigation";

/** The website's two dashboard pages, plus the app's own setup screen. */
function App() {
  const path = useSyncExternalStore(subscribe, getPath);
  const known = path === "/portfolio" || path.startsWith("/portfolio/dashboard") || path === "/setup";

  useEffect(() => {
    if (!known) navigate("/portfolio/dashboard", true);
  }, [known]);

  if (path === "/setup") return <Setup />;
  if (path.startsWith("/portfolio/dashboard")) return <Dashboard />;
  if (path === "/portfolio") return <Login />;
  return null;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
