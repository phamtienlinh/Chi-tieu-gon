import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { MotionConfig } from "motion/react";
import { ConfirmDialogProvider } from "@/components/confirm-dialog";
import { Toaster } from "@/components/ui/sonner";
import { HomePage } from "@/pages/home";
import "./index.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <ConfirmDialogProvider>
        <div className="min-h-screen bg-background text-foreground">
          <HomePage />
        </div>
        <Toaster />
      </ConfirmDialogProvider>
    </MotionConfig>
  </StrictMode>,
);

if ("serviceWorker" in navigator && import.meta.env.PROD && /^https?:$/.test(location.protocol)) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("./sw.js").catch(() => undefined);
  });
}
