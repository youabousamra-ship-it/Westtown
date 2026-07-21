import { useEffect, useState } from "react";
import { View, Text, StyleSheet, Platform, Dimensions } from "react-native";
import * as ScreenCapture from "expo-screen-capture";

import { mutate } from "@/src/lib/api";
import { useToast } from "@/src/context/ToastContext";
import { colors } from "@/src/theme";

type Props = { name?: string; role?: string };

/**
 * Company-data protection overlay:
 *  - Android: blocks screenshots / screen recording on sensitive screens.
 *  - iOS: cannot block, but DETECTS screenshots -> logs a security event + warns the user.
 *  - All platforms: faint traceable watermark (name + date) so a photo taken with another
 *    device is traceable back to the logged-in user.
 * NOTE: screenshot blocking/detection only works in a real build, not Expo Go / web.
 */
export default function SecurityOverlay({ name, role }: Props) {
  const toast = useToast();
  const [stamp] = useState(() => {
    const d = new Date();
    return d.toLocaleString();
  });

  useEffect(() => {
    if (Platform.OS === "web") return;
    let sub: ScreenCapture.Subscription | undefined;
    (async () => {
      try {
        await ScreenCapture.preventScreenCaptureAsync("company-data");
      } catch {
        /* not available in Expo Go */
      }
      try {
        sub = ScreenCapture.addScreenshotListener(() => {
          toast.show(
            "Screenshots are not allowed — this was reported to the owners.",
            "error"
          );
          mutate("POST", "/security/events", {
            event_type: "screenshot",
            detail: `Screenshot captured by ${name || "user"}${role ? ` (${role})` : ""}`,
            severity: "critical",
          }).catch(() => {});
        });
      } catch {
        /* not available in Expo Go */
      }
    })();
    return () => {
      sub?.remove?.();
      ScreenCapture.allowScreenCaptureAsync("company-data").catch(() => {});
    };
  }, [name, role, toast]);

  const { width, height } = Dimensions.get("window");
  const label = `${name || "WJD"} • CONFIDENTIAL • ${stamp}`;
  const rows = Math.ceil(height / 90) + 2;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <View style={styles.mark}>
        {Array.from({ length: rows }).map((_, i) => (
          <Text
            key={i}
            numberOfLines={1}
            style={[styles.text, { width: width * 1.6 }]}
          >
            {`${label}     ${label}`}
          </Text>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  mark: {
    ...StyleSheet.absoluteFillObject,
    transform: [{ rotate: "-22deg" }, { scale: 1.3 }],
    justifyContent: "space-around",
  },
  text: {
    color: colors.onSurface,
    opacity: 0.04,
    fontSize: 13,
    letterSpacing: 1,
    fontWeight: "700",
  },
});
