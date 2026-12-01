import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { isNotFound } from "./lib/api";
import { BrowserRouter } from "react-router";
import "@lhzn-io/timecharts/tokens.css";
import App from "./App";
import "./index.css";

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
