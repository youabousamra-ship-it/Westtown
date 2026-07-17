import { useCallback, useEffect, useState } from "react";
import { View, Text, StyleSheet, Pressable, TextInput, ActivityIndicator } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { Plus, Trash2, Pencil, X } from "lucide-react-native";
import ScreenHeader from "@/src/components/ScreenHeader";
import { apiGet, mutate, errorMessage } from "@/src/lib/api";
import { useAuth } from "@/src/context/AuthContext";
import { useToast } from "@/src/context/ToastContext";
import { colors, fonts, spacing } from "@/src/theme";
import { money } from "@/src/lib/format";

const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const SHIFT_CYCLE = ["", "day", "evening", "night", "off"];
const BLANK = {
  name: "", phone: "", address: "", drivers_license: "", license_expiry: "", dot_card: "",
  dot_expiry: "", hire_date: "", skill_level: "", wage_per_hour: "", emergency_contact: "",
  notes: "", schedule: {} as Record<string, string>,
};

export default function Employees() {
  const { user } = useAuth();
  const owner = user?.role === "owner";
  const toast = useToast();
  const [list, setList] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState<any>({ ...BLANK });
  const [showForm, setShowForm] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try { const r = await apiGet("/employees"); setList(r.data || []); }
    catch (e) { toast.show(errorMessage(e), "error"); }
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  const set = (k: string, v: any) => setForm((f: any) => ({ ...f, [k]: v }));
  const cycleDay = (d: string) => {
    const cur = form.schedule[d] || "";
    const nxt = SHIFT_CYCLE[(SHIFT_CYCLE.indexOf(cur) + 1) % SHIFT_CYCLE.length];
    set("schedule", { ...form.schedule, [d]: nxt });
  };
  const startEdit = (e: any) => {
    setEditId(e.id);
    setForm({ ...BLANK, ...e, wage_per_hour: e.wage_per_hour != null ? String(e.wage_per_hour) : "", schedule: e.schedule || {} });
    setShowForm(true);
  };
  const startNew = () => { setEditId(null); setForm({ ...BLANK }); setShowForm(true); };

  const save = async () => {
    if (!form.name.trim()) { toast.show("Name required", "error"); return; }
    const body = { ...form, wage_per_hour: parseFloat(form.wage_per_hour) || 0 };
    try {
      const r = editId ? await mutate("PATCH", `/employees/${editId}`, body) : await mutate("POST", "/employees", body);
      toast.show(r.queued ? "Saved offline" : "Saved", r.queued ? "info" : "success");
      setShowForm(false); load();
    } catch (e) { toast.show(errorMessage(e), "error"); }
  };
  const del = async (id: string) => { await mutate("DELETE", `/employees/${id}`); load(); };

  const F = (label: string, key: string, opts: any = {}) => (
    <View style={{ flex: opts.flex || 1 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput style={styles.input} value={String(form[key] ?? "")} onChangeText={(v) => set(key, v)}
        placeholder={opts.ph || ""} placeholderTextColor={colors.faint} keyboardType={opts.kb} testID={`emp-${key}`} />
    </View>
  );

  return (
    <View style={styles.root}>
      <ScreenHeader title="Employees" subtitle={`${list.length} on roster`} />
      {!showForm ? (
        <>
          <Pressable testID="emp-add-btn" onPress={startNew} style={styles.addBar}>
            <Plus size={18} color={colors.onBrand} /><Text style={styles.addBarText}>ADD EMPLOYEE / DRIVER</Text>
          </Pressable>
          <KeyboardAwareScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm, paddingBottom: 60 }} testID="employees-list">
            {loading && <ActivityIndicator color={colors.brand} />}
            {list.map((e) => (
              <View key={e.id} style={styles.card} testID={`emp-row-${e.name}`}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>{e.name}</Text>
                  <Text style={styles.meta}>{e.phone || "no phone"}{e.skill_level ? ` · ${e.skill_level}` : ""}</Text>
                  {owner && e.wage_per_hour ? <Text style={styles.wage}>{money(e.wage_per_hour)}/hr</Text> : null}
                </View>
                {e.balance > 0 ? <Text style={styles.owes}>owes {money(e.balance)}</Text> : null}
                <Pressable testID={`emp-edit-${e.name}`} onPress={() => startEdit(e)} style={styles.icon}><Pencil size={16} color={colors.muted} /></Pressable>
                {owner && <Pressable testID={`emp-del-${e.name}`} onPress={() => del(e.id)} style={styles.icon}><Trash2 size={16} color={colors.faint} /></Pressable>}
              </View>
            ))}
          </KeyboardAwareScrollView>
        </>
      ) : (
        <KeyboardAwareScrollView bottomOffset={20} contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm, paddingBottom: 100 }}>
          <View style={styles.formHead}>
            <Text style={styles.formTitle}>{editId ? "Edit" : "New"} employee</Text>
            <Pressable testID="emp-cancel" onPress={() => setShowForm(false)}><X size={22} color={colors.onSurface} /></Pressable>
          </View>
          {F("NAME", "name")}
          <View style={styles.row}>{F("PHONE", "phone", { kb: "phone-pad" })}{owner ? F("WAGE $/HR", "wage_per_hour", { kb: "decimal-pad" }) : <View style={{ flex: 1 }} />}</View>
          {F("ADDRESS", "address")}
          <View style={styles.row}>{F("DRIVER LICENSE #", "drivers_license")}{F("LIC. EXPIRY", "license_expiry", { ph: "YYYY-MM-DD" })}</View>
          <View style={styles.row}>{F("DOT CARD #", "dot_card")}{F("DOT EXPIRY", "dot_expiry", { ph: "YYYY-MM-DD" })}</View>
          <View style={styles.row}>{F("HIRE DATE", "hire_date", { ph: "YYYY-MM-DD" })}{F("SKILL LEVEL", "skill_level", { ph: "e.g. Senior" })}</View>
          {F("EMERGENCY CONTACT", "emergency_contact")}
          <Text style={styles.label}>SET WEEKLY SCHEDULE (tap to cycle)</Text>
          <View style={styles.sched}>
            {DAYS.map((d) => {
              const v = form.schedule[d] || "";
              return (
                <Pressable key={d} testID={`sched-${d}`} onPress={() => cycleDay(d)} style={[styles.dayBox, v && v !== "off" && styles.dayOn, v === "off" && styles.dayOff]}>
                  <Text style={styles.dayName}>{d.toUpperCase()}</Text>
                  <Text style={[styles.dayVal, v && v !== "off" && { color: colors.onBrand }]}>{v ? (v === "off" ? "OFF" : v[0].toUpperCase()) : "–"}</Text>
                </Pressable>
              );
            })}
          </View>
          {F("NOTES", "notes")}
          <Pressable testID="emp-save-btn" onPress={save} style={styles.saveBtn}><Text style={styles.saveText}>SAVE EMPLOYEE</Text></Pressable>
        </KeyboardAwareScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  addBar: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, backgroundColor: colors.brand, height: 52, marginHorizontal: spacing.lg },
  addBarText: { color: colors.onBrand, fontFamily: fonts.displayBold, fontSize: 14, letterSpacing: 1 },
  card: { flexDirection: "row", alignItems: "center", gap: spacing.sm, backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border, padding: spacing.md },
  name: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 15 },
  meta: { color: colors.faint, fontFamily: fonts.mono, fontSize: 11, marginTop: 2 },
  wage: { color: colors.cash, fontFamily: fonts.monoBold, fontSize: 12, marginTop: 2 },
  owes: { color: colors.orange, fontFamily: fonts.monoBold, fontSize: 12 },
  icon: { height: 36, width: 36, alignItems: "center", justifyContent: "center" },
  formHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  formTitle: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 18 },
  label: { color: colors.faint, fontFamily: fonts.displayBold, fontSize: 10, letterSpacing: 1, marginBottom: 4, marginTop: 4 },
  input: { backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border, color: colors.onSurface, fontSize: 15, paddingHorizontal: spacing.md, height: 48 },
  row: { flexDirection: "row", gap: spacing.sm },
  sched: { flexDirection: "row", gap: 4 },
  dayBox: { flex: 1, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface2, alignItems: "center", paddingVertical: spacing.sm },
  dayOn: { backgroundColor: colors.brand, borderColor: colors.brand },
  dayOff: { backgroundColor: colors.surface3 },
  dayName: { color: colors.faint, fontFamily: fonts.displayBold, fontSize: 8 },
  dayVal: { color: colors.onSurface, fontFamily: fonts.monoBold, fontSize: 13, marginTop: 2 },
  saveBtn: { backgroundColor: colors.brand, height: 54, alignItems: "center", justifyContent: "center", marginTop: spacing.md },
  saveText: { color: colors.onBrand, fontFamily: fonts.displayBold, fontSize: 15, letterSpacing: 1 },
});
