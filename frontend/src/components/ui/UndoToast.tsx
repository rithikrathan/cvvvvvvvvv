import { X } from 'lucide-react';
import { type FocusEvent, useCallback, useEffect, useRef } from 'react';
import { useCvStore } from '../../store/useCvStore';

const AUTO_DISMISS_MS = 5000;

export function UndoToast() {
  const toast = useCvStore((s) => s.toast);
  const dismissToast = useCvStore((s) => s.dismissToast);
  const runToastUndo = useCvStore((s) => s.runToastUndo);

  const timerRef = useRef<number | null>(null);
  const startedAtRef = useRef<number>(0);
  const remainingRef = useRef<number>(AUTO_DISMISS_MS);
  const pausedRef = useRef<boolean>(false);
  const hoveredRef = useRef<boolean>(false);
  const focusedRef = useRef<boolean>(false);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const startTimer = useCallback(() => {
    clearTimer();
    if (remainingRef.current <= 0) {
      dismissToast();
      return;
    }
    startedAtRef.current = Date.now();
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      dismissToast();
    }, remainingRef.current);
  }, [clearTimer, dismissToast]);

  const pauseTimer = useCallback(() => {
    if (pausedRef.current) return;
    pausedRef.current = true;
    clearTimer();
    const elapsed = Date.now() - startedAtRef.current;
    remainingRef.current = Math.max(0, remainingRef.current - elapsed);
  }, [clearTimer]);

  const resumeTimer = useCallback(() => {
    if (!pausedRef.current) return;
    pausedRef.current = false;
    startTimer();
  }, [startTimer]);

  const toastId = toast?.id ?? null;

  useEffect(() => {
    clearTimer();
    if (!toastId) return;
    remainingRef.current = AUTO_DISMISS_MS;
    pausedRef.current = false;
    hoveredRef.current = false;
    focusedRef.current = false;
    startTimer();
    return clearTimer;
  }, [toastId, clearTimer, startTimer]);

  if (!toast) return null;

  const handleMouseEnter = () => {
    hoveredRef.current = true;
    pauseTimer();
  };

  const handleMouseLeave = () => {
    hoveredRef.current = false;
    if (!focusedRef.current) resumeTimer();
  };

  const handleFocus = () => {
    focusedRef.current = true;
    pauseTimer();
  };

  const handleBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    focusedRef.current = false;
    if (!hoveredRef.current) resumeTimer();
  };

  return (
    <div
      className="toast-bar"
      role="status"
      aria-live="polite"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onFocus={handleFocus}
      onBlur={handleBlur}
    >
      <span>{toast.message}</span>
      {toast.onUndo && (
        <button type="button" className="toast-undo-btn" onClick={runToastUndo}>
          Undo
        </button>
      )}
      <button
        type="button"
        className="icon-btn"
        aria-label="Dismiss notification"
        onClick={dismissToast}
      >
        <X size={18} />
      </button>
    </div>
  );
}
