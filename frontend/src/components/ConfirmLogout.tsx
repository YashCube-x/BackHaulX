"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { LogOut, TriangleAlert } from "lucide-react";

/** Warning dialog shown before signing out. Esc / backdrop / Cancel keep the session. */
export function ConfirmLogout({
  open, onCancel, onConfirm,
}: { open: boolean; onCancel: () => void; onConfirm: () => void }) {
  const reduce = useReducedMotion();
  const cancelRef = useRef<HTMLButtonElement>(null);
  // Portal to <body>: inside a sidebar/header stacking context the dialog would sit under map panes.
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- client-only mount gate for the portal
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onCancel]);

  if (!mounted) return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/50 p-4"
          initial={reduce ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={reduce ? undefined : { opacity: 0 }}
          transition={{ duration: 0.15 }}
          onClick={onCancel}
        >
          <motion.div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="logout-title"
            aria-describedby="logout-desc"
            onClick={(e) => e.stopPropagation()}
            initial={reduce ? false : { opacity: 0, y: 12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduce ? undefined : { opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="w-full max-w-sm rounded-[8px] border border-[#111111]/10 bg-white p-5 text-[#111111] shadow-2xl"
          >
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#FFF6CC] text-[#B38F00]">
                <TriangleAlert className="h-5 w-5" />
              </span>
              <div>
                <h2 id="logout-title" className="text-base font-extrabold">Log out of BackHaulX?</h2>
                <p id="logout-desc" className="mt-1 text-sm text-neutral-600">
                  You will be signed out on this device and will need to sign in again to continue.
                </p>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                ref={cancelRef}
                type="button"
                onClick={onCancel}
                className="min-h-11 rounded-[5px] border border-[#111111]/20 px-4 text-sm font-bold hover:bg-slate-50"
              >
                Stay signed in
              </button>
              <button
                type="button"
                onClick={onConfirm}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-[5px] bg-[#DC2626] px-4 text-sm font-bold text-white hover:bg-[#B91C1C]"
              >
                <LogOut className="h-4 w-4" /> Log out
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
