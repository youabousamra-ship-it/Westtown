import { useCallback, useEffect, useState } from "react";
import { View, Text, StyleSheet, Pressable, ScrollView, ActivityIndicator } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Sharing from "expo-sharing";
import * as FileSystem from "expo-file-system/legacy";
import { Calculator, ChevronLeft, ChevronRight, Share2, CheckCircle2 } from "lucide-react-native";

import { apiGet, mutate, errorMessage } from "@/src/lib/api";
import { useToast } from "@/src/context/ToastContext";
import { daysAgo, todayStr, addDays, prettyDate } from "@/src/lib/shifts";
import { colors, fonts, spacing } from "@/src/theme";
import { money } from "@/src/lib/format";

type Row = {
  driver_name: string;
  total_sales: number;
  cash_collected: number;
  card_total: number;
  check_total: number;
  owed: number;
  turned_in: number;
  battery_sales: number;
  equipment: number;
  damages: number;
  net_owed: number;
};
type Report = { from: string; to: string; rows: Row[]; totals: any };

export default function Payday() {
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [from, setFrom] = useState(daysAgo(6));
  const [to, setTo] = useState(todayStr());
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(false);

  const run = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await apiGet<Report>("/payday", { date_from: from, date_to: to });
      setReport(data);
    } catch (e) {
      toast.show(errorMessage(e), "error");
    }
    setLoading(false);
  }, [from, to]);

  useEffect(() => {
    run();
  }, [run]);

  const settle = async (driver: string) => {
    try {
      await mutate(
        "POST",
        `/charges/settle?driver=${encodeURIComponent(driver)}&date_from=${from}&date_to=${to}`
      );
      toast.show(`${driver}'s charges settled`, "success");
      run();
    } catch (e) {
      toast.show(errorMessage(e), "error");
    }
  };

  const exportCsv = async () => {
    if (!report || report.rows.length === 0) return;
    const headers = [
      "Driver", "Total Sales", "Cash Collected", "Card", "Check", "Cash Owed",
      "Turned In", "Battery Sales", "Equipment", "Damages", "Net Owed",
    ];
    const lines = [headers.join(",")];
    report.rows.forEach((r) => {
      lines.push(
        [r.driver_name, r.total_sales, r.cash_collected, r.card_total, r.check_total, r.owed,
         r.turned_in, r.battery_sales, r.equipment, r.damages, r.net_owed].join(",")
      );
    });
    const t = report.totals;
    lines.push(["TOTALS", t.total_sales, "", "", "", t.owed, t.turned_in, "", t.equipment, t.damages, t.net_owed].join(","));
    const csv = lines.join("\n");
    try {
      const uri = FileSystem.cacheDirectory + `westtown-payday-${from}_to_${to}.csv`;
      await FileSystem.writeAsStringAsync(uri, csv);
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, { mimeType: "text/csv", dialogTitle: "Payday report" });
      } else {
        toast.show("Sharing not available here", "error");
      }
    } catch (e) {
      toast.show("Export failed", "error");
    }
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.topbar}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
          <Calculator size={20} color={colors.brand} />
          <Text style={styles.h1}>Friday Payday</Text>
        </View>
        <Pressable testID="payday-export" onPress={exportCsv} style={styles.exportBtn}>
          <Share2 size={16} color={colors.onSurface} />
          <Text style={styles.exportText}>CSV</Text>
        </Pressable>
      </View>

      <View style={styles.rangeRow}>
        <View style={styles.range}>
          <Text style={styles.rangeLabel}>FROM</Text>
          <View style={styles.stepper}>
            <Pressable testID="payday-from-prev" onPress={() => setFrom(addDays(from, -1))} style={styles.stepBtn}>
              <ChevronLeft size={16} color={colors.onSurface} />
            </Pressable>
            <Text style={styles.rangeDate}>{prettyDate(from)}</Text>
            <Pressable testID="payday-from-next" onPress={() => setFrom(addDays(from, 1))} style={styles.stepBtn}>
              <ChevronRight size={16} color={colors.onSurface} />
            </Pressable>
          </View>
        </View>
        <View style={styles.range}>
          <Text style={styles.rangeLabel}>TO</Text>
          <View style={styles.stepper}>
            <Pressable testID="payday-to-prev" onPress={() => setTo(addDays(to, -1))} style={styles.stepBtn}>
              <ChevronLeft size={16} color={colors.onSurface} />
            </Pressable>
            <Text style={styles.rangeDate}>{prettyDate(to)}</Text>
            <Pressable testID="payday-to-next" onPress={() => setTo(addDays(to, 1))} style={styles.stepBtn}>
              <ChevronRight size={16} color={colors.onSurface} />
            </Pressable>
          </View>
        </View>
      </View>

      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.xxl }} testID="payday-table">
        {loading && <ActivityIndicator color={colors.brand} style={{ marginTop: spacing.xl }} />}
        {!loading && report?.rows.length === 0 && <Text style={styles.empty}>No activity in this range.</Text>}
        {!loading &&
          report?.rows.map((r) => (
            <View key={r.driver_name} style={styles.card} testID={`payday-row-${r.driver_name}`}>
              <View style={styles.cardTop}>
                <Text style={styles.driver}>{r.driver_name}</Text>
                <Text style={styles.netOwed}>{money(r.net_owed)}</Text>
              </View>
              <View style={styles.metrics}>
                <Metric label="OWED" value={money(r.owed)} color={colors.orange} />
                <Metric label="TURNED IN" value={money(r.turned_in)} color={colors.cash} />
                <Metric label="EQUIP" value={money(r.equipment)} />
                <Metric label="DAMAGE" value={money(r.damages)} color={colors.unmarked} />
              </View>
              {(r.equipment > 0 || r.damages > 0) && (
                <Pressable testID={`payday-settle-${r.driver_name}`} onPress={() => settle(r.driver_name)} style={styles.settleBtn}>
                  <CheckCircle2 size={15} color={colors.cash} />
                  <Text style={styles.settleText}>SETTLE CHARGES</Text>
                </Pressable>
              )}
            </View>
          ))}
        {!loading && report && report.rows.length > 0 && (
          <View style={styles.totals}>
            <Text style={styles.totalsLabel}>TOTALS</Text>
            <View style={styles.metrics}>
              <Metric label="OWED" value={money(report.totals.owed)} light />
              <Metric label="TURNED IN" value={money(report.totals.turned_in)} light />
              <Metric label="EQUIP" value={money(report.totals.equipment)} light />
              <Metric label="NET OWED" value={money(report.totals.net_owed)} color={colors.brand} light />
            </View>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

function Metric({ label, value, color, light }: { label: string; value: string; color?: string; light?: boolean }) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={[styles.mLabel, light && { color: "rgba(255,255,255,0.6)" }]}>{label}</Text>
      <Text style={[styles.mValue, color ? { color } : light ? { color: colors.onSurface } : null]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  topbar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  h1: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 22 },
  exportBtn: { flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1, borderColor: colors.border, paddingHorizontal: spacing.md, height: 40 },
  exportText: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 12, letterSpacing: 1 },
  rangeRow: { flexDirection: "row", gap: spacing.sm, paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
  range: { flex: 1 },
  rangeLabel: { color: colors.faint, fontFamily: fonts.displayBold, fontSize: 10, letterSpacing: 1, marginBottom: 4 },
  stepper: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface2, height: 46 },
  stepBtn: { width: 34, height: 46, alignItems: "center", justifyContent: "center" },
  rangeDate: { flex: 1, textAlign: "center", color: colors.onSurface, fontFamily: fonts.mono, fontSize: 11 },
  empty: { color: colors.faint, textAlign: "center", marginTop: spacing.xl },
  card: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface2, padding: spacing.md, marginBottom: spacing.sm },
  cardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: spacing.sm },
  driver: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 16 },
  netOwed: { color: colors.onSurface, fontFamily: fonts.monoBold, fontSize: 18 },
  metrics: { flexDirection: "row", gap: spacing.sm },
  mLabel: { color: colors.faint, fontFamily: fonts.displayBold, fontSize: 9, letterSpacing: 0.5 },
  mValue: { color: colors.onSurface, fontFamily: fonts.mono, fontSize: 13, marginTop: 2 },
  settleBtn: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: spacing.md, alignSelf: "flex-start" },
  settleText: { color: colors.cash, fontFamily: fonts.displayBold, fontSize: 11, letterSpacing: 0.5 },
  totals: { backgroundColor: colors.surface3, borderWidth: 1, borderColor: colors.borderStrong, padding: spacing.md, marginTop: spacing.sm },
  totalsLabel: { color: colors.brand, fontFamily: fonts.displayBold, fontSize: 12, letterSpacing: 1, marginBottom: spacing.sm },
});
