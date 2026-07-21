import { useCallback, useState } from "react";
import { View, Text, StyleSheet, ScrollView, ActivityIndicator, RefreshControl } from "react-native";
import { useFocusEffect } from "expo-router";
import { Ban } from "lucide-react-native";

import ScreenHeader from "@/src/components/ScreenHeader";
import { apiGet } from "@/src/lib/api";
import { useAuth } from "@/src/context/AuthContext";
import { money } from "@/src/lib/format";
import { colors, fonts, spacing } from "@/src/theme";

export default function Voided() {
  const { user } = useAuth();
  const owner = user?.role === "owner";
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const r = await apiGet("/entries/voided");
      setRows(r.data || []);
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  return (
    <View style={styles.container}>
      <ScreenHeader title="Voided Calls" subtitle="Deleted / voided entries — kept for review" />
      {!owner ? (
        <Text style={styles.emptyText}>This section is only available to owners.</Text>
      ) : (
      <ScrollView
        contentContainerStyle={{ padding: spacing.lg, paddingBottom: 60, gap: spacing.sm }}
        refreshControl={<RefreshControl refreshing={false} onRefresh={load} tintColor={colors.brand} />}
      >
        {loading && <ActivityIndicator color={colors.brand} />}
        {!loading && rows.length === 0 && (
          <View style={styles.empty}>
            <Ban size={40} color={colors.brand} />
            <Text style={styles.emptyText}>No voided calls. Deleted calls will appear here.</Text>
          </View>
        )}
        {rows.map((e) => (
          <View key={e.id} style={styles.card} testID={`voided-${e.id}`}>
            <View style={styles.rowTop}>
              <Text style={styles.driver}>{e.driver_name || "—"}</Text>
              <Text style={styles.amount}>{money(e.amount || 0)}</Text>
            </View>
            <Text style={styles.meta}>
              {(e.entry_type === "battery" ? "Battery" : "Cash call")}{e.service ? ` · ${e.service}` : ""} · {e.date}
            </Text>
            <Text style={styles.voidBy}>
              Voided by {e.voided_by || "?"}{e.voided_at ? ` · ${new Date(e.voided_at).toLocaleString()}` : ""}
            </Text>
            {e.void_reason ? <Text style={styles.reason}>Reason: {e.void_reason}</Text> : null}
          </View>
        ))}
      </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface },
  card: { backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border, borderLeftWidth: 4, borderLeftColor: colors.unmarked, padding: spacing.md, gap: 3 },
  rowTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  driver: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 15 },
  amount: { color: colors.onSurface2, fontFamily: fonts.monoBold, fontSize: 15, textDecorationLine: "line-through" },
  meta: { color: colors.muted, fontSize: 13 },
  voidBy: { color: colors.faint, fontFamily: fonts.mono, fontSize: 11, marginTop: 2 },
  reason: { color: colors.onSurface2, fontSize: 13, marginTop: 2 },
  empty: { alignItems: "center", gap: spacing.md, paddingVertical: spacing.xxl },
  emptyText: { color: colors.faint, fontSize: 13, textAlign: "center", paddingHorizontal: spacing.lg },
});
