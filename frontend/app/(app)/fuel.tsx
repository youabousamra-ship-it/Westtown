import { useCallback, useEffect, useState } from "react";
import { View, Text, StyleSheet, Pressable, TextInput, ActivityIndicator, ScrollView } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { Plus, Trash2, Fuel as FuelIcon, Droplet, AlertTriangle, Gauge } from "lucide-react-native";
import ScreenHeader from "@/src/components/ScreenHeader";
import { apiGet, mutate, errorMessage } from "@/src/lib/api";
import { useAuth } from "@/src/context/AuthContext";
import { useToast } from "@/src/context/ToastContext";
import { colors, fonts, spacing } from "@/src/theme";
import { money } from "@/src/lib/format";

const todayStr = () => new Date().toISOString().slice(0, 10);

export default function Fuel() {
  const { user } = useAuth();
  const owner = user?.role === "owner";
  const toast = useToast();
  const [summary, setSummary] = useState<any>(null);
  const [sources, setSources] = useState<any[]>([]);
  const [trucks, setTrucks] = useState<any[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<any>({ kind: "fill", truck_id: "", source: "On-site Tank", fuel_type: "diesel", gallons: "", odometer: "", cost: "", driver: "", notes: "" });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [s, src, tr, lg] = await Promise.all([
        apiGet("/fuel/summary"), apiGet("/fuel/sources"), apiGet("/trucks"), apiGet("/fuel"),
      ]);
      setSummary(s.data); setSources(src.data || []); setTrucks(tr.data || []); setLogs((lg.data || []).slice(0, 20));
    } catch (e) { toast.show(errorMessage(e), "error"); }
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  const set = (k: string, v: any) => setForm((f: any) => ({ ...f, [k]: v }));
  const num = (v: any) => parseFloat(v) || 0;

  const save = async () => {
    if (!(num(form.gallons) > 0)) { toast.show("Enter gallons", "error"); return; }
    const truck = trucks.find((t) => t.id === form.truck_id);
    try {
      await mutate("POST", "/fuel", {
        kind: form.kind, truck_id: form.kind === "fill" ? form.truck_id : "", truck_name: truck?.name || "",
        source: form.source, fuel_type: form.fuel_type, gallons: num(form.gallons),
        odometer: num(form.odometer), cost: num(form.cost), driver: form.driver, notes: form.notes, date: todayStr(),
      });
      toast.show("Fuel logged", "success");
      setForm({ kind: "fill", truck_id: "", source: "On-site Tank", fuel_type: "diesel", gallons: "", odometer: "", cost: "", driver: "", notes: "" });
      setShowForm(false); load();
    } catch (e) { toast.show(errorMessage(e), "error"); }
  };
  const del = async (id: string) => { await mutate("DELETE", `/fuel/${id}`); load(); };

  if (showForm) {
    const isDelivery = form.kind === "delivery";
    return (
      <View style={styles.root}>
        <ScreenHeader title="Log Fuel" />
        <KeyboardAwareScrollView bottomOffset={20} contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm, paddingBottom: 100 }}>
          <View style={styles.toggleRow}>
            <Pressable testID="fuel-kind-fill" onPress={() => set("kind", "fill")} style={[styles.toggle, !isDelivery && styles.toggleOn]}><Text style={[styles.toggleText, !isDelivery && styles.toggleTextOn]}>TRUCK FILL-UP</Text></Pressable>
            <Pressable testID="fuel-kind-delivery" onPress={() => set("kind", "delivery")} style={[styles.toggle, isDelivery && styles.toggleOn]}><Text style={[styles.toggleText, isDelivery && styles.toggleTextOn]}>TANK DELIVERY</Text></Pressable>
          </View>

          <Text style={styles.label}>SOURCE</Text>
          <View style={styles.pillRow}>
            {sources.map((s) => (
              <Pressable key={s.id} testID={`fuel-source-${s.name}`} onPress={() => { set("source", s.name); set("fuel_type", s.fuel_type === "both" ? form.fuel_type : s.fuel_type); }} style={[styles.pill, form.source === s.name && styles.pillOn]}>
                <Text style={[styles.pillText, form.source === s.name && styles.pillTextOn]}>{s.name}</Text>
              </Pressable>
            ))}
          </View>

          {!isDelivery && (
            <>
              <Text style={styles.label}>TRUCK</Text>
              <View style={styles.pillRow}>
                {trucks.map((t) => (
                  <Pressable key={t.id} testID={`fuel-truck-${t.name}`} onPress={() => set("truck_id", t.id)} style={[styles.pill, form.truck_id === t.id && styles.pillOn]}>
                    <Text style={[styles.pillText, form.truck_id === t.id && styles.pillTextOn]}>{t.name}</Text>
                  </Pressable>
                ))}
                {trucks.length === 0 && <Text style={styles.hint}>Add trucks in Fleet first.</Text>}
              </View>
            </>
          )}

          <View style={styles.row}>
            <View style={{ flex: 1 }}><Text style={styles.label}>GALLONS</Text>
              <TextInput style={[styles.input, { fontFamily: fonts.monoBold }]} keyboardType="decimal-pad" value={form.gallons} onChangeText={(v) => set("gallons", v)} placeholder="0" placeholderTextColor={colors.faint} testID="fuel-gallons" /></View>
            {!isDelivery && <View style={{ flex: 1 }}><Text style={styles.label}>ODOMETER</Text>
              <TextInput style={[styles.input, { fontFamily: fonts.monoBold }]} keyboardType="number-pad" value={form.odometer} onChangeText={(v) => set("odometer", v)} placeholder="mileage" placeholderTextColor={colors.faint} testID="fuel-odometer" /></View>}
          </View>
          <View style={styles.row}>
            <View style={{ flex: 1 }}><Text style={styles.label}>COST $ {isDelivery ? "" : "(if paid at station)"}</Text>
              <TextInput style={[styles.input, { fontFamily: fonts.monoBold }]} keyboardType="decimal-pad" value={form.cost} onChangeText={(v) => set("cost", v)} placeholder="0" placeholderTextColor={colors.faint} testID="fuel-cost" /></View>
            {!isDelivery && <View style={{ flex: 1 }}><Text style={styles.label}>DRIVER</Text>
              <TextInput style={styles.input} value={form.driver} onChangeText={(v) => set("driver", v)} placeholder="name" placeholderTextColor={colors.faint} testID="fuel-driver" /></View>}
          </View>
          <View style={{ flexDirection: "row", gap: spacing.sm, marginTop: spacing.md }}>
            <Pressable testID="fuel-cancel" onPress={() => setShowForm(false)} style={styles.cancelBtn}><Text style={styles.cancelText}>CANCEL</Text></Pressable>
            <Pressable testID="fuel-save-btn" onPress={save} style={styles.saveBtn}><Text style={styles.saveText}>SAVE</Text></Pressable>
          </View>
        </KeyboardAwareScrollView>
      </View>
    );
  }

  const tank = summary?.tank;
  return (
    <View style={styles.root}>
      <ScreenHeader title="Fuel" subtitle={summary ? `${summary.gallons_period || 0} gal · ${money(summary.cost_period)} logged` : ""} />
      <Pressable testID="fuel-add-btn" onPress={() => setShowForm(true)} style={styles.addBar}>
        <Plus size={18} color={colors.onBrand} /><Text style={styles.addBarText}>LOG FUEL</Text>
      </Pressable>
      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: 60 }} testID="fuel-content">
        {loading && <ActivityIndicator color={colors.brand} />}
        {tank && (
          <View style={[styles.tankCard, tank.low && { borderColor: colors.unmarked }]} testID="tank-card">
            <View style={styles.tankHead}>
              <Droplet size={18} color={tank.low ? colors.unmarked : colors.brand} />
              <Text style={styles.tankName}>{tank.name}</Text>
              {tank.low && <View style={styles.lowChip}><AlertTriangle size={11} color={colors.unmarked} /><Text style={styles.lowText}>LOW — REFILL</Text></View>}
            </View>
            <View style={styles.gaugeTrack}>
              <View style={[styles.gaugeFill, { width: `${Math.min(100, tank.pct)}%`, backgroundColor: tank.low ? colors.unmarked : colors.brand }]} />
            </View>
            <Text style={styles.tankLevel}>{tank.level} / {tank.capacity} gal ({tank.pct}%)</Text>
          </View>
        )}

        {summary?.anomalies?.length > 0 && (
          <View style={styles.anomBox} testID="fuel-anomalies">
            <View style={styles.anomHead}><AlertTriangle size={15} color={colors.unmarked} /><Text style={styles.anomTitle}>POSSIBLE FUEL ANOMALIES</Text></View>
            {summary.anomalies.map((a: any, i: number) => (
              <Text key={i} style={styles.anomText}>{a.truck_name} · {a.date}: {a.gallons} gal (avg {a.avg_fill})</Text>
            ))}
          </View>
        )}

        {summary?.trucks?.length > 0 && (
          <View style={styles.panel} testID="fuel-mpg-panel">
            <Text style={styles.panelTitle}>FUEL USE & MPG BY TRUCK</Text>
            {summary.trucks.map((t: any) => (
              <View key={t.truck_id} style={styles.mpgRow}>
                <FuelIcon size={14} color={colors.muted} />
                <Text style={styles.mpgName}>{t.truck_name || "Truck"}</Text>
                <View style={styles.mpgTag}><Gauge size={11} color={colors.brand} /><Text style={styles.mpgVal}>{t.mpg || "—"} mpg</Text></View>
                <Text style={styles.mpgGal}>{t.gallons} gal</Text>
              </View>
            ))}
          </View>
        )}

        <View style={styles.panel}>
          <Text style={styles.panelTitle}>RECENT ENTRIES</Text>
          {logs.length === 0 && <Text style={styles.hint}>No fuel logged yet.</Text>}
          {logs.map((l) => (
            <View key={l.id} style={styles.logRow} testID={`fuel-log-${l.id}`}>
              <View style={{ flex: 1 }}>
                <Text style={styles.logMain}>{l.kind === "delivery" ? "Tank delivery" : (l.truck_name || "Truck fill")} · {l.gallons} gal</Text>
                <Text style={styles.logSub}>{l.date} · {l.source}{l.driver ? ` · ${l.driver}` : ""}</Text>
              </View>
              {l.cost > 0 && <Text style={styles.logCost}>{money(l.cost)}</Text>}
              {owner && <Pressable testID={`fuel-del-${l.id}`} onPress={() => del(l.id)} style={{ paddingLeft: spacing.sm }}><Trash2 size={14} color={colors.faint} /></Pressable>}
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  addBar: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, backgroundColor: colors.brand, height: 52, marginHorizontal: spacing.lg },
  addBarText: { color: colors.onBrand, fontFamily: fonts.displayBold, fontSize: 14, letterSpacing: 1 },
  tankCard: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface2, padding: spacing.md },
  tankHead: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  tankName: { flex: 1, color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 15 },
  lowChip: { flexDirection: "row", alignItems: "center", gap: 4, borderWidth: 1, borderColor: colors.unmarked, paddingHorizontal: spacing.sm, paddingVertical: 3 },
  lowText: { color: colors.unmarked, fontFamily: fonts.displayBold, fontSize: 9 },
  gaugeTrack: { height: 16, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, marginTop: spacing.md },
  gaugeFill: { height: "100%" },
  tankLevel: { color: colors.muted, fontFamily: fonts.mono, fontSize: 12, marginTop: 6 },
  anomBox: { borderWidth: 1, borderColor: colors.unmarked, padding: spacing.md, gap: 4 },
  anomHead: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 4 },
  anomTitle: { color: colors.unmarked, fontFamily: fonts.displayBold, fontSize: 11, letterSpacing: 0.5 },
  anomText: { color: colors.onSurface2, fontSize: 12 },
  panel: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface2, padding: spacing.md },
  panelTitle: { color: colors.brand, fontFamily: fonts.displayBold, fontSize: 12, letterSpacing: 1, marginBottom: spacing.md },
  mpgRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingVertical: 6 },
  mpgName: { flex: 1, color: colors.onSurface, fontSize: 14 },
  mpgTag: { flexDirection: "row", alignItems: "center", gap: 4, borderWidth: 1, borderColor: colors.border, paddingHorizontal: spacing.sm, paddingVertical: 3 },
  mpgVal: { color: colors.brand, fontFamily: fonts.monoBold, fontSize: 11 },
  mpgGal: { color: colors.muted, fontFamily: fonts.mono, fontSize: 12, minWidth: 60, textAlign: "right" },
  logRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, borderTopWidth: 1, borderTopColor: colors.divider, paddingVertical: spacing.sm },
  logMain: { color: colors.onSurface2, fontSize: 13 },
  logSub: { color: colors.faint, fontFamily: fonts.mono, fontSize: 10, marginTop: 2 },
  logCost: { color: colors.onSurface, fontFamily: fonts.monoBold, fontSize: 13 },
  hint: { color: colors.faint, fontSize: 12 },
  label: { color: colors.faint, fontFamily: fonts.displayBold, fontSize: 10, letterSpacing: 1, marginBottom: 4, marginTop: 4 },
  row: { flexDirection: "row", gap: spacing.sm },
  input: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, color: colors.onSurface, fontSize: 15, paddingHorizontal: spacing.md, height: 46 },
  toggleRow: { flexDirection: "row", borderWidth: 1, borderColor: colors.border },
  toggle: { flex: 1, height: 48, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface2 },
  toggleOn: { backgroundColor: colors.brand },
  toggleText: { color: colors.muted, fontFamily: fonts.displayBold, fontSize: 12 },
  toggleTextOn: { color: colors.onBrand },
  pillRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  pill: { borderWidth: 1, borderColor: colors.border, paddingHorizontal: spacing.md, paddingVertical: 8 },
  pillOn: { backgroundColor: colors.brand, borderColor: colors.brand },
  pillText: { color: colors.muted, fontFamily: fonts.displayBold, fontSize: 12 },
  pillTextOn: { color: colors.onBrand },
  cancelBtn: { flex: 1, borderWidth: 1, borderColor: colors.border, height: 54, alignItems: "center", justifyContent: "center" },
  cancelText: { color: colors.muted, fontFamily: fonts.displayBold, fontSize: 14 },
  saveBtn: { flex: 2, backgroundColor: colors.brand, height: 54, alignItems: "center", justifyContent: "center" },
  saveText: { color: colors.onBrand, fontFamily: fonts.displayBold, fontSize: 14, letterSpacing: 1 },
});
