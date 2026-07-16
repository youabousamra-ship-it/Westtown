import React, { createContext, useContext, useEffect, useRef, useState, useCallback } from "react";
import NetInfo from "@react-native-community/netinfo";
import { flushQueue, queueLength, subscribeSync } from "@/src/lib/api";

type NetState = { online: boolean; pending: number; refreshPending: () => void };
const Ctx = createContext<NetState>({ online: true, pending: 0, refreshPending: () => {} });

export function NetProvider({ children }: { children: React.ReactNode }) {
  const [online, setOnline] = useState(true);
  const [pending, setPending] = useState(0);
  const wasOnline = useRef(true);

  const refreshPending = useCallback(async () => {
    setPending(await queueLength());
  }, []);

  useEffect(() => {
    refreshPending();
    const unsubSync = subscribeSync(() => {
      refreshPending();
    });
    const unsub = NetInfo.addEventListener((state) => {
      const isUp = !!state.isConnected && state.isInternetReachable !== false;
      setOnline(isUp);
      if (isUp && !wasOnline.current) {
        // Reconnected — drain the queue.
        flushQueue().then(refreshPending);
      }
      wasOnline.current = isUp;
    });
    return () => {
      unsub();
      unsubSync();
    };
  }, [refreshPending]);

  return <Ctx.Provider value={{ online, pending, refreshPending }}>{children}</Ctx.Provider>;
}

export const useNet = () => useContext(Ctx);
