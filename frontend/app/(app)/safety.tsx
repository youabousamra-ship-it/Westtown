import { useCallback, useEffect, useState } from "react";
import { View, Text, StyleSheet, Pressable, TextInput, ActivityIndicator } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { Check, X, ShieldCheck, Plus, Trash2 } from "lucide-react-native";
import ScreenHeader from "@/src/components/ScreenHeader";
import { apiGet, mutate, errorMessage } from "@/src/lib/api";
import { useAuth } from "@/src/context/AuthContext";
import { useToast } from "@/src/context/ToastContext";
import { colors, fonts, spacing } from "@/src/theme";

const todayStr = () => new Date().toISOString().slice(0, 10);

export default function Safety() {
  const { user } = useAuth();
  const owner = user?.role === "owner";
  const toast = useToast();
  const [items, setItems] = useState<string[]>([]);
  const [rows, setRows] = useState<any[]>([]);
  const [trucks, setTrucks] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [truckId, setTruckId] = useState("");
  const [driver, setDriver] = useState("");
  const [notes, setNotes] = useState("");
  const [checks, setChecks] = useState<Record<string, boolean>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [insp, tr] = await Promise.all([apiGet("/inspections"), apiGet("/trucks")]);
      setItems(insp.data?.items || []);
      setRows(insp.data?.rows || []);
      setTrucks(tr.data || []);
    } catch (e) { toast.show(errorMessage(e), "error"); }
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  const startForm = () => {
    const init: Record<string, boolean> = {};
    items.forEach((i) => (init[i] = true));
    setChecks(init); setTruckId(""); setDriver(""); setNotes(""); setShowForm(true);
  };
  const save = async () => {
    const truck = trucks.find((t) => t.id === truckId);
    try {
      await mutate("POST", "/inspections", {
        truck_id: truckId, truck_name: truck?.name || "", driver_name: driver,
        date: todayStr(), items: checks, notes,
      });
      toast.show("Inspection logged", "success");
      setShowForm(false); load();
    } catch (e) { toast.show(errorMessage(e), "error"); }
  };
  const del = async (id: string) => { await mutate("DELETE", `/inspections/${id}`); load(); };

  if (showForm) {
    return (
      <View style={styles.root}>
        <ScreenHeader title="Truck Inspection" subtitle={todayStr()} />
        <KeyboardAwareScrollView bottomOffset={20} contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm, paddingBottom: 100 }}>
          <Text style={styles.label}>TRUCK</Text>
          <View style={styles.pillRow}>
            {trucks.map((t) => (
              <Pressable key={t.id} testID={`insp-truck-${t.name}`} onPress={() => setTruckId(t.id)} style={[styles.pill, truckId === t.id && styles.pillOn]}>
                <Text style={[styles.pillText, truckId === t.id && styles.pillTextOn]}>{t.name}</Text>
              </Pressable>
            ))}
            {trucks.length === 0 && <Text style={styles.hint}>Add trucks in Fleet first.</Text>}
          </View>
          <Text style={styles.label}>DRIVER</Text>
          <TextInput style={styles.input} value={driver} onChangeText={setDriver} placeholder="Driver name" placeholderTextColor={colors.faint} testID="insp-driver" />
          <Text style={styles.label}>CHECKLIST — tap to mark FAIL</Text>
          {items.map((it) => {
            const ok = checks[it];
            return (
              <Pressable key={it} testID={`insp-item-${it}`} onPress={() => setChecks((c) => ({ ...c, [it]: !c[it] }))} style={[styles.checkRow, !ok && styles.checkFail]}>
                <View style={[styles.checkBox, ok ? styles.boxOk : styles.boxFail]}>{ok ? <Check size={16} color={colors.onBrand} /> : <X size={16} color={colors.onSurface} />}</View>
                <Text style={styles.checkText}>{it}</Text>
                <Text style={[styles.checkStatus, { color: ok ? colors.cash : colors.unmarked }]}>{ok ? "PASS" : "FAIL"}</Text>
              </Pressable>
            );
          })}
          <Text style={styles.label}>NOTES</Text>
          <TextInput style={[styles.input, { height: 80, textAlignVertical: "top", paddingTop: spacing.sm }]} multiline value={notes} onChangeText={setNotes} placeholder="Anything to flag" placeholderTextColor={colors.faint} testID="insp-notes" />
          <View style={{ flexDirection: "row", gap: spacing.sm, marginTop: spacing.md }}>
            <Pressable testID="insp-cancel" onPress={() => setShowForm(false)} style={styles.cancelBtn}><Text style={styles.cancelText}>CANCEL</Text></Pressable>
            <Pressable testID="insp-save-btn" onPress={save} style={styles.saveBtn}><Text style={styles.saveText}>SUBMIT</Text></Pressable>
          </View>
        </KeyboardAwareScrollView>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <ScreenHeader title="Safety & Compliance" subtitle="Daily truck inspections" />
      <Pressable testID="insp-add-btn" onPress={startForm} style={styles.addBar}>
        <Plus size={18} color={colors.onBrand} /><Text style={styles.addBarText}>NEW INSPECTION</Text>
      </Pressable>
      <KeyboardAwareScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm, paddingBottom: 60 }} testID="safety-list">
        {loading && <ActivityIndicator color={colors.brand} />}
        {!loading && rows.length === 0 && <Text style={styles.hint}>No inspections logged yet.</Text>}
        {rows.map((r) => (
          <View key={r.id} style={styles.card} testID={`insp-row-${r.id}`}>
            <View style={styles.cardTop}>
              <View style={[styles.statusIcon, { borderColor: r.passed ? colors.cash : colors.unmarked }]}>
                <ShieldCheck size={20} color={r.passed ? colors.cash : colors.unmarked} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{r.truck_name || "Truck"} · {r.passed ? "PASSED" : "FAILED"}</Text>
                <Text style={styles.meta}>{r.date}{r.driver_name ? ` · ${r.driver_name}` : ""} · by {r.created_by}</Text>
                {!r.passed && r.failed_items?.length ? <Text style={styles.fail}>Failed: {r.failed_items.join(", ")}</Text> : null}
                {r.notes ? <Text style={styles.notes}>{r.notes}</Text> : null}
              </View>
              {owner && <Pressable testID={`insp-del-${r.id}`} onPress={() => del(r.id)} style={styles.icon}><Trash2 size={16} color={colors.faint} /></Pressable>}
            </View>
          </View>
        ))}
      </KeyboardAwareScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  addBar: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, backgroundColor: colors.brand, height: 52, marginHorizontal: spacing.lg },
  addBarText: { color: colors.onBrand, fontFamily: fonts.displayBold, fontSize: 14, letterSpacing: 1 },
  card: { backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border, padding: spacing.md },
  cardTop: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm },
  statusIcon: { height: 40, width: 40, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  name: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 15 },
  meta: { color: colors.muted, fontSize: 12, marginTop: 2 },
  fail: { color: colors.unmarked, fontSize: 12, marginTop: 4 },
  notes: { color: colors.onSurface2, fontSize: 12, marginTop: 4 },
  icon: { height: 36, width: 36, alignItems: "center", justifyContent: "center" },
  label: { color: colors.faint, fontFamily: fonts.displayBold, fontSize: 10, letterSpacing: 1, marginBottom: 4, marginTop: 6 },
  hint: { color: colors.faint, fontSize: 12, textAlign: "center", marginTop: spacing.lg },
  pillRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  pill: { borderWidth: 1, borderColor: colors.border, paddingHorizontal: spacing.md, paddingVertical: 8 },
  pillOn: { backgroundColor: colors.brand, borderColor: colors.brand },
  pillText: { color: colors.muted, fontFamily: fonts.displayBold, fontSize: 12 },
  pillTextOn: { color: colors.onBrand },
  input: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, color: colors.onSurface, fontSize: 15, paddingHorizontal: spacing.md, height: 46 },
  checkRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface2, paddingHorizontal: spacing.md, height: 52 },
  checkFail: { borderColor: colors.unmarked },
  checkBox: { height: 28, width: 28, alignItems: "center", justifyContent: "center", borderWidth: 1 },
  boxOk: { backgroundColor: colors.cash, borderColor: colors.cash },
  boxFail: { backgroundColor: colors.unmarkedBg, borderColor: colors.unmarked },
  checkText: { flex: 1, color: colors.onSurface, fontSize: 14 },
  checkStatus: { fontFamily: fonts.displayBold, fontSize: 11 },
  cancelBtn: { flex: 1, borderWidth: 1, borderColor: colors.border, height: 54, alignItems: "center", justifyContent: "center" },
  cancelText: { color: colors.muted, fontFamily: fonts.displayBold, fontSize: 14 },
  saveBtn: { flex: 2, backgroundColor: colors.brand, height: 54, alignItems: "center", justifyContent: "center" },
  saveText: { color: colors.onBrand, fontFamily: fonts.displayBold, fontSize: 14, letterSpacing: 1 },
});
