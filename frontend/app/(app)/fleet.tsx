import { useCallback, useEffect, useState } from "react";
import { View, Text, StyleSheet, Pressable, TextInput, ActivityIndicator } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { Plus, Trash2, Pencil, Truck as TruckIcon, Camera, AlertTriangle, Wrench, User } from "lucide-react-native";
import ScreenHeader from "@/src/components/ScreenHeader";
import { apiGet, mutate, errorMessage } from "@/src/lib/api";
import { useAuth } from "@/src/context/AuthContext";
import { useToast } from "@/src/context/ToastContext";
import { colors, fonts, spacing } from "@/src/theme";
import { money } from "@/src/lib/format";

const CATS = ["diesel", "tires", "oil", "transmission_fluid", "def_fluid", "uniforms", "rent",
  "truck_payment", "dot_registration", "tags", "parts", "repair", "insurance", "supplies", "other"];
const MAINT_TYPES = ["oil", "grease", "filters", "tires", "repair", "parts", "inspection", "other"];
const MAKES = ["Freightliner", "Hino", "Toyota Tacoma", "GMC Canyon", "Ford"];
const BLANK = { name: "", vin: "", year: "", make: "", model: "", plate: "", mileage: "",
  engine_hours: "", assigned_driver: "", oil_change_due_mileage: "", oil_change_due_date: "",
  insurance_expiry: "", registration_expiry: "", dot_expiry: "", next_service_date: "",
  fuel_type: "diesel",
  paid_off: true, lender: "", monthly_payment: "", payoff_balance: "" };

const todayStr = () => new Date().toISOString().slice(0, 10);

function daysUntil(s: string): number | null {
  if (!s) return null;
  const d = new Date(s.slice(0, 10));
  if (isNaN(d.getTime())) return null;
  return Math.floor((d.getTime() - Date.now()) / 86400000);
}

function truckAlerts(t: any): { level: string; message: string }[] {
  const out: { level: string; message: string }[] = [];
  if (t.oil_change_due_mileage > 0 && t.mileage >= t.oil_change_due_mileage)
    out.push({ level: "due", message: "OIL DUE" });
  const checks: [string, string][] = [
    ["oil_change_due_date", "OIL"], ["insurance_expiry", "INSURANCE"],
    ["registration_expiry", "REGISTRATION"], ["dot_expiry", "DOT"], ["next_service_date", "SERVICE"]];
  for (const [f, label] of checks) {
    const d = daysUntil(t[f]);
    if (d === null) continue;
    if (d < 0) out.push({ level: "expired", message: `${label} EXPIRED` });
    else if (d <= 30) out.push({ level: "soon", message: `${label} ${d}d` });
  }
  return out;
}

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
  const [tab, setTab] = useState<"maint" | "exp">("maint");
  const [expenses, setExpenses] = useState<any[]>([]);
  const [maint, setMaint] = useState<any[]>([]);
  const [exp, setExp] = useState<any>({ category: "diesel", amount: "", description: "", invoice_base64: "" });
  const [mf, setMf] = useState<any>({ service_type: "oil", mileage: "", parts_cost: "", labor_cost: "", mechanic: "", notes: "", photo_base64: "" });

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
    const body = { ...form, mileage: num(form.mileage), engine_hours: num(form.engine_hours),
      oil_change_due_mileage: num(form.oil_change_due_mileage),
      monthly_payment: num(form.monthly_payment), payoff_balance: num(form.payoff_balance) };
    try {
      const r = editId ? await mutate("PATCH", `/trucks/${editId}`, body) : await mutate("POST", "/trucks", body);
      toast.show(r.queued ? "Saved offline" : "Saved", r.queued ? "info" : "success");
      setShowForm(false); load();
    } catch (e) { toast.show(errorMessage(e), "error"); }
  };
  const del = async (id: string) => { await mutate("DELETE", `/trucks/${id}`); load(); };

  const openPanel = async (t: any) => {
    if (expanded === t.id) { setExpanded(null); return; }
    setExpanded(t.id); setTab("maint");
    try { const r = await apiGet("/maintenance", { truck_id: t.id }); setMaint(r.data || []); } catch { setMaint([]); }
    if (owner) { try { const r = await apiGet("/expenses", { truck_id: t.id }); setExpenses(r.data || []); } catch { setExpenses([]); } }
  };

  const pickInvoice = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], base64: true, quality: 0.4 });
    if (!res.canceled && res.assets[0]?.base64) setExp((e: any) => ({ ...e, invoice_base64: `data:image/jpeg;base64,${res.assets[0].base64}` }));
  };
  const pickMaintPhoto = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], base64: true, quality: 0.4 });
    if (!res.canceled && res.assets[0]?.base64) setMf((e: any) => ({ ...e, photo_base64: `data:image/jpeg;base64,${res.assets[0].base64}` }));
  };
  const addExpense = async (truckId: string) => {
    if (!(num(exp.amount) > 0)) { toast.show("Enter amount", "error"); return; }
    try {
      await mutate("POST", "/expenses", { ...exp, amount: num(exp.amount), truck_id: truckId, date: todayStr() });
      toast.show("Expense added", "success");
      setExp({ category: "diesel", amount: "", description: "", invoice_base64: "" });
      const r = await apiGet("/expenses", { truck_id: truckId }); setExpenses(r.data || []);
    } catch (e) { toast.show(errorMessage(e), "error"); }
  };
  const addMaint = async (t: any) => {
    try {
      await mutate("POST", "/maintenance", {
        truck_id: t.id, truck_name: t.name, service_type: mf.service_type, date: todayStr(),
        mileage: num(mf.mileage), parts_cost: num(mf.parts_cost), labor_cost: num(mf.labor_cost),
        mechanic: mf.mechanic, notes: mf.notes, photo_base64: mf.photo_base64,
      });
      toast.show("Service logged", "success");
      setMf({ service_type: "oil", mileage: "", parts_cost: "", labor_cost: "", mechanic: "", notes: "", photo_base64: "" });
      const r = await apiGet("/maintenance", { truck_id: t.id }); setMaint(r.data || []);
      load();
    } catch (e) { toast.show(errorMessage(e), "error"); }
  };
  const delMaint = async (t: any, id: string) => {
    await mutate("DELETE", `/maintenance/${id}`);
    const r = await apiGet("/maintenance", { truck_id: t.id }); setMaint(r.data || []);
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
          <Text style={styles.label}>MAKE — QUICK PICK</Text>
          <View style={[styles.row, { flexWrap: "wrap", gap: spacing.sm }]}>
            {MAKES.map((mk) => (
              <Pressable key={mk} testID={`truck-make-${mk}`} onPress={() => set("make", mk)} style={[styles.pick, form.make === mk && styles.pickOn]}>
                <Text style={[styles.pickText, form.make === mk && styles.pickTextOn]}>{mk}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.label}>FUEL TYPE</Text>
          <View style={styles.toggleRow}>
            <Pressable testID="truck-fuel-diesel" onPress={() => set("fuel_type", "diesel")} style={[styles.toggle, form.fuel_type === "diesel" && styles.toggleOn]}><Text style={[styles.toggleText, form.fuel_type === "diesel" && styles.toggleTextOn]}>DIESEL</Text></Pressable>
            <Pressable testID="truck-fuel-gas" onPress={() => set("fuel_type", "gas")} style={[styles.toggle, form.fuel_type === "gas" && styles.toggleOnAmber]}><Text style={[styles.toggleText, form.fuel_type === "gas" && { color: colors.onBrand }]}>GASOLINE</Text></Pressable>
          </View>
          <View style={styles.row}>{F("PLATE / TAG", "plate")}{F("ASSIGNED DRIVER", "assigned_driver")}</View>
          <View style={styles.row}>{F("MILEAGE", "mileage", { kb: "number-pad" })}{F("ENGINE HRS", "engine_hours", { kb: "decimal-pad" })}</View>
          <View style={styles.row}>{F("OIL DUE @ MILES", "oil_change_due_mileage", { kb: "number-pad" })}{F("OIL DUE DATE", "oil_change_due_date", { ph: "YYYY-MM-DD" })}</View>
          <Text style={styles.label}>DOCUMENT EXPIRATIONS</Text>
          <View style={styles.row}>{F("INSURANCE", "insurance_expiry", { ph: "YYYY-MM-DD" })}{F("REGISTRATION", "registration_expiry", { ph: "YYYY-MM-DD" })}</View>
          <View style={styles.row}>{F("DOT CARD", "dot_expiry", { ph: "YYYY-MM-DD" })}{F("NEXT SERVICE", "next_service_date", { ph: "YYYY-MM-DD" })}</View>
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
          const alerts = truckAlerts(t);
          const isOpen = expanded === t.id;
          return (
            <View key={t.id} style={styles.card} testID={`truck-row-${t.name}`}>
              <View style={styles.cardTop}>
                <View style={styles.tIcon}><TruckIcon size={20} color={colors.brand} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>{t.name}</Text>
                  <Text style={styles.meta}>{[t.year, t.make, t.model].filter(Boolean).join(" ") || "—"}</Text>
                  {t.assigned_driver ? <View style={styles.drvRow}><User size={11} color={colors.muted} /><Text style={styles.drvText}>{t.assigned_driver}</Text></View> : null}
                  {t.vin ? <Text style={styles.vin}>VIN {t.vin}</Text> : null}
                </View>
                <Pressable testID={`truck-edit-${t.name}`} onPress={() => { setEditId(t.id); setForm({ ...BLANK, ...t, mileage: String(t.mileage||""), engine_hours: String(t.engine_hours||""), oil_change_due_mileage: String(t.oil_change_due_mileage||""), monthly_payment: String(t.monthly_payment||""), payoff_balance: String(t.payoff_balance||"") }); setShowForm(true); }} style={styles.icon}><Pencil size={16} color={colors.muted} /></Pressable>
                {owner && <Pressable testID={`truck-del-${t.name}`} onPress={() => del(t.id)} style={styles.icon}><Trash2 size={16} color={colors.faint} /></Pressable>}
              </View>
              <View style={styles.badges}>
                <Badge text={`${t.mileage || 0} mi`} />
                {alerts.map((a, i) => <Badge key={i} text={a.message} color={a.level === "expired" ? colors.unmarked : a.level === "due" ? colors.unmarked : colors.orange} icon />)}
                {t.paid_off ? <Badge text="PAID OFF" color={colors.cash} /> : <Badge text={`PAYMENT ${money(t.monthly_payment)}/mo`} color={colors.orange} />}
                <Pressable testID={`truck-panel-${t.name}`} onPress={() => openPanel(t)} style={styles.expBtn}><Text style={styles.expBtnText}>{isOpen ? "HIDE" : "SERVICE"}</Text></Pressable>
              </View>
              {isOpen && (
                <View style={styles.expWrap} testID={`truck-panel-open-${t.name}`}>
                  <View style={styles.tabRow}>
                    <Pressable testID="tab-maint" onPress={() => setTab("maint")} style={[styles.tabBtn, tab === "maint" && styles.tabOn]}><Wrench size={13} color={tab === "maint" ? colors.onBrand : colors.muted} /><Text style={[styles.tabText, tab === "maint" && styles.tabTextOn]}>MAINTENANCE</Text></Pressable>
                    {owner && <Pressable testID="tab-exp" onPress={() => setTab("exp")} style={[styles.tabBtn, tab === "exp" && styles.tabOn]}><Text style={[styles.tabText, tab === "exp" && styles.tabTextOn]}>EXPENSES</Text></Pressable>}
                  </View>

                  {tab === "maint" ? (
                    <View style={{ gap: spacing.sm }}>
                      <View style={styles.catRow}>
                        {MAINT_TYPES.map((c) => (
                          <Pressable key={c} onPress={() => setMf((e: any) => ({ ...e, service_type: c }))} style={[styles.catChip, mf.service_type === c && styles.catOn]}>
                            <Text style={[styles.catText, mf.service_type === c && styles.catTextOn]}>{c}</Text>
                          </Pressable>
                        ))}
                      </View>
                      <View style={{ flexDirection: "row", gap: spacing.sm }}>
                        <TextInput style={[styles.input, { flex: 1 }]} keyboardType="number-pad" placeholder="Mileage" placeholderTextColor={colors.faint} value={mf.mileage} onChangeText={(v) => setMf((e: any) => ({ ...e, mileage: v }))} testID="maint-mileage" />
                        <TextInput style={[styles.input, { flex: 1 }]} placeholder="Mechanic" placeholderTextColor={colors.faint} value={mf.mechanic} onChangeText={(v) => setMf((e: any) => ({ ...e, mechanic: v }))} testID="maint-mechanic" />
                      </View>
                      <View style={{ flexDirection: "row", gap: spacing.sm }}>
                        <TextInput style={[styles.input, { flex: 1, fontFamily: fonts.monoBold }]} keyboardType="decimal-pad" placeholder="Parts $" placeholderTextColor={colors.faint} value={mf.parts_cost} onChangeText={(v) => setMf((e: any) => ({ ...e, parts_cost: v }))} testID="maint-parts" />
                        <TextInput style={[styles.input, { flex: 1, fontFamily: fonts.monoBold }]} keyboardType="decimal-pad" placeholder="Labor $" placeholderTextColor={colors.faint} value={mf.labor_cost} onChangeText={(v) => setMf((e: any) => ({ ...e, labor_cost: v }))} testID="maint-labor" />
                      </View>
                      <TextInput style={styles.input} placeholder="Notes (what was done)" placeholderTextColor={colors.faint} value={mf.notes} onChangeText={(v) => setMf((e: any) => ({ ...e, notes: v }))} testID="maint-notes" />
                      <View style={{ flexDirection: "row", gap: spacing.sm }}>
                        <Pressable testID="maint-photo" onPress={pickMaintPhoto} style={styles.photoBtn}><Camera size={16} color={colors.onSurface} /><Text style={styles.photoText}>{mf.photo_base64 ? "PHOTO ✓" : "RECEIPT/PHOTO"}</Text></Pressable>
                        <Pressable testID="maint-add-btn" onPress={() => addMaint(t)} style={styles.expAddBtn}><Text style={styles.saveText}>LOG SERVICE</Text></Pressable>
                      </View>
                      {maint.map((m) => (
                        <View key={m.id} style={styles.expItem}>
                          {m.photo_base64 ? <Image source={{ uri: m.photo_base64 }} style={styles.thumb} contentFit="cover" /> : null}
                          <View style={{ flex: 1 }}>
                            <Text style={styles.expCat}>{m.service_type}{m.notes ? ` · ${m.notes}` : ""}</Text>
                            <Text style={styles.expSub}>{m.date}{m.mileage ? ` · ${m.mileage}mi` : ""}{m.mechanic ? ` · ${m.mechanic}` : ""}</Text>
                          </View>
                          {owner && m.total_cost != null ? <Text style={styles.expAmt}>{money(m.total_cost)}</Text> : null}
                          {owner && <Pressable testID={`maint-del-${m.id}`} onPress={() => delMaint(t, m.id)} style={{ paddingLeft: spacing.sm }}><Trash2 size={14} color={colors.faint} /></Pressable>}
                        </View>
                      ))}
                    </View>
                  ) : (
                    <View style={{ gap: spacing.sm }}>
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
  drvRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 },
  drvText: { color: colors.muted, fontFamily: fonts.displayBold, fontSize: 11 },
  vin: { color: colors.faint, fontFamily: fonts.mono, fontSize: 10, marginTop: 2 },
  icon: { height: 36, width: 36, alignItems: "center", justifyContent: "center" },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginTop: spacing.sm, alignItems: "center" },
  badge: { flexDirection: "row", alignItems: "center", gap: 4, borderWidth: 1, borderColor: colors.border, paddingHorizontal: spacing.sm, paddingVertical: 5 },
  badgeText: { color: colors.muted, fontFamily: fonts.displayBold, fontSize: 10 },
  expBtn: { marginLeft: "auto", borderWidth: 1, borderColor: colors.brand, paddingHorizontal: spacing.md, paddingVertical: 5 },
  expBtnText: { color: colors.brand, fontFamily: fonts.displayBold, fontSize: 10, letterSpacing: 0.5 },
  expWrap: { marginTop: spacing.md, gap: spacing.sm, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.md },
  tabRow: { flexDirection: "row", gap: spacing.sm },
  tabBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, borderWidth: 1, borderColor: colors.border, height: 40 },
  tabOn: { backgroundColor: colors.brand, borderColor: colors.brand },
  tabText: { color: colors.muted, fontFamily: fonts.displayBold, fontSize: 11, letterSpacing: 0.5 },
  tabTextOn: { color: colors.onBrand },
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
  expSub: { color: colors.faint, fontFamily: fonts.mono, fontSize: 10, marginTop: 1 },
  expAmt: { color: colors.onSurface, fontFamily: fonts.monoBold, fontSize: 13 },
  label: { color: colors.faint, fontFamily: fonts.displayBold, fontSize: 10, letterSpacing: 1, marginBottom: 4, marginTop: 4 },
  row: { flexDirection: "row", gap: spacing.sm },
  toggleRow: { flexDirection: "row", borderWidth: 1, borderColor: colors.border },
  toggle: { flex: 1, height: 46, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface2 },
  toggleOn: { backgroundColor: colors.cash },
  toggleOnAmber: { backgroundColor: colors.orange },
  pick: { paddingHorizontal: spacing.md, height: 38, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface2 },
  pickOn: { backgroundColor: colors.brand, borderColor: colors.brand },
  pickText: { color: colors.muted, fontFamily: fonts.displayBold, fontSize: 12 },
  pickTextOn: { color: colors.onBrand },
  toggleText: { color: colors.muted, fontFamily: fonts.displayBold, fontSize: 12 },
  toggleTextOn: { color: colors.onSurface },
  cancelBtn: { flex: 1, borderWidth: 1, borderColor: colors.border, height: 54, alignItems: "center", justifyContent: "center" },
  cancelText: { color: colors.muted, fontFamily: fonts.displayBold, fontSize: 14 },
  saveBtn: { flex: 2, backgroundColor: colors.brand, height: 54, alignItems: "center", justifyContent: "center" },
  saveText: { color: colors.onBrand, fontFamily: fonts.displayBold, fontSize: 14, letterSpacing: 1 },
});
