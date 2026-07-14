"use client";

import {
  AlertTriangle,
  CheckCircle2,
  Info,
  X,
  XCircle,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { strings } from "@/constants/strings";

export type NotificationTone = "success" | "info" | "warning" | "error";

type Toast = {
  id: string;
  title: string;
  description?: string;
  tone: NotificationTone;
};

type ConfirmOptions = {
  title: string;
  description: string;
  tone?: NotificationTone;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void | Promise<void>;
};

type ConfirmState = ConfirmOptions & {
  id: string;
};

type NotificationsContextValue = {
  notify: (toast: Omit<Toast, "id">) => void;
  confirm: (options: ConfirmOptions) => void;
};

const NotificationsContext = createContext<NotificationsContextValue | null>(null);

const toneIcons = {
  success: CheckCircle2,
  info: Info,
  warning: AlertTriangle,
  error: XCircle,
} satisfies Record<NotificationTone, LucideIcon>;

const toneClasses = {
  success: "border-border bg-panel",
  info: "border-border bg-panel",
  warning: "border-foreground/35 bg-panel",
  error: "border-foreground bg-panel",
} satisfies Record<NotificationTone, string>;

export function NotificationProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);
  const timersRef = useRef(new Map<string, number>());

  useEffect(() => {
    const timers = timersRef.current;

    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      timers.clear();
    };
  }, []);

  const dismissToast = useCallback((id: string) => {
    const timer = timersRef.current.get(id);

    if (timer) {
      window.clearTimeout(timer);
      timersRef.current.delete(id);
    }

    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const notify = useCallback(
    (toast: Omit<Toast, "id">) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const nextToast = { ...toast, id };

      setToasts((current) => [nextToast, ...current].slice(0, 5));
      timersRef.current.set(id, window.setTimeout(() => dismissToast(id), 4200));
    },
    [dismissToast],
  );

  const confirm = useCallback((options: ConfirmOptions) => {
    setConfirmState({
      ...options,
      id: `confirm-${Date.now()}`,
    });
  }, []);

  const value = useMemo(() => ({ notify, confirm }), [confirm, notify]);

  async function handleConfirm() {
    if (!confirmState) {
      return;
    }

    setIsConfirming(true);

    try {
      await confirmState.onConfirm();
      setConfirmState(null);
    } finally {
      setIsConfirming(false);
    }
  }

  return (
    <NotificationsContext.Provider value={value}>
      {children}
      <ToastStack toasts={toasts} onDismiss={dismissToast} />
      <ConfirmDialog
        state={confirmState}
        isConfirming={isConfirming}
        onCancel={() => setConfirmState(null)}
        onConfirm={handleConfirm}
      />
    </NotificationsContext.Provider>
  );
}

export function useNotifications() {
  const context = useContext(NotificationsContext);

  if (!context) {
    throw new Error("useNotifications must be used within NotificationProvider.");
  }

  return context;
}

export function InlineBanner({
  children,
  tone = "info",
}: {
  children: ReactNode;
  tone?: NotificationTone;
}) {
  const Icon = toneIcons[tone];

  return (
    <div
      className={[
        "flex min-w-0 items-start gap-3 rounded-md border p-3 text-sm shadow-[var(--shadow-soft)]",
        toneClasses[tone],
      ].join(" ")}
      role={tone === "error" ? "alert" : "status"}
    >
      <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-foreground" />
      <div className="min-w-0 leading-6 text-muted-foreground">{children}</div>
    </div>
  );
}

function ToastStack({
  toasts,
  onDismiss,
}: {
  toasts: Toast[];
  onDismiss: (id: string) => void;
}) {
  if (!toasts.length) {
    return null;
  }

  return (
    <div className="fixed inset-x-3 bottom-3 z-50 grid gap-2 sm:inset-x-auto sm:right-4 sm:top-4 sm:bottom-auto sm:w-96">
      {toasts.map((toast) => {
        const Icon = toneIcons[toast.tone];

        return (
          <div
            key={toast.id}
            className={[
              "notification-card flex min-w-0 items-start gap-3 rounded-md border p-4 shadow-[var(--shadow-soft)]",
              toneClasses[toast.tone],
            ].join(" ")}
            role={toast.tone === "error" ? "alert" : "status"}
          >
            <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-foreground" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{toast.title}</p>
              {toast.description ? (
                <p className="mt-1 text-sm leading-6 text-muted-foreground">{toast.description}</p>
              ) : null}
            </div>
            <button
              type="button"
              aria-label={strings.notifications.close}
              onClick={() => onDismiss(toast.id)}
              className="grid size-8 shrink-0 place-items-center rounded-md border border-border bg-background transition hover:bg-muted focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-panel"
            >
              <X aria-hidden="true" className="size-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

function ConfirmDialog({
  state,
  isConfirming,
  onCancel,
  onConfirm,
}: {
  state: ConfirmState | null;
  isConfirming: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  if (!state) {
    return null;
  }

  const Icon = toneIcons[state.tone ?? "warning"];

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-foreground/40 px-4 py-6">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${state.id}-title`}
        className="notification-dialog w-full max-w-md rounded-md border border-border bg-panel p-5 shadow-[var(--shadow-soft)]"
      >
        <div className="flex items-start gap-3">
          <Icon aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <div className="min-w-0">
            <h2 id={`${state.id}-title`} className="text-base font-semibold">
              {state.title}
            </h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">{state.description}</p>
          </div>
        </div>
        <div className="mt-5 grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={onConfirm}
            disabled={isConfirming}
            className="inline-flex h-10 items-center justify-center rounded-md border border-foreground bg-foreground px-3 text-sm font-medium text-background transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-panel"
          >
            {state.confirmLabel ?? strings.notifications.confirm}
          </button>
          <button
            type="button"
            onClick={onCancel}
            disabled={isConfirming}
            className="inline-flex h-10 items-center justify-center rounded-md border border-border bg-background px-3 text-sm font-medium transition hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-panel"
          >
            {state.cancelLabel ?? strings.notifications.cancel}
          </button>
        </div>
      </div>
    </div>
  );
}
