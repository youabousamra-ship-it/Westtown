import { useCallback, useEffect, useState } from "react";
import { View, Text, StyleSheet, Pressable, TextInput, ActivityIndicator } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { Plus, Trash2, Pencil, X, Truck as TruckIcon, Camera, AlertTriangle } from "lucide-react-native";
import ScreenHeader from "@/src/components/ScreenHeader";
import { apiGet, mutate, errorMessage } from "@/src/lib/api";
import { useAuth } from "@/src/context/AuthContext";
import { useToast } from "@/src/context/ToastContext";
import { colors, fonts, spacing } from "@/src/theme";
import { money } from "@/src/lib/format";

const CATS = ["diesel", "tires", "oil", "transmission_fluid", "def_fluid", "uniforms", "rent",
  "truck_payment", "dot_registration", "tags", "parts", "repair", "insurance", "supplies", "other"];
const BLANK = { name: "", vin: "", year: "", make: "", model: "", plate: "", mileage: "",
  oil_change_due_mileage: "", oil_change_due_date: "", paid_off: true, lender: "", monthly_payment: "", payoff_balance: "" };

export default function Fleet() {
  const { user } = useAuth();
  const owner = user?.role === "owner";
  const toast = useToast();
  const [trucks, setTrucks] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState<any>({ ...BLANK });
  const [expanded, setExpanded] = useState<string | null>(null);
  const [expenses, setExpenses] = useState<any[]>([]);
  const [exp, setExp] = useState<any>({ category: "diesel", amount: "", description: "", invoice_base64: "" });

  const load = useCallback(async () => {
    setLoading(true);
    try { const r = await apiGet("/trucks"); setTrucks(r.data || []); }
    catch (e) { toast.show(errorMessage(e), "error"); }
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  const set = (k: string, v: any) => setForm((f: any) => ({ ...f, [k]: v }));
  const num = (v: any) => parseFloat(v) || 0;

  const save = async () => {
    if (!form.name.trim()) { toast.show("Truck name required", "error"); return; }
    const body = { ...form, mileage: num(form.mileage), oil_change_due_mileage: num(form.oil_change_due_mileage),
      monthly_payment: num(form.monthly_payment), payoff_balance: num(form.payoff_balance) };
    try {
      const r = editId ? await mutate("PATCH", `/trucks/${editId}`, body) : await mutate("POST", "/trucks", body);
      toast.show(r.queued ? "Saved offline" : "Saved", r.queued ? "info" : "success");
      setShowForm(false); load();
    } catch (e) { toast.show(errorMessage(e), "error"); }
  };
  const del = async (id: string) => { await mutate("DELETE", `/trucks/${id}`); load(); };

  const openExpenses = async (t: any) => {
    if (expanded === t.id) { setExpanded(null); return; }
    setExpanded(t.id);
    try { const r = await apiGet("/expenses", { truck_id: t.id }); setExpenses(r.data || []); }
    catch { setExpenses([]); }
  };
  const pickInvoice = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], base64: true, quality: 0.4 });
    if (!res.canceled && res.assets[0]?.base64) setExp((e: any) => ({ ...e, invoice_base64: `data:image/jpeg;base64,${res.assets[0].base64}` }));
  };
  const addExpense = async (truckId: string) => {
    if (!(num(exp.amount) > 0)) { toast.show("Enter amount", "error"); return; }
    try {
      await mutate("POST", "/expenses", { ...exp, amount: num(exp.amount), truck_id: truckId, date: new Date().toISOString().slice(0, 10) });
      toast.show("Expense added", "success");
      setExp({ category: "diesel", amount: "", description: "", invoice_base64: "" });
      const r = await apiGet("/expenses", { truck_id: truckId }); setExpenses(r.data || []);
    } catch (e) { toast.show(errorMessage(e), "error"); }
  };

  const F = (label: string, key: string, opts: any = {}) => (
    <View style={{ flex: opts.flex || 1 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput style={styles.input} value={String(form[key] ?? "")} onChangeText={(v) => set(key, v)} keyboardType={opts.kb} placeholder={opts.ph} placeholderTextColor={colors.faint} testID={`truck-${key}`} />
    </View>
  );

  if (showForm) {
    return (
      <View style={styles.root}>
        <ScreenHeader title={editId ? "Edit Truck" : "New Truck"} />
        <KeyboardAwareScrollView bottomOffset={20} contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm, paddingBottom: 100 }}>
          {F("TRUCK NAME / #", "name", { ph: "e.g. Truck 3" })}
          {F("VIN", "vin")}
          <View style={styles.row}>{F("YEAR", "year", { kb: "number-pad" })}{F("MAKE", "make")}{F("MODEL", "model")}</View>
          <View style={styles.row}>{F("PLATE / TAG", "plate")}{F("MILEAGE", "mileage", { kb: "number-pad" })}</View>
          <View style={styles.row}>{F("OIL DUE @ MILES", "oil_change_due_mileage", { kb: "number-pad" })}{F("OIL DUE DATE", "oil_change_due_date", { ph: "YYYY-MM-DD" })}</View>
          <Text style={styles.label}>FINANCING</Text>
          <View style={styles.toggleRow}>
            <Pressable testID="truck-paid-off" onPress={() => set("paid_off", true)} style={[styles.toggle, form.paid_off && styles.toggleOn]}><Text style={[styles.toggleText, form.paid_off && styles.toggleTextOn]}>PAID OFF</Text></Pressable>
            <Pressable testID="truck-financed" onPress={() => set("paid_off", false)} style={[styles.toggle, !form.paid_off && styles.toggleOnAmber]}><Text style={[styles.toggleText, !form.paid_off && { color: colors.onBrand }]}>HAS PAYMENT</Text></Pressable>
          </View>
          {!form.paid_off && (
            <View style={styles.row}>{F("LENDER", "lender")}{F("MONTHLY $", "monthly_payment", { kb: "decimal-pad" })}{F("PAYOFF $", "payoff_balance", { kb: "decimal-pad" })}</View>
          )}
          <View style={{ flexDirection: "row", gap: spacing.sm, marginTop: spacing.md }}>
            <Pressable testID="truck-cancel" onPress={() => setShowForm(false)} style={styles.cancelBtn}><Text style={styles.cancelText}>CANCEL</Text></Pressable>
            <Pressable testID="truck-save-btn" onPress={save} style={styles.saveBtn}><Text style={styles.saveText}>SAVE TRUCK</Text></Pressable>
          </View>
        </KeyboardAwareScrollView>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <ScreenHeader title="Fleet" subtitle={`${trucks.length} trucks`} />
      <Pressable testID="truck-add-btn" onPress={() => { setEditId(null); setForm({ ...BLANK }); setShowForm(true); }} style={styles.addBar}>
        <Plus size={18} color={colors.onBrand} /><Text style={styles.addBarText}>ADD TRUCK</Text>
      </Pressable>
      <KeyboardAwareScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm, paddingBottom: 60 }} testID="fleet-list">
        {loading && <ActivityIndicator color={colors.brand} />}
        {trucks.map((t) => {
          const oilDue = t.oil_change_due_mileage > 0 && t.mileage >= t.oil_change_due_mileage;
          const isOpen = expanded === t.id;
          return (
            <View key={t.id} style={styles.card} testID={`truck-row-${t.name}`}>
              <View style={styles.cardTop}>
                <View style={styles.tIcon}><TruckIcon size={20} color={colors.brand} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>{t.name}</Text>
                  <Text style={styles.meta}>{[t.year, t.make, t.model].filter(Boolean).join(" ") || "—"}</Text>
                  {t.vin ? <Text style={styles.vin}>VIN {t.vin}</Text> : null}
                </View>
                <Pressable testID={`truck-edit-${t.name}`} onPress={() => { setEditId(t.id); setForm({ ...BLANK, ...t, mileage: String(t.mileage||""), oil_change_due_mileage: String(t.oil_change_due_mileage||""), monthly_payment: String(t.monthly_payment||""), payoff_balance: String(t.payoff_balance||"") }); setShowForm(true); }} style={styles.icon}><Pencil size={16} color={colors.muted} /></Pressable>
                {owner && <Pressable testID={`truck-del-${t.name}`} onPress={() => del(t.id)} style={styles.icon}><Trash2 size={16} color={colors.faint} /></Pressable>}
              </View>
              <View style={styles.badges}>
                <Badge text={`${t.mileage || 0} mi`} />
                {oilDue ? <Badge text="OIL DUE" color={colors.unmarked} icon /> : null}
                {t.paid_off ? <Badge text="PAID OFF" color={colors.cash} /> : <Badge text={`PAYMENT ${money(t.monthly_payment)}/mo`} color={colors.orange} />}
                {owner && <Pressable testID={`truck-expenses-${t.name}`} onPress={() => openExpenses(t)} style={styles.expBtn}><Text style={styles.expBtnText}>{isOpen ? "HIDE" : "EXPENSES"}</Text></Pressable>}
              </View>
              {owner && isOpen && (
                <View style={styles.expWrap} testID={`truck-expense-panel-${t.name}`}>
                  <View style={styles.catRow}>
                    {CATS.map((c) => (
                      <Pressable key={c} onPress={() => setExp((e: any) => ({ ...e, category: c }))} style={[styles.catChip, exp.category === c && styles.catOn]}>
                        <Text style={[styles.catText, exp.category === c && styles.catTextOn]}>{c.replace(/_/g, " ")}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <View style={{ flexDirection: "row", gap: spacing.sm }}>
                    <TextInput style={[styles.input, { flex: 1 }]} placeholder="Note" placeholderTextColor={colors.faint} value={exp.description} onChangeText={(v) => setExp((e: any) => ({ ...e, description: v }))} testID="exp-desc" />
                    <TextInput style={[styles.input, { width: 90, fontFamily: fonts.monoBold }]} keyboardType="decimal-pad" placeholder="$0" placeholderTextColor={colors.faint} value={exp.amount} onChangeText={(v) => setExp((e: any) => ({ ...e, amount: v }))} testID="exp-amount" />
                  </View>
                  <View style={{ flexDirection: "row", gap: spacing.sm }}>
                    <Pressable testID="exp-photo" onPress={pickInvoice} style={styles.photoBtn}><Camera size={16} color={colors.onSurface} /><Text style={styles.photoText}>{exp.invoice_base64 ? "INVOICE ✓" : "ADD INVOICE"}</Text></Pressable>
                    <Pressable testID="exp-add-btn" onPress={() => addExpense(t.id)} style={styles.expAddBtn}><Text style={styles.saveText}>ADD EXPENSE</Text></Pressable>
                  </View>
                  {expenses.map((x) => (
                    <View key={x.id} style={styles.expItem}>
                      {x.invoice_base64 ? <Image source={{ uri: x.invoice_base64 }} style={styles.thumb} contentFit="cover" /> : null}
                      <Text style={[styles.expCat, { flex: 1 }]}>{x.category.replace(/_/g, " ")}{x.description ? ` · ${x.description}` : ""}</Text>
                      <Text style={styles.expAmt}>{money(x.amount)}</Text>
                    </View>
                  ))}
                </View>
              )}
            </View>
          );
        })}
      </KeyboardAwareScrollView>
    </View>
  );
}

function Badge({ text, color, icon }: any) {
  return (
    <View style={[styles.badge, color ? { borderColor: color } : null]}>
      {icon ? <AlertTriangle size={11} color={color} /> : null}
      <Text style={[styles.badgeText, color ? { color } : null]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  addBar: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, backgroundColor: colors.brand, height: 52, marginHorizontal: spacing.lg },
  addBarText: { color: colors.onBrand, fontFamily: fonts.displayBold, fontSize: 14, letterSpacing: 1 },
  card: { backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border, padding: spacing.md },
  cardTop: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  tIcon: { height: 40, width: 40, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  name: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 16 },
  meta: { color: colors.muted, fontSize: 12, marginTop: 2 },
  vin: { color: colors.faint, fontFamily: fonts.mono, fontSize: 10, marginTop: 2 },
  icon: { height: 36, width: 36, alignItems: "center", justifyContent: "center" },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginTop: spacing.sm, alignItems: "center" },
  badge: { flexDirection: "row", alignItems: "center", gap: 4, borderWidth: 1, borderColor: colors.border, paddingHorizontal: spacing.sm, paddingVertical: 5 },
  badgeText: { color: colors.muted, fontFamily: fonts.displayBold, fontSize: 10 },
  expBtn: { marginLeft: "auto", borderWidth: 1, borderColor: colors.brand, paddingHorizontal: spacing.md, paddingVertical: 5 },
  expBtnText: { color: colors.brand, fontFamily: fonts.displayBold, fontSize: 10, letterSpacing: 0.5 },
  expWrap: { marginTop: spacing.md, gap: spacing.sm, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.md },
  catRow: { flexDirection: "row", flexWrap: "wrap", gap: 4 },
  catChip: { borderWidth: 1, borderColor: colors.border, paddingHorizontal: spacing.sm, paddingVertical: 5 },
  catOn: { backgroundColor: colors.brand, borderColor: colors.brand },
  catText: { color: colors.muted, fontFamily: fonts.display, fontSize: 11, textTransform: "capitalize" },
  catTextOn: { color: colors.onBrand },
  input: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, color: colors.onSurface, fontSize: 15, paddingHorizontal: spacing.md, height: 46 },
  photoBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, borderWidth: 1, borderColor: colors.border, height: 46 },
  photoText: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 11 },
  expAddBtn: { flex: 1, backgroundColor: colors.brand, alignItems: "center", justifyContent: "center", height: 46 },
  expItem: { flexDirection: "row", alignItems: "center", gap: spacing.sm, borderTopWidth: 1, borderTopColor: colors.divider, paddingTop: spacing.sm },
  thumb: { width: 32, height: 32, borderWidth: 1, borderColor: colors.border },
  expCat: { color: colors.onSurface2, fontSize: 12, textTransform: "capitalize" },
  expAmt: { color: colors.onSurface, fontFamily: fonts.monoBold, fontSize: 13 },
  label: { color: colors.faint, fontFamily: fonts.displayBold, fontSize: 10, letterSpacing: 1, marginBottom: 4, marginTop: 4 },
  row: { flexDirection: "row", gap: spacing.sm },
  toggleRow: { flexDirection: "row", borderWidth: 1, borderColor: colors.border },
  toggle: { flex: 1, height: 46, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface2 },
  toggleOn: { backgroundColor: colors.cash },
  toggleOnAmber: { backgroundColor: colors.orange },
  toggleText: { color: colors.muted, fontFamily: fonts.displayBold, fontSize: 12 },
  toggleTextOn: { color: colors.onSurface },
  cancelBtn: { flex: 1, borderWidth: 1, borderColor: colors.border, height: 54, alignItems: "center", justifyContent: "center" },
  cancelText: { color: colors.muted, fontFamily: fonts.displayBold, fontSize: 14 },
  saveBtn: { flex: 2, backgroundColor: colors.brand, height: 54, alignItems: "center", justifyContent: "center" },
  saveText: { color: colors.onBrand, fontFamily: fonts.displayBold, fontSize: 14, letterSpacing: 1 },
});
