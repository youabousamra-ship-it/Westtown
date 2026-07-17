import { useCallback, useEffect, useState } from "react";
import { View, Text, StyleSheet, Pressable, TextInput, ActivityIndicator, ScrollView } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { Plus, Trash2, ChevronLeft, Search, Phone, Mail, MapPin, Car, User, Building2 } from "lucide-react-native";
import ScreenHeader from "@/src/components/ScreenHeader";
import { apiGet, mutate, errorMessage } from "@/src/lib/api";
import { useAuth } from "@/src/context/AuthContext";
import { useToast } from "@/src/context/ToastContext";
import { colors, fonts, spacing } from "@/src/theme";
import { money } from "@/src/lib/format";

const TYPES = [
  { key: "all", label: "All" },
  { key: "retail", label: "Retail" },
  { key: "dealer", label: "Dealers" },
  { key: "body_shop", label: "Body Shops" },
  { key: "police", label: "Police" },
  { key: "aaa", label: "AAA" },
];
const TYPE_LABEL: Record<string, string> = { retail: "Retail", dealer: "Dealer", body_shop: "Body Shop", police: "Police", aaa: "AAA" };
const BLANK = { name: "", ctype: "retail", phone: "", email: "", address: "", contact_person: "", notes: "", vehicles: [] as string[] };

export default function CRM() {
  const { user } = useAuth();
  const owner = user?.role === "owner";
  const toast = useToast();
  const [type, setType] = useState("all");
  const [search, setSearch] = useState("");
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState<any>({ ...BLANK });
  const [vehicle, setVehicle] = useState("");
  const [detail, setDetail] = useState<any>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try { const r = await apiGet("/customers", { ctype: type, q: search }); setRows(r.data || []); }
    catch (e) { toast.show(errorMessage(e), "error"); }
    setLoading(false);
  }, [type, search]);
  useEffect(() => { load(); }, [load]);

  const set = (k: string, v: any) => setForm((f: any) => ({ ...f, [k]: v }));
  const openDetail = async (id: string) => {
    try { const r = await apiGet(`/customers/${id}`); setDetail(r.data); } catch (e) { toast.show(errorMessage(e), "error"); }
  };
  const save = async () => {
    if (!form.name.trim()) { toast.show("Name required", "error"); return; }
    try {
      const r = editId ? await mutate("PATCH", `/customers/${editId}`, form) : await mutate("POST", "/customers", form);
      toast.show(r.queued ? "Saved offline" : "Saved", r.queued ? "info" : "success");
      setShowForm(false); setEditId(null); load();
    } catch (e) { toast.show(errorMessage(e), "error"); }
  };
  const del = async (id: string) => { await mutate("DELETE", `/customers/${id}`); setDetail(null); load(); };
  const addVehicle = () => { if (vehicle.trim()) { set("vehicles", [...form.vehicles, vehicle.trim()]); setVehicle(""); } };
  const rmVehicle = (i: number) => set("vehicles", form.vehicles.filter((_: any, idx: number) => idx !== i));

  // ----- form -----
  if (showForm) {
    return (
      <View style={styles.root}>
        <ScreenHeader title={editId ? "Edit Customer" : "New Customer"} />
        <KeyboardAwareScrollView bottomOffset={20} contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm, paddingBottom: 100 }}>
          <Text style={styles.label}>TYPE</Text>
          <View style={styles.pillRow}>
            {Object.keys(TYPE_LABEL).map((k) => (
              <Pressable key={k} testID={`ctype-${k}`} onPress={() => set("ctype", k)} style={[styles.pill, form.ctype === k && styles.pillOn]}>
                <Text style={[styles.pillText, form.ctype === k && styles.pillTextOn]}>{TYPE_LABEL[k]}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.label}>NAME / BUSINESS</Text>
          <TextInput style={styles.input} value={form.name} onChangeText={(v) => set("name", v)} placeholder="Name" placeholderTextColor={colors.faint} testID="cust-name" />
          <View style={styles.row}>
            <View style={{ flex: 1 }}><Text style={styles.label}>PHONE</Text><TextInput style={styles.input} value={form.phone} onChangeText={(v) => set("phone", v)} keyboardType="phone-pad" placeholder="810-555-0000" placeholderTextColor={colors.faint} testID="cust-phone" /></View>
            <View style={{ flex: 1 }}><Text style={styles.label}>CONTACT PERSON</Text><TextInput style={styles.input} value={form.contact_person} onChangeText={(v) => set("contact_person", v)} placeholder="optional" placeholderTextColor={colors.faint} testID="cust-contact" /></View>
          </View>
          <Text style={styles.label}>EMAIL</Text>
          <TextInput style={styles.input} value={form.email} onChangeText={(v) => set("email", v)} keyboardType="email-address" autoCapitalize="none" placeholder="optional" placeholderTextColor={colors.faint} testID="cust-email" />
          <Text style={styles.label}>ADDRESS</Text>
          <TextInput style={styles.input} value={form.address} onChangeText={(v) => set("address", v)} placeholder="optional" placeholderTextColor={colors.faint} testID="cust-address" />
          <Text style={styles.label}>VEHICLES</Text>
          {form.vehicles.map((v: string, i: number) => (
            <View key={i} style={styles.vehRow}><Car size={14} color={colors.muted} /><Text style={styles.vehText}>{v}</Text><Pressable onPress={() => rmVehicle(i)}><Trash2 size={14} color={colors.faint} /></Pressable></View>
          ))}
          <View style={{ flexDirection: "row", gap: spacing.sm }}>
            <TextInput style={[styles.input, { flex: 1 }]} value={vehicle} onChangeText={setVehicle} placeholder="e.g. 2015 Honda Civic" placeholderTextColor={colors.faint} testID="cust-vehicle" />
            <Pressable testID="cust-add-vehicle" onPress={addVehicle} style={styles.addVehBtn}><Plus size={18} color={colors.onBrand} /></Pressable>
          </View>
          <Text style={styles.label}>NOTES</Text>
          <TextInput style={[styles.input, { height: 70, textAlignVertical: "top", paddingTop: spacing.sm }]} multiline value={form.notes} onChangeText={(v) => set("notes", v)} placeholder="optional" placeholderTextColor={colors.faint} testID="cust-notes" />
          <View style={{ flexDirection: "row", gap: spacing.sm, marginTop: spacing.md }}>
            <Pressable testID="cust-cancel" onPress={() => { setShowForm(false); setEditId(null); }} style={styles.cancelBtn}><Text style={styles.cancelText}>CANCEL</Text></Pressable>
            <Pressable testID="cust-save" onPress={save} style={styles.saveBtn}><Text style={styles.saveText}>SAVE</Text></Pressable>
          </View>
        </KeyboardAwareScrollView>
      </View>
    );
  }

  // ----- detail -----
  if (detail) {
    const c = detail.customer;
    return (
      <View style={styles.root}>
        <ScreenHeader title={c.name} subtitle={TYPE_LABEL[c.ctype] || c.ctype} />
        <Pressable testID="crm-back" onPress={() => setDetail(null)} style={styles.backBar}><ChevronLeft size={18} color={colors.brand} /><Text style={styles.backText}>ALL CUSTOMERS</Text></Pressable>
        <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: 60 }} testID="crm-detail">
          <View style={styles.statRow}>
            <View style={styles.statBox}><Text style={styles.statLabel}>TOWS</Text><Text style={styles.statVal}>{detail.stats.calls}</Text></View>
            <View style={styles.statBox}><Text style={styles.statLabel}>TOTAL SPENT</Text><Text style={styles.statVal}>{money(detail.stats.total_spent)}</Text></View>
            <View style={styles.statBox}><Text style={styles.statLabel}>LAST TOW</Text><Text style={[styles.statVal, { fontSize: 13 }]}>{detail.stats.last_call || "—"}</Text></View>
          </View>
          <View style={styles.panel}>
            {c.contact_person ? <Info Icon={User} text={c.contact_person} /> : null}
            {c.phone ? <Info Icon={Phone} text={c.phone} /> : null}
            {c.email ? <Info Icon={Mail} text={c.email} /> : null}
            {c.address ? <Info Icon={MapPin} text={c.address} /> : null}
            {(c.vehicles || []).map((v: string, i: number) => <Info key={i} Icon={Car} text={v} />)}
            {c.notes ? <Text style={styles.notes}>{c.notes}</Text> : null}
            <View style={{ flexDirection: "row", gap: spacing.sm, marginTop: spacing.sm }}>
              <Pressable testID="crm-edit" onPress={() => { setEditId(c.id); setForm({ ...BLANK, ...c }); setShowForm(true); setDetail(null); }} style={styles.editBtn}><Text style={styles.editText}>EDIT</Text></Pressable>
              {owner && <Pressable testID="crm-del" onPress={() => del(c.id)} style={styles.delBtn}><Trash2 size={16} color={colors.unmarked} /></Pressable>}
            </View>
          </View>
          <View style={styles.panel}>
            <Text style={styles.panelTitle}>TOW HISTORY</Text>
            {detail.history.length === 0 && <Text style={styles.empty}>No tows linked to this phone yet.</Text>}
            {detail.history.map((h: any) => (
              <View key={h.id} style={styles.histRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.histMain}>{h.service || h.entry_type} · {h.driver_name}</Text>
                  <Text style={styles.histSub}>{h.date}{h.ticket ? ` · #${h.ticket}` : ""}</Text>
                </View>
                <Text style={styles.histAmt}>{money(h.amount)}</Text>
              </View>
            ))}
          </View>
        </ScrollView>
      </View>
    );
  }

  // ----- list -----
  return (
    <View style={styles.root}>
      <ScreenHeader title="Customers & Accounts" subtitle={`${rows.length} on file`} />
      <Pressable testID="cust-add-btn" onPress={() => { setEditId(null); setForm({ ...BLANK }); setShowForm(true); }} style={styles.addBar}>
        <Plus size={18} color={colors.onBrand} /><Text style={styles.addBarText}>ADD CUSTOMER</Text>
      </Pressable>
      <View style={styles.searchWrap}>
        <Search size={16} color={colors.faint} />
        <TextInput style={styles.searchInput} value={search} onChangeText={setSearch} placeholder="Search name or phone" placeholderTextColor={colors.faint} testID="cust-search" />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.typeRow}>
        {TYPES.map((t) => (
          <Pressable key={t.key} testID={`crm-type-${t.key}`} onPress={() => setType(t.key)} style={[styles.typeChip, type === t.key && styles.typeOn]}>
            <Text style={[styles.typeText, type === t.key && styles.typeTextOn]}>{t.label}</Text>
          </Pressable>
        ))}
      </ScrollView>
      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm, paddingBottom: 60 }} testID="crm-list">
        {loading && <ActivityIndicator color={colors.brand} />}
        {!loading && rows.length === 0 && <Text style={styles.empty}>No customers yet.</Text>}
        {rows.map((c) => (
          <Pressable key={c.id} testID={`crm-row-${c.name}`} onPress={() => openDetail(c.id)} style={styles.card}>
            <View style={styles.avatar}>{c.ctype === "retail" ? <User size={18} color={colors.brand} /> : <Building2 size={18} color={colors.brand} />}</View>
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{c.name}</Text>
              <Text style={styles.meta}>{TYPE_LABEL[c.ctype] || c.ctype}{c.phone ? ` · ${c.phone}` : ""}</Text>
            </View>
            <View style={{ alignItems: "flex-end" }}>
              <Text style={styles.spent}>{money(c.total_spent)}</Text>
              <Text style={styles.calls}>{c.calls} tow{c.calls === 1 ? "" : "s"}</Text>
            </View>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

function Info({ Icon, text }: any) {
  return <View style={styles.infoRow}><Icon size={14} color={colors.muted} /><Text style={styles.infoText}>{text}</Text></View>;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  addBar: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, backgroundColor: colors.brand, height: 52, marginHorizontal: spacing.lg },
  addBarText: { color: colors.onBrand, fontFamily: fonts.displayBold, fontSize: 14, letterSpacing: 1 },
  searchWrap: { flexDirection: "row", alignItems: "center", gap: spacing.sm, backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border, marginHorizontal: spacing.lg, marginTop: spacing.md, paddingHorizontal: spacing.md, height: 44 },
  searchInput: { flex: 1, color: colors.onSurface, fontSize: 15 },
  typeRow: { paddingHorizontal: spacing.lg, gap: spacing.sm, paddingVertical: spacing.md },
  typeChip: { height: 36, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface2, alignItems: "center", justifyContent: "center" },
  typeOn: { backgroundColor: colors.brand, borderColor: colors.brand },
  typeText: { color: colors.muted, fontFamily: fonts.displayBold, fontSize: 12 },
  typeTextOn: { color: colors.onBrand },
  card: { flexDirection: "row", alignItems: "center", gap: spacing.md, backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border, padding: spacing.md },
  avatar: { height: 42, width: 42, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  name: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 15 },
  meta: { color: colors.faint, fontSize: 12, marginTop: 2 },
  spent: { color: colors.onSurface, fontFamily: fonts.monoBold, fontSize: 14 },
  calls: { color: colors.faint, fontFamily: fonts.mono, fontSize: 10, marginTop: 2 },
  empty: { color: colors.faint, textAlign: "center", marginTop: spacing.lg },
  backBar: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  backText: { color: colors.brand, fontFamily: fonts.displayBold, fontSize: 12, letterSpacing: 0.5 },
  statRow: { flexDirection: "row", gap: spacing.sm },
  statBox: { flex: 1, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface2, padding: spacing.md },
  statLabel: { color: colors.faint, fontFamily: fonts.displayBold, fontSize: 9, letterSpacing: 0.5 },
  statVal: { color: colors.onSurface, fontFamily: fonts.monoBold, fontSize: 18, marginTop: 3 },
  panel: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface2, padding: spacing.md, gap: 8 },
  panelTitle: { color: colors.brand, fontFamily: fonts.displayBold, fontSize: 12, letterSpacing: 1, marginBottom: spacing.sm },
  infoRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  infoText: { color: colors.onSurface2, fontSize: 14 },
  notes: { color: colors.muted, fontSize: 13, fontStyle: "italic", marginTop: 4 },
  editBtn: { flex: 1, borderWidth: 1, borderColor: colors.border, height: 44, alignItems: "center", justifyContent: "center" },
  editText: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 12, letterSpacing: 1 },
  delBtn: { width: 54, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center", height: 44 },
  histRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, borderTopWidth: 1, borderTopColor: colors.divider, paddingVertical: spacing.sm },
  histMain: { color: colors.onSurface2, fontSize: 13, textTransform: "capitalize" },
  histSub: { color: colors.faint, fontFamily: fonts.mono, fontSize: 10, marginTop: 2 },
  histAmt: { color: colors.onSurface, fontFamily: fonts.monoBold, fontSize: 13 },
  label: { color: colors.faint, fontFamily: fonts.displayBold, fontSize: 10, letterSpacing: 1, marginBottom: 4, marginTop: 4 },
  row: { flexDirection: "row", gap: spacing.sm },
  input: { backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border, color: colors.onSurface, fontSize: 15, paddingHorizontal: spacing.md, height: 46 },
  pillRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  pill: { borderWidth: 1, borderColor: colors.border, paddingHorizontal: spacing.md, paddingVertical: 8 },
  pillOn: { backgroundColor: colors.brand, borderColor: colors.brand },
  pillText: { color: colors.muted, fontFamily: fonts.displayBold, fontSize: 12 },
  pillTextOn: { color: colors.onBrand },
  vehRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border, paddingHorizontal: spacing.md, height: 40 },
  vehText: { flex: 1, color: colors.onSurface2, fontSize: 13 },
  addVehBtn: { width: 46, backgroundColor: colors.brand, alignItems: "center", justifyContent: "center", height: 46 },
  cancelBtn: { flex: 1, borderWidth: 1, borderColor: colors.border, height: 54, alignItems: "center", justifyContent: "center" },
  cancelText: { color: colors.muted, fontFamily: fonts.displayBold, fontSize: 14 },
  saveBtn: { flex: 2, backgroundColor: colors.brand, height: 54, alignItems: "center", justifyContent: "center" },
  saveText: { color: colors.onBrand, fontFamily: fonts.displayBold, fontSize: 14, letterSpacing: 1 },
});
