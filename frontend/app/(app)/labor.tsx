import { useCallback, useEffect, useState } from "react";
import { View, Text, StyleSheet, ScrollView, Pressable, TextInput, ActivityIndicator } from "react-native";
import { useFocusEffect } from "expo-router";
import { ChevronLeft, ChevronRight, DollarSign } from "lucide-react-native";

import ScreenHeader from "@/src/components/ScreenHeader";
import { apiGet, mutate } from "@/src/lib/api";
import { useAuth } from "@/src/context/AuthContext";
import { useToast } from "@/src/context/ToastContext";
import { addDays, todayStr } from "@/src/lib/shifts";
import { money } from "@/src/lib/format";
import { colors, fonts, spacing } from "@/src/theme";

function mondayOf(dateStr: string): string {
  const d = new Date(dateStr + "T00:00:00");
  const day = (d.getDay() + 6) % 7; // 0 = Monday
  return addDays(dateStr, -day);
}

export default function Labor() {
  const toast = useToast();
  const { user } = useAuth();
  const owner = user?.role === "owner";
  const [weekStart, setWeekStart] = useState(() => mondayOf(todayStr()));
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [aaa, setAaa] = useState("");
  const [savingAaa, setSavingAaa] = useState(false);

  const weekEnd = addDays(weekStart, 6);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await apiGet("/labor-cost", { date_from: weekStart, date_to: weekEnd });
      setData(r.data);
      setAaa(r.data?.aaa_revenue ? String(r.data.aaa_revenue) : "");
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  }, [weekStart, weekEnd]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  useEffect(() => { load(); }, [weekStart]);

  const saveAaa = async () => {
    setSavingAaa(true);
    try {
      await mutate("POST", "/aaa-revenue", { week: weekStart, amount: parseFloat(aaa) || 0 });
      toast.show("AAA revenue saved", "success");
      await load();
    } catch {
      toast.show("Couldn't save", "error");
    }
    setSavingAaa(false);
  };

  const rows = data?.rows || [];

  if (!owner) {
    return (
      <View style={styles.container}>
        <ScreenHeader title="Labor Cost" subtitle="Owner only" />
        <Text style={styles.empty}>This section is only available to owners.</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScreenHeader title="Labor Cost" subtitle="Owner only · weekly labor vs sales" />

      <View style={styles.weekNav}>
        <Pressable testID="labor-prev" onPress={() => setWeekStart(addDays(weekStart, -7))} style={styles.navBtn}>
          <ChevronLeft size={18} color={colors.onSurface} />
        </Pressable>
        <Text style={styles.weekLabel}>{weekStart} → {weekEnd}</Text>
        <Pressable testID="labor-next" onPress={() => setWeekStart(addDays(weekStart, 7))} style={styles.navBtn}>
          <ChevronRight size={18} color={colors.onSurface} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: 60, gap: spacing.md }}>
        {loading && <ActivityIndicator color={colors.brand} />}

        {data && (
          <>
            <View style={styles.summaryGrid}>
              <View style={styles.sumCard}>
                <Text style={styles.sumLabel}>SALES</Text>
                <Text style={styles.sumVal}>{money(data.total_sales)}</Text>
              </View>
              <View style={styles.sumCard}>
                <Text style={styles.sumLabel}>LABOR COST</Text>
                <Text style={[styles.sumVal, { color: colors.unmarked }]}>{money(data.total_labor)}</Text>
              </View>
              <View style={styles.sumCard}>
                <Text style={styles.sumLabel}>LABOR % OF SALES</Text>
                <Text style={[styles.sumVal, { color: data.labor_pct_of_sales > 40 ? colors.unmarked : colors.cash }]}>
                  {data.labor_pct_of_sales}%
                </Text>
              </View>
              <View style={styles.sumCard}>
                <Text style={styles.sumLabel}>TOTAL HOURS</Text>
                <Text style={styles.sumVal}>{data.total_hours}</Text>
              </View>
            </View>

            <View style={styles.aaaCard}>
              <Text style={styles.aaaLabel}>WEEKLY AAA REVENUE</Text>
              <View style={styles.aaaRow}>
                <View style={styles.aaaInputWrap}>
                  <DollarSign size={18} color={colors.faint} />
                  <TextInput
                    testID="aaa-revenue-input"
                    style={styles.aaaInput}
                    keyboardType="decimal-pad"
                    placeholder="0.00"
                    placeholderTextColor={colors.faint}
                    value={aaa}
                    onChangeText={setAaa}
                  />
                </View>
                <Pressable testID="aaa-revenue-save" onPress={saveAaa} disabled={savingAaa} style={styles.saveBtn}>
                  {savingAaa ? <ActivityIndicator color={colors.onBrand} /> : <Text style={styles.saveText}>SAVE</Text>}
                </Pressable>
              </View>
            </View>

            <Text style={styles.sectionLabel}>PER DRIVER</Text>
            {rows.map((r: any) => (
              <View key={r.driver_name} style={styles.card} testID={`labor-${r.driver_name}`}>
                <View style={styles.rowTop}>
                  <Text style={styles.driver}>{r.driver_name}</Text>
                  <Text style={styles.pct}>{r.labor_pct}% of sales</Text>
                </View>
                <View style={styles.metaRow}>
                  <Text style={styles.meta}>{r.hours}h × {money(r.wage_per_hour)}/h</Text>
                  <Text style={styles.laborVal}>= {money(r.labor_cost)}</Text>
                </View>
                <Text style={styles.salesVal}>Sales: {money(r.sales)}</Text>
              </View>
            ))}
            {!loading && rows.length === 0 && (
              <Text style={styles.empty}>No clocked hours this week. Set driver wages under Employees.</Text>
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface },
  weekNav: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  navBtn: { height: 40, width: 44, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  weekLabel: { color: colors.onSurface, fontFamily: fonts.mono, fontSize: 13 },
  summaryGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  sumCard: { width: "48%", backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border, padding: spacing.md, gap: 4 },
  sumLabel: { color: colors.faint, fontFamily: fonts.displayBold, fontSize: 10, letterSpacing: 0.8 },
  sumVal: { color: colors.onSurface, fontFamily: fonts.monoBold, fontSize: 20 },
  aaaCard: { backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.brand, padding: spacing.md, gap: spacing.sm },
  aaaLabel: { color: colors.faint, fontFamily: fonts.displayBold, fontSize: 10, letterSpacing: 0.8 },
  aaaRow: { flexDirection: "row", gap: spacing.sm },
  aaaInputWrap: { flex: 1, flexDirection: "row", alignItems: "center", gap: spacing.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, paddingHorizontal: spacing.md, height: 48 },
  aaaInput: { flex: 1, color: colors.onSurface, fontFamily: fonts.monoBold, fontSize: 16 },
  saveBtn: { width: 72, backgroundColor: colors.brand, alignItems: "center", justifyContent: "center" },
  saveText: { color: colors.onBrand, fontFamily: fonts.displayBold, fontSize: 13, letterSpacing: 1 },
  sectionLabel: { color: colors.muted, fontFamily: fonts.displayBold, fontSize: 11, letterSpacing: 1, marginTop: spacing.sm },
  card: { backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border, padding: spacing.md, gap: 4 },
  rowTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  driver: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 15 },
  pct: { color: colors.muted, fontFamily: fonts.mono, fontSize: 12 },
  metaRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  meta: { color: colors.onSurface2, fontFamily: fonts.mono, fontSize: 13 },
  laborVal: { color: colors.unmarked, fontFamily: fonts.monoBold, fontSize: 14 },
  salesVal: { color: colors.cash, fontFamily: fonts.mono, fontSize: 13 },
  empty: { color: colors.faint, textAlign: "center", marginTop: spacing.xl },
});
