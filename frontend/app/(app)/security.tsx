import { useCallback, useState } from "react";
import { View, Text, StyleSheet, ScrollView, Pressable, RefreshControl, ActivityIndicator, Alert } from "react-native";
import { useFocusEffect } from "expo-router";
import { ShieldAlert, ShieldCheck, Camera, Clock, LogIn, Trash2, Check } from "lucide-react-native";

import ScreenHeader from "@/src/components/ScreenHeader";
import { apiGet, mutate } from "@/src/lib/api";
import { useAuth } from "@/src/context/AuthContext";
import { useToast } from "@/src/context/ToastContext";
import { colors, fonts, spacing } from "@/src/theme";

const TYPE_META: Record<string, { label: string; Icon: any }> = {
  screenshot: { label: "Screenshot captured", Icon: Camera },
  after_hours_access: { label: "After-hours sign-in", Icon: Clock },
  repeated_failed_login: { label: "Repeated failed PIN attempts", Icon: LogIn },
  rapid_data_changes: { label: "Rapid data changes", Icon: Trash2 },
};

function sevColor(s: string) {
  return s === "critical" ? colors.unmarked : s === "warning" ? colors.battery : colors.muted;
}

function timeAgo(iso: string) {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleString();
}

export default function Security() {
  const toast = useToast();
  const { user } = useAuth();
  const owner = user?.role === "owner";
  const [events, setEvents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"open" | "all">("open");

  const load = useCallback(async () => {
    try {
      const r = await apiGet("/security/events", tab === "open" ? { resolved: false } : {});
      setEvents(r.data || []);
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  }, [tab]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const resolve = async (id: string) => {
    await mutate("POST", `/security/events/${id}/resolve`, {});
    load();
  };

  const resolveAll = () => {
    Alert.alert("Clear all alerts?", "Mark every open security alert as reviewed.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Clear all",
        onPress: async () => {
          await mutate("POST", "/security/resolve-all", {});
          toast.show("All alerts cleared", "success");
          load();
        },
      },
    ]);
  };

  return (
    <View style={styles.container}>
      <ScreenHeader title="Security Log" subtitle="Monitored activity — owners only" />

      {!owner ? (
        <Text style={styles.emptyText}>This section is only available to owners.</Text>
      ) : (
      <>
      <View style={styles.tabs}>
        <Pressable testID="sec-tab-open" onPress={() => setTab("open")} style={[styles.tab, tab === "open" && styles.tabOn]}>
          <Text style={[styles.tabText, tab === "open" && styles.tabTextOn]}>OPEN</Text>
        </Pressable>
        <Pressable testID="sec-tab-all" onPress={() => setTab("all")} style={[styles.tab, tab === "all" && styles.tabOn]}>
          <Text style={[styles.tabText, tab === "all" && styles.tabTextOn]}>ALL</Text>
        </Pressable>
        {tab === "open" && events.length > 0 && (
          <Pressable testID="sec-resolve-all" onPress={resolveAll} style={styles.clearBtn}>
            <Text style={styles.clearText}>CLEAR ALL</Text>
          </Pressable>
        )}
      </View>

      <ScrollView
        contentContainerStyle={{ padding: spacing.lg, paddingBottom: 60, gap: spacing.sm }}
        refreshControl={<RefreshControl refreshing={false} onRefresh={load} tintColor={colors.brand} />}
      >
        {loading && <ActivityIndicator color={colors.brand} />}
        {!loading && events.length === 0 && (
          <View style={styles.empty} testID="sec-empty">
            <ShieldCheck size={40} color={colors.brand} />
            <Text style={styles.emptyTitle}>All clear</Text>
            <Text style={styles.emptyText}>No {tab === "open" ? "open " : ""}security alerts. Dispatcher activity is being monitored.</Text>
          </View>
        )}
        {events.map((e) => {
          const meta = TYPE_META[e.event_type] || { label: e.event_type, Icon: ShieldAlert };
          const c = sevColor(e.severity);
          return (
            <View key={e.id} style={[styles.card, { borderLeftColor: c }]} testID={`sec-event-${e.event_type}`}>
              <View style={[styles.iconBox, { borderColor: c }]}>
                <meta.Icon size={20} color={c} />
              </View>
              <View style={{ flex: 1 }}>
                <View style={styles.rowTop}>
                  <Text style={styles.label}>{meta.label}</Text>
                  <Text style={[styles.sev, { color: c }]}>{String(e.severity).toUpperCase()}</Text>
                </View>
                <Text style={styles.who}>{e.actor_name}</Text>
                {e.detail ? <Text style={styles.detail}>{e.detail}</Text> : null}
                <Text style={styles.time}>{timeAgo(e.created_at)}{e.resolved ? " · reviewed" : ""}</Text>
              </View>
              {!e.resolved && (
                <Pressable testID={`sec-resolve-${e.id}`} onPress={() => resolve(e.id)} style={styles.resolveBtn}>
                  <Check size={18} color={colors.brand} />
                </Pressable>
              )}
            </View>
          );
        })}
      </ScrollView>
      </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface },
  tabs: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  tab: { paddingHorizontal: spacing.md, paddingVertical: 6, borderWidth: 1, borderColor: colors.border },
  tabOn: { backgroundColor: colors.brand, borderColor: colors.brand },
  tabText: { color: colors.muted, fontFamily: fonts.displayBold, fontSize: 12, letterSpacing: 1 },
  tabTextOn: { color: colors.onBrand },
  clearBtn: { marginLeft: "auto", paddingHorizontal: spacing.md, paddingVertical: 6, borderWidth: 1, borderColor: colors.unmarked },
  clearText: { color: colors.unmarked, fontFamily: fonts.displayBold, fontSize: 11, letterSpacing: 1 },
  card: { flexDirection: "row", alignItems: "flex-start", gap: spacing.md, backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border, borderLeftWidth: 4, padding: spacing.md },
  iconBox: { height: 40, width: 40, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  rowTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  label: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 15, flex: 1 },
  sev: { fontFamily: fonts.displayBold, fontSize: 10, letterSpacing: 0.5 },
  who: { color: colors.brand, fontFamily: fonts.displayBold, fontSize: 13, marginTop: 2 },
  detail: { color: colors.onSurface2, fontSize: 13, marginTop: 2, lineHeight: 18 },
  time: { color: colors.faint, fontFamily: fonts.mono, fontSize: 11, marginTop: 4 },
  resolveBtn: { height: 36, width: 36, borderWidth: 1, borderColor: colors.brand, alignItems: "center", justifyContent: "center" },
  empty: { alignItems: "center", gap: spacing.sm, paddingVertical: spacing.xxl },
  emptyTitle: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 18 },
  emptyText: { color: colors.faint, fontSize: 13, textAlign: "center", paddingHorizontal: spacing.lg, lineHeight: 19 },
});
