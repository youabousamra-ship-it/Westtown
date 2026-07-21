import { useCallback, useState } from "react";
import { View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator, RefreshControl } from "react-native";
import { useFocusEffect } from "expo-router";
import { Star, ThumbsUp, ThumbsDown, Minus } from "lucide-react-native";

import ScreenHeader from "@/src/components/ScreenHeader";
import { apiGet, mutate } from "@/src/lib/api";
import { colors, fonts, spacing } from "@/src/theme";

function Stars({ value, size = 14 }: { value: number; size?: number }) {
  return (
    <View style={{ flexDirection: "row", gap: 1 }}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star
          key={i}
          size={size}
          color={colors.battery}
          fill={value >= i - 0.25 ? colors.battery : "transparent"}
        />
      ))}
    </View>
  );
}

export default function Surveys() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await apiGet("/surveys");
      setData(r.data);
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const record = async (driver_name: string, good: number, bad: number) => {
    setBusy(driver_name + good + bad);
    try {
      await mutate("POST", "/surveys", { driver_name, good, bad, mode: "add" });
      await load();
    } catch {
      /* ignore */
    }
    setBusy(null);
  };

  const rows = data?.rows || [];
  const company = data?.company;

  return (
    <View style={styles.container}>
      <ScreenHeader title="AAA Surveys" subtitle="Goal: 5/5 on every AAA call" />
      <ScrollView
        contentContainerStyle={{ padding: spacing.lg, paddingBottom: 60, gap: spacing.sm }}
        refreshControl={<RefreshControl refreshing={false} onRefresh={load} tintColor={colors.brand} />}
      >
        {loading && <ActivityIndicator color={colors.brand} />}

        {company && (
          <View style={styles.companyCard} testID="survey-company">
            <Text style={styles.companyLabel}>COMPANY AVERAGE</Text>
            <View style={styles.companyRow}>
              <Text style={styles.companyStars}>{company.stars.toFixed(1)}</Text>
              <View style={{ gap: 4 }}>
                <Stars value={company.stars} size={18} />
                <Text style={styles.companySub}>
                  {company.good} good · {company.bad} bad · {company.pct}% 5-star
                </Text>
              </View>
            </View>
          </View>
        )}

        <Text style={styles.hint}>Tap 👍 after a good survey, 👎 after a bad one. Score updates instantly.</Text>

        {rows.map((r: any) => (
          <View key={r.driver_name} style={styles.card} testID={`survey-${r.driver_name}`}>
            <View style={{ flex: 1 }}>
              <Text style={styles.driver}>{r.driver_name}</Text>
              <View style={styles.starRow}>
                <Stars value={r.stars} />
                <Text style={styles.scoreText}>{r.stars.toFixed(1)}/5</Text>
                <Text style={styles.countText}>({r.good}✓ / {r.bad}✗)</Text>
              </View>
            </View>
            <View style={styles.actions}>
              <Pressable testID={`survey-good-${r.driver_name}`} disabled={!!busy} onPress={() => record(r.driver_name, 1, 0)} style={[styles.btn, styles.good]}>
                <ThumbsUp size={16} color={colors.cash} />
              </Pressable>
              <Pressable testID={`survey-bad-${r.driver_name}`} disabled={!!busy} onPress={() => record(r.driver_name, 0, 1)} style={[styles.btn, styles.bad]}>
                <ThumbsDown size={16} color={colors.unmarked} />
              </Pressable>
              <Pressable testID={`survey-undo-${r.driver_name}`} disabled={!!busy || r.good === 0} onPress={() => record(r.driver_name, -1, 0)} style={styles.btn}>
                <Minus size={16} color={colors.muted} />
              </Pressable>
            </View>
          </View>
        ))}
        {!loading && rows.length === 0 && <Text style={styles.empty}>No drivers yet.</Text>}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface },
  companyCard: { backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.brand, padding: spacing.md, gap: spacing.sm },
  companyLabel: { color: colors.faint, fontFamily: fonts.displayBold, fontSize: 11, letterSpacing: 1 },
  companyRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  companyStars: { color: colors.battery, fontFamily: fonts.displayBold, fontSize: 34 },
  companySub: { color: colors.muted, fontFamily: fonts.mono, fontSize: 12 },
  hint: { color: colors.faint, fontSize: 12, marginVertical: spacing.xs },
  card: { flexDirection: "row", alignItems: "center", gap: spacing.md, backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border, padding: spacing.md },
  driver: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 15 },
  starRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginTop: 4 },
  scoreText: { color: colors.onSurface2, fontFamily: fonts.monoBold, fontSize: 12 },
  countText: { color: colors.faint, fontFamily: fonts.mono, fontSize: 11 },
  actions: { flexDirection: "row", gap: spacing.sm },
  btn: { height: 40, width: 40, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface },
  good: { borderColor: colors.cash },
  bad: { borderColor: colors.unmarked },
  empty: { color: colors.faint, textAlign: "center", marginTop: spacing.xl },
});
