import React, { createContext, useCallback, useContext, useRef, useState } from "react";
import { StyleSheet, Text, View, Animated } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, fonts, spacing } from "@/src/theme";

type ToastKind = "success" | "error" | "info";
type ToastState = { show: (msg: string, kind?: ToastKind) => void };
const Ctx = createContext<ToastState>({ show: () => {} });

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const [msg, setMsg] = useState("");
  const [kind, setKind] = useState<ToastKind>("success");
  const opacity = useRef(new Animated.Value(0)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = useCallback(
    (m: string, k: ToastKind = "success") => {
      setMsg(m);
      setKind(k);
      Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: true }).start();
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        Animated.timing(opacity, { toValue: 0, duration: 220, useNativeDriver: true }).start();
      }, 2400);
    },
    [opacity]
  );

  const barColor =
    kind === "error" ? colors.unmarked : kind === "info" ? colors.card : colors.cash;

  return (
    <Ctx.Provider value={{ show }}>
      {children}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.wrap,
          { bottom: insets.bottom + 90, opacity },
        ]}
      >
        <View style={[styles.toast, { borderLeftColor: barColor }]} testID="toast">
          <Text style={styles.text}>{msg}</Text>
        </View>
      </Animated.View>
    </Ctx.Provider>
  );
}

export const useToast = () => useContext(Ctx);

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: spacing.lg, right: spacing.lg, alignItems: "center" },
  toast: {
    backgroundColor: colors.surface3,
    borderWidth: 1,
    borderColor: colors.border,
    borderLeftWidth: 4,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    maxWidth: 480,
  },
  text: { color: colors.onSurface, fontFamily: fonts.display, fontSize: 14 },
});
