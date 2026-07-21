import { useState } from "react";
import { View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Check, ShieldCheck } from "lucide-react-native";

import { storage } from "@/src/utils/storage";
import { TERMS_SECTIONS, TOS_EFFECTIVE } from "@/src/legal";
import { colors, fonts, spacing } from "@/src/theme";

export const TOS_KEY = "wjd_tos_accepted_v1";

export default function Consent() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [agreed, setAgreed] = useState(false);
  const [saving, setSaving] = useState(false);

  const accept = async () => {
    if (!agreed || saving) return;
    setSaving(true);
    await storage.setItem(TOS_KEY, true);
    router.replace("/");
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.lg }]}>
      <View style={styles.header}>
        <View style={styles.badge}>
          <ShieldCheck size={22} color={colors.brand} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Terms &amp; Privacy</Text>
          <Text style={styles.subtitle}>Please review before continuing · Effective {TOS_EFFECTIVE}</Text>
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={{ padding: spacing.lg, paddingBottom: spacing.xl }}
        testID="consent-scroll"
      >
        <Text style={styles.lead}>
          By continuing you agree to the WJD Westtown Terms of Service and Privacy Policy. This app is for
          authorized Westtown Towing personnel only.
        </Text>
        {TERMS_SECTIONS.map((s) => (
          <View key={s.h} style={styles.block}>
            <Text style={styles.h}>{s.h}</Text>
            <Text style={styles.b}>{s.b}</Text>
          </View>
        ))}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.md }]}>
        <Pressable testID="consent-checkbox" onPress={() => setAgreed((v) => !v)} style={styles.checkRow}>
          <View style={[styles.box, agreed && styles.boxOn]}>
            {agreed && <Check size={16} color={colors.onBrand} />}
          </View>
          <Text style={styles.checkText}>
            I have read and agree to the Terms of Service and Privacy Policy.
          </Text>
        </Pressable>
        <Pressable
          testID="consent-continue"
          onPress={accept}
          disabled={!agreed || saving}
          style={[styles.btn, (!agreed || saving) && styles.btnDisabled]}
        >
          {saving ? (
            <ActivityIndicator color={colors.onBrand} />
          ) : (
            <Text style={styles.btnText}>AGREE &amp; CONTINUE</Text>
          )}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface },
  header: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
  badge: { height: 46, width: 46, borderWidth: 1, borderColor: colors.brand, alignItems: "center", justifyContent: "center" },
  title: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 22 },
  subtitle: { color: colors.faint, fontSize: 12, marginTop: 2 },
  scroll: { flex: 1, borderTopWidth: 1, borderColor: colors.border },
  lead: { color: colors.onSurface2, fontSize: 14, lineHeight: 21, marginBottom: spacing.lg },
  block: { marginBottom: spacing.lg },
  h: { color: colors.brand, fontFamily: fonts.displayBold, fontSize: 15, marginBottom: 6, letterSpacing: 0.3 },
  b: { color: colors.onSurface2, fontSize: 14, lineHeight: 21 },
  footer: { borderTopWidth: 1, borderColor: colors.border, paddingHorizontal: spacing.lg, paddingTop: spacing.md, backgroundColor: colors.surface2, gap: spacing.md },
  checkRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  box: { height: 24, width: 24, borderWidth: 2, borderColor: colors.borderStrong, alignItems: "center", justifyContent: "center" },
  boxOn: { backgroundColor: colors.brand, borderColor: colors.brand },
  checkText: { flex: 1, color: colors.onSurface2, fontSize: 13, lineHeight: 19 },
  btn: { backgroundColor: colors.brand, height: 52, alignItems: "center", justifyContent: "center" },
  btnDisabled: { opacity: 0.4 },
  btnText: { color: colors.onBrand, fontFamily: fonts.displayBold, fontSize: 16, letterSpacing: 0.5 },
});
