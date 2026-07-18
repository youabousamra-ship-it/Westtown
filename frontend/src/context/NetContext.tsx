import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { AppState } from "react-native";
import NetInfo from "@react-native-community/netinfo";
import { flushQueue, queueLength, subscribeSync } from "@/src/lib/api";

type NetState = { online: boolean; pending: number; refreshPending: () => void };
const Ctx = createContext<NetState>({ online: true, pending: 0, refreshPending: () => {} });

export function NetProvider({ children }: { children: React.ReactNode }) {
  const [online, setOnline] = useState(true);
  const [pending, setPending] = useState(0);

  const refreshPending = useCallback(async () => {
    setPending(await queueLength());
  }, []);

  // Try to drain the queue whenever we're likely online (safe + idempotent:
  // flushQueue stops and keeps the queue if still offline, no-ops if empty).
  const tryFlush = useCallback(async () => {
    if ((await queueLength()) > 0) {
      await flushQueue();
    }
    await refreshPending();
  }, [refreshPending]);

  useEffect(() => {
    // Drain on app start (covers the case where we were already online and
    // never saw an offline->online transition).
    tryFlush();

    const unsubSync = subscribeSync(() => {
      refreshPending();
    });

    const unsub = NetInfo.addEventListener((state) => {
      const isUp = !!state.isConnected && state.isInternetReachable !== false;
      setOnline(isUp);
      // Reconnected OR periodic connectivity ping while online with a backlog.
      if (isUp) {
        tryFlush();
      }
    });

    // Drain when the app returns to the foreground.
    const appSub = AppState.addEventListener("change", (s) => {
      if (s === "active") tryFlush();
    });

    return () => {
      unsub();
      unsubSync();
      appSub.remove();
    };
  }, [refreshPending, tryFlush]);

  return <Ctx.Provider value={{ online, pending, refreshPending }}>{children}</Ctx.Provider>;
}

export const useNet = () => useContext(Ctx);
