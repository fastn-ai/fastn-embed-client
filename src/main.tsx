import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";

// StrictMode on purpose. It double-invokes effects in development, which is how
// you catch a provider that leaks a client or a hook that resubscribes on every
// render — both of which the SDK has been fixed for and should stay fixed.
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
