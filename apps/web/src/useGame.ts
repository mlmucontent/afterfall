import { type Command, type Settlement, clone, settle } from "@afterfall/engine";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api } from "./api.ts";
import { cat } from "./view.ts";

export interface Toast {
  id: number;
  tone: "ok" | "bad";
  text: string;
}

/**
 * Drží autoritatívny stav zo servera a lokálnu predikciu (beží ten istý engine).
 * Predikcia slúži iba na zobrazenie – každá akcia ide na server.
 */
export function useGame(initial: Settlement, initialServerNow: number, onUnauthorized: () => void) {
  const offset = useRef(initialServerNow - Date.now() / 1000);
  const base = useRef<Settlement>(initial);
  const pred = useRef<Settlement>(clone(initial));
  const [, setFrame] = useState(0);
  const [busy, setBusy] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastId = useRef(0);

  const serverNow = useCallback(() => Math.floor(Date.now() / 1000 + offset.current), []);

  const toast = useCallback((tone: Toast["tone"], text: string) => {
    const id = ++toastId.current;
    setToasts((t) => [...t.slice(-2), { id, tone, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500);
  }, []);

  const accept = useCallback((s: Settlement, now: number) => {
    offset.current = now - Date.now() / 1000;
    base.current = s;
    pred.current = clone(s);
    setFrame((f) => f + 1);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const me = await api.me();
      if (me.settlement) accept(me.settlement, me.serverNow);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) onUnauthorized();
    }
  }, [accept, onUnauthorized]);

  useEffect(() => {
    const t = setInterval(() => {
      settle(cat, pred.current, serverNow());
      setFrame((f) => f + 1);
    }, 1000);
    const r = setInterval(refresh, 60_000);
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(t);
      clearInterval(r);
      window.removeEventListener("focus", onFocus);
    };
  }, [refresh, serverNow]);

  const send = useCallback(
    async (cmd: Command, successText?: string): Promise<boolean> => {
      if (busy) return false;
      setBusy(true);
      try {
        const r = await api.command(cmd);
        accept(r.settlement, r.serverNow);
        if (successText) toast("ok", successText);
        return true;
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) onUnauthorized();
        toast("bad", e instanceof ApiError ? e.error.message : "Neznáma chyba.");
        return false;
      } finally {
        setBusy(false);
      }
    },
    [busy, accept, toast, onUnauthorized],
  );

  return { settlement: pred.current, serverNow, send, busy, toasts, refresh };
}
