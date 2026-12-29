"use client";

import { createContext, useCallback, useContext, useState } from "react";
import { X } from "lucide-react";

type Kind = "success" | "error";
const ToastContext = createContext<(kind: Kind, message: string) => void>(() => {});
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<{ id: number; kind: Kind; message: string }[]>([]);
  const remove = (id: number) => setToasts((all) => all.filter((t) => t.id !== id));

  const show = useCallback((kind: Kind, message: string) => {
    const id = Date.now() + Math.random();
    setToasts((all) => [...all.slice(-3), { id, kind, message }]);
    // Errors stay longer because they need reading
    setTimeout(() => remove(id), kind === "error" ? 10_000 : 4_000);
  }, []);

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div aria-live="polite" className="fixed bottom-5 right-5 z-50 flex w-[min(24rem,calc(100vw-2.5rem))] flex-col gap-2">
        {toasts.map((toast) => (
          <div key={toast.id} className={`flex items-start gap-3 rounded-lg px-4 py-3 text-white shadow-lg ${toast.kind === "error" ? "bg-rose-800" : "bg-palette-navy"}`}>
            <p className="flex-1">{toast.message}</p>
            <button onClick={() => remove(toast.id)} aria-label="Dismiss"><X className="h-4 w-4" /></button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
