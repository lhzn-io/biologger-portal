import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { isNotFound } from "./lib/api";
import { BrowserRouter } from "react-router";
import "@lhzn-io/timecharts/tokens.css";
import App from "./App";
import "./index.css";

// A page loaded from the previous build asks for script files the new one no longer has, and while a new build
// spreads, the start page can arrive before its files. Either way a lazy import fails (Vite's preloadError): load
// the page again, at most once a minute, so it fetches the current start page and its files.
const RELOADED_KEY = "portal:reloaded-for-chunk";
window.addEventListener("vite:preloadError", (event) => {
  try {
    const last = Number(sessionStorage.getItem(RELOADED_KEY) ?? 0);
    if (Date.now() - last < 60_000) return;
    sessionStorage.setItem(RELOADED_KEY, String(Date.now()));
  } catch {
    return;
  }
  event.preventDefault();
  window.location.reload();
});

// A not-found is final; anything else is tried once more.
const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: (count, error) => !isNotFound(error) && count < 1 } },
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
