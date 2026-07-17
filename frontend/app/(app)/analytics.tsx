import { useCallback, useEffect, useState } from "react";
import { View, Text, StyleSheet, Pressable, ScrollView, ActivityIndicator, TextInput } from "react-native";
import { ChevronLeft, ChevronRight, TrendingUp, TrendingDown, Activity, AlertTriangle } from "lucide-react-native";
import { useRouter } from "expo-router";
import ScreenHeader from "@/src/components/ScreenHeader";
import { apiGet, errorMessage } from "@/src/lib/api";
import { useAuth } from "@/src/context/AuthContext";
import { useToast } from "@/src/context/ToastContext";
import { todayStr, addDays } from "@/src/lib/shifts";
import { colors, fonts, spacing } from "@/src/theme";
import { money } from "@/src/lib/format";

const PERIODS = [
  { key: "day", label: "Day", step: 1 },
  { key: "week", label: "Week", step: 7 },
  { key: "month", label: "Month", step: 30 },
  { key: "year", label: "Year", step: 365 },
  { key: "custom", label: "Custom", step: 0 },
];

export default function Analytics() {
  const { user } = useAuth();
  const toast = useToast();
  const router = useRouter();
  const [period, setPeriod] = useState("week");
  const [anchor, setAnchor] = useState(todayStr());
  const [cFrom, setCFrom] = useState(addDays(todayStr(), -30));
  const [cTo, setCTo] = useState(todayStr());
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const owner = user?.role === "owner";

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = period === "custom"
        ? { period, date_from: cFrom, date_to: cTo }
        : { period, date: anchor };
      const r = await apiGet("/analytics", params);
      setData(r.data);
    } catch (e) {
      toast.show(errorMessage(e), "error");
    }
    setLoading(false);
  }, [period, anchor, cFrom, cTo]);

  useEffect(() => { load(); }, [load]);

  const step = PERIODS.find((p) => p.key === period)!.step;
  const maxSales = Math.max(1, ...(data?.series || []).map((s: any) => s.sales));
  const verdictColor = data?.busy?.verdict === "busy" ? colors.cash : data?.busy?.verdict === "slow" ? colors.unmarked : colors.card;
  const VIcon = data?.busy?.verdict === "busy" ? TrendingUp : data?.busy?.verdict === "slow" ? TrendingDown : Activity;

  return (
    <View style={styles.root}>
      <ScreenHeader title="Analytics" subtitle={data ? `${data.from} → ${data.to}` : ""} />
      <View style={styles.chips}>
        {PERIODS.map((p) => (
          <Pressable key={p.key} testID={`period-${p.key}`} onPress={() => setPeriod(p.key)} style={[styles.chip, period === p.key && styles.chipOn]}>
            <Text style={[styles.chipText, period === p.key && styles.chipTextOn]}>{p.label}</Text>
          </Pressable>
        ))}
      </View>
      {period === "custom" ? (
        <View style={styles.customRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.customLabel}>FROM</Text>
            <TextInput style={styles.customInput} value={cFrom} onChangeText={setCFrom} placeholder="YYYY-MM-DD" placeholderTextColor={colors.faint} testID="custom-from" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.customLabel}>TO</Text>
            <TextInput style={styles.customInput} value={cTo} onChangeText={setCTo} placeholder="YYYY-MM-DD" placeholderTextColor={colors.faint} testID="custom-to" />
          </View>
          <Pressable testID="custom-apply" onPress={load} style={styles.applyBtn}><Text style={styles.applyText}>APPLY</Text></Pressable>
        </View>
      ) : (
        <View style={styles.nav}>
          <Pressable testID="analytics-prev" onPress={() => setAnchor(addDays(anchor, -step))} style={styles.navBtn}><ChevronLeft size={18} color={colors.onSurface} /></Pressable>
          <Pressable testID="analytics-today" onPress={() => setAnchor(todayStr())}><Text style={styles.navToday}>TODAY</Text></Pressable>
          <Pressable testID="analytics-next" onPress={() => setAnchor(addDays(anchor, step))} style={styles.navBtn}><ChevronRight size={18} color={colors.onSurface} /></Pressable>
        </View>
      )}

      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: 60, gap: spacing.md }} testID="analytics-content">
        {loading && <ActivityIndicator color={colors.brand} />}
        {data && (
          <>
            {data.busy && (
              <View style={[styles.banner, { borderColor: verdictColor }]} testID="busy-banner">
                <VIcon size={18} color={verdictColor} />
                <Text style={styles.bannerText}>{data.busy.message}</Text>
              </View>
            )}
            {data.fleet_attention > 0 && (
              <Pressable testID="fleet-attention" onPress={() => router.push("/(app)/fleet")} style={[styles.banner, { borderColor: colors.unmarked }]}>
                <AlertTriangle size={18} color={colors.unmarked} />
                <Text style={styles.bannerText}>{data.fleet_attention} truck{data.fleet_attention > 1 ? "s" : ""} need attention (service / expiring docs)</Text>
                <ChevronRight size={16} color={colors.faint} />
              </Pressable>
            )}
            <View style={styles.grid}>
              <Stat label="TOTAL SALES" value={money(data.totals.total_sales)} big />
              <Stat label="CALLS" value={String(data.totals.calls)} />
              <Stat label="AVG TICKET" value={money(data.totals.avg_ticket)} />
              <Stat label="UNTURNED CASH" value={money(data.totals.unpaid_total)} color={data.totals.unpaid_total > 0 ? colors.unmarked : undefined} />
              <Stat label="BATTERY" value={money(data.totals.battery_total)} />
            </View>

            <View style={styles.panel}>
              <Text style={styles.panelTitle}>SALES TREND</Text>
              <View style={styles.chart}>
                {data.series.map((s: any, i: number) => (
                  <View key={i} style={styles.barCol}>
                    <View style={styles.barTrack}>
                      <View style={[styles.bar, { height: `${Math.round((s.sales / maxSales) * 100)}%` }]} />
                    </View>
                    <Text style={styles.barLabel} numberOfLines={1}>{s.label}</Text>
                  </View>
                ))}
              </View>
            </View>

            {(data.totals.tax_collected > 0 || data.totals.addons_total > 0 || data.totals.card_fee_total > 0) && (
              <View style={styles.panel} testID="tax-fees-panel">
                <Text style={styles.panelTitle}>TAX &amp; FEES</Text>
                <Row label="Sales tax collected" value={money(data.totals.tax_collected)} />
                <Row label="Add-on charges" value={money(data.totals.addons_total)} />
                {data.totals.deadhead_total > 0 && <Row label="— incl. deadhead" value={money(data.totals.deadhead_total)} />}
                <Row label="Card processing fees" value={money(data.totals.card_fee_total)} />
              </View>
            )}

            {owner && data.pnl && (
              <View style={styles.panel} testID="pnl-panel">
                <Text style={styles.panelTitle}>PROFIT &amp; LOSS</Text>
                <Row label="Sales" value={money(data.pnl.sales)} color={colors.cash} />
                <Row label="Payroll" value={`− ${money(data.pnl.payroll_total)}`} />
                <Row label="Cash payouts" value={`− ${money(data.pnl.payouts_total)}`} />
                {data.pnl.expenses_by_category.map((c: any) => (
                  <Row key={c.category} label={c.category.replace(/_/g, " ")} value={`− ${money(c.total)}`} />
                ))}
                <View style={styles.divider} />
                <Row label="Total expenses" value={`− ${money(data.pnl.expenses_total)}`} bold />
                <Row label="NET PROFIT" value={money(data.pnl.net_profit)} bold color={data.pnl.net_profit >= 0 ? colors.cash : colors.unmarked} />
                <View style={styles.divider} />
                <Row label="Profit margin" value={`${data.pnl.profit_margin}%`} color={data.pnl.profit_margin >= 0 ? colors.cash : colors.unmarked} />
                <Row label="Cost / call" value={money(data.pnl.cost_per_call)} />
                <Row label="Profit / call" value={money(data.pnl.profit_per_call)} color={data.pnl.profit_per_call >= 0 ? colors.cash : colors.unmarked} />
              </View>
            )}

            {data.by_driver && data.by_driver.length > 0 && (
              <View style={styles.panel} testID="by-driver-panel">
                <Text style={styles.panelTitle}>REVENUE BY DRIVER</Text>
                {data.by_driver.map((d: any) => (
                  <Row key={d.driver_name} label={`${d.driver_name} · ${d.calls} call${d.calls === 1 ? "" : "s"}`} value={money(d.sales)} />
                ))}
              </View>
            )}

            {data.by_service && data.by_service.length > 0 && (
              <View style={styles.panel} testID="by-service-panel">
                <Text style={styles.panelTitle}>REVENUE BY CALL TYPE</Text>
                {data.by_service.map((s: any) => (
                  <Row key={s.service} label={s.service} value={money(s.total)} />
                ))}
              </View>
            )}

            {data.by_provider.length > 0 && (
              <View style={styles.panel}>
                <Text style={styles.panelTitle}>TOP SOURCES</Text>
                {data.by_provider.map((p: any) => (
                  <Row key={p.provider} label={p.provider} value={money(p.total)} />
                ))}
              </View>
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}

function Stat({ label, value, big, color }: any) {
  return (
    <View style={[styles.stat, big && { width: "100%" }]}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={[styles.statValue, big && { fontSize: 26 }, color ? { color } : null]}>{value}</Text>
    </View>
  );
}
function Row({ label, value, color, bold }: any) {
  return (
    <View style={styles.pnlRow}>
      <Text style={[styles.pnlLabel, bold && { color: colors.onSurface, fontFamily: fonts.displayBold }]}>{label}</Text>
      <Text style={[styles.pnlVal, color ? { color } : null, bold && { fontFamily: fonts.monoBold }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  chips: { flexDirection: "row", gap: spacing.sm, paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  chip: { flex: 1, height: 40, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface2 },
  chipOn: { backgroundColor: colors.brand, borderColor: colors.brand },
  chipText: { color: colors.muted, fontFamily: fonts.displayBold, fontSize: 12 },
  chipTextOn: { color: colors.onBrand },
  nav: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  navBtn: { height: 40, width: 44, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  navToday: { color: colors.brand, fontFamily: fonts.displayBold, fontSize: 12, letterSpacing: 1 },
  customRow: { flexDirection: "row", alignItems: "flex-end", gap: spacing.sm, paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  customLabel: { color: colors.faint, fontFamily: fonts.displayBold, fontSize: 9, letterSpacing: 1, marginBottom: 4 },
  customInput: { backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border, color: colors.onSurface, fontFamily: fonts.mono, fontSize: 13, paddingHorizontal: spacing.sm, height: 42 },
  applyBtn: { backgroundColor: colors.brand, height: 42, paddingHorizontal: spacing.md, alignItems: "center", justifyContent: "center" },
  applyText: { color: colors.onBrand, fontFamily: fonts.displayBold, fontSize: 12, letterSpacing: 1 },
  banner: { flexDirection: "row", alignItems: "center", gap: spacing.sm, borderWidth: 1, backgroundColor: colors.surface2, padding: spacing.md },
  bannerText: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 13, flex: 1 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  stat: { width: "48%", borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface2, padding: spacing.md },
  statLabel: { color: colors.faint, fontFamily: fonts.displayBold, fontSize: 10, letterSpacing: 0.8 },
  statValue: { color: colors.onSurface, fontFamily: fonts.monoBold, fontSize: 18, marginTop: 4 },
  panel: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface2, padding: spacing.md },
  panelTitle: { color: colors.brand, fontFamily: fonts.displayBold, fontSize: 12, letterSpacing: 1, marginBottom: spacing.md },
  chart: { flexDirection: "row", alignItems: "flex-end", gap: 4, height: 140 },
  barCol: { flex: 1, alignItems: "center", gap: 4 },
  barTrack: { flex: 1, width: "70%", justifyContent: "flex-end", backgroundColor: colors.surface },
  bar: { width: "100%", backgroundColor: colors.brand, minHeight: 2 },
  barLabel: { color: colors.faint, fontFamily: fonts.mono, fontSize: 8 },
  pnlRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 6 },
  pnlLabel: { color: colors.muted, fontSize: 13, textTransform: "capitalize" },
  pnlVal: { color: colors.onSurface2, fontFamily: fonts.mono, fontSize: 13 },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: spacing.sm },
});
