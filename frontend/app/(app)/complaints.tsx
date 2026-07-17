import { useCallback, useEffect, useState } from "react";
import { View, Text, StyleSheet, Pressable, TextInput, ActivityIndicator, Linking } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { Plus, Trash2, Mail, CheckCircle2, RotateCcw, X } from "lucide-react-native";
import ScreenHeader from "@/src/components/ScreenHeader";
import { apiGet, mutate, errorMessage } from "@/src/lib/api";
import { useToast } from "@/src/context/ToastContext";
import { colors, fonts, spacing } from "@/src/theme";

const KINDS = [
  { key: "complaint", label: "Complaint", color: colors.unmarked },
  { key: "damage", label: "Damage", color: colors.orange },
  { key: "note", label: "Note", color: colors.card },
];
const FILTERS = ["all", "open", "resolved"];
const BLANK = { kind: "complaint", customer_name: "", customer_contact: "", driver_name: "", description: "" };

export default function Complaints() {
  const toast = useToast();
  const [list, setList] = useState<any[]>([]);
  const [filter, setFilter] = useState("open");
  const [loading, setLoading] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<any>({ ...BLANK });

  const load = useCallback(async () => {
    setLoading(true);
    try { const r = await apiGet("/complaints", filter === "all" ? {} : { status: filter }); setList(r.data || []); }
    catch (e) { toast.show(errorMessage(e), "error"); }
    setLoading(false);
  }, [filter]);
  useEffect(() => { load(); }, [load]);

  const set = (k: string, v: any) => setForm((f: any) => ({ ...f, [k]: v }));
  const add = async () => {
    if (!form.description.trim()) { toast.show("Add a description", "error"); return; }
    try {
      const r = await mutate("POST", "/complaints", form);
      toast.show(r.queued ? "Saved offline" : "Logged", r.queued ? "info" : "success");
      setForm({ ...BLANK }); setShowForm(false); load();
    } catch (e) { toast.show(errorMessage(e), "error"); }
  };
  const toggle = async (c: any) => { await mutate("PATCH", `/complaints/${c.id}`, { status: c.status === "open" ? "resolved" : "open" }); load(); };
  const del = async (id: string) => { await mutate("DELETE", `/complaints/${id}`); load(); };
  const email = (c: any) => {
    const subj = `${c.kind.toUpperCase()} - ${c.customer_name || "Customer"} (${c.date})`;
    const body = `Type: ${c.kind}\nCustomer: ${c.customer_name}\nContact: ${c.customer_contact}\nDriver: ${c.driver_name}\nDate: ${c.date}\n\n${c.description}`;
    const to = c.customer_contact && c.customer_contact.includes("@") ? c.customer_contact : "";
    Linking.openURL(`mailto:${to}?subject=${encodeURIComponent(subj)}&body=${encodeURIComponent(body)}`);
  };

  return (
    <View style={styles.root}>
      <ScreenHeader title="Complaints & Notes" subtitle="Damage, customer & driver notes" />
      <View style={styles.filters}>
        {FILTERS.map((f) => (
          <Pressable key={f} testID={`filter-${f}`} onPress={() => setFilter(f)} style={[styles.fChip, filter === f && styles.fOn]}>
            <Text style={[styles.fText, filter === f && styles.fTextOn]}>{f.toUpperCase()}</Text>
          </Pressable>
        ))}
        <Pressable testID="complaint-add-btn" onPress={() => setShowForm(!showForm)} style={styles.addBtn}>
          {showForm ? <X size={20} color={colors.onBrand} /> : <Plus size={20} color={colors.onBrand} />}
        </Pressable>
      </View>

      <KeyboardAwareScrollView bottomOffset={20} contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm, paddingBottom: 60 }} testID="complaints-list">
        {showForm && (
          <View style={styles.form}>
            <View style={styles.kindRow}>
              {KINDS.map((k) => (
                <Pressable key={k.key} testID={`kind-${k.key}`} onPress={() => set("kind", k.key)} style={[styles.kind, form.kind === k.key && { backgroundColor: k.color, borderColor: k.color }]}>
                  <Text style={[styles.kindText, form.kind === k.key && { color: colors.onSurface }]}>{k.label}</Text>
                </Pressable>
              ))}
            </View>
            <View style={{ flexDirection: "row", gap: spacing.sm }}>
              <TextInput style={[styles.input, { flex: 1 }]} placeholder="Customer name" placeholderTextColor={colors.faint} value={form.customer_name} onChangeText={(v) => set("customer_name", v)} testID="c-customer" />
              <TextInput style={[styles.input, { flex: 1 }]} placeholder="Email / phone" placeholderTextColor={colors.faint} value={form.customer_contact} onChangeText={(v) => set("customer_contact", v)} testID="c-contact" />
            </View>
            <TextInput style={styles.input} placeholder="Driver involved" placeholderTextColor={colors.faint} value={form.driver_name} onChangeText={(v) => set("driver_name", v)} testID="c-driver" />
            <TextInput style={[styles.input, { height: 90, textAlignVertical: "top", paddingTop: spacing.sm }]} multiline placeholder="What happened…" placeholderTextColor={colors.faint} value={form.description} onChangeText={(v) => set("description", v)} testID="c-desc" />
            <Pressable testID="c-save-btn" onPress={add} style={styles.saveBtn}><Text style={styles.saveText}>LOG IT</Text></Pressable>
          </View>
        )}

        {loading && <ActivityIndicator color={colors.brand} />}
        {!loading && list.length === 0 && <Text style={styles.empty}>Nothing logged.</Text>}
        {list.map((c) => {
          const k = KINDS.find((x) => x.key === c.kind) || KINDS[2];
          return (
            <View key={c.id} style={[styles.card, c.status === "resolved" && { opacity: 0.6 }]} testID={`complaint-${c.id}`}>
              <View style={styles.cTop}>
                <View style={[styles.pill, { borderColor: k.color }]}><Text style={[styles.pillText, { color: k.color }]}>{k.label.toUpperCase()}</Text></View>
                <Text style={styles.cDate}>{c.date}</Text>
                {c.status === "resolved" && <Text style={styles.resolved}>RESOLVED</Text>}
              </View>
              {(c.customer_name || c.driver_name) ? (
                <Text style={styles.cWho}>{c.customer_name}{c.driver_name ? `  ·  driver: ${c.driver_name}` : ""}</Text>
              ) : null}
              <Text style={styles.cDesc}>{c.description}</Text>
              <View style={styles.cActions}>
                <Pressable testID={`c-email-${c.id}`} onPress={() => email(c)} style={styles.act}><Mail size={15} color={colors.card} /><Text style={[styles.actText, { color: colors.card }]}>EMAIL</Text></Pressable>
                <Pressable testID={`c-toggle-${c.id}`} onPress={() => toggle(c)} style={styles.act}>
                  {c.status === "open" ? <CheckCircle2 size={15} color={colors.cash} /> : <RotateCcw size={15} color={colors.muted} />}
                  <Text style={[styles.actText, { color: c.status === "open" ? colors.cash : colors.muted }]}>{c.status === "open" ? "RESOLVE" : "REOPEN"}</Text>
                </Pressable>
                <Pressable testID={`c-del-${c.id}`} onPress={() => del(c.id)} style={styles.act}><Trash2 size={15} color={colors.faint} /></Pressable>
              </View>
            </View>
          );
        })}
      </KeyboardAwareScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  filters: { flexDirection: "row", gap: spacing.sm, paddingHorizontal: spacing.lg, paddingBottom: spacing.sm, alignItems: "center" },
  fChip: { paddingHorizontal: spacing.md, height: 38, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface2 },
  fOn: { backgroundColor: colors.brand, borderColor: colors.brand },
  fText: { color: colors.muted, fontFamily: fonts.displayBold, fontSize: 11 },
  fTextOn: { color: colors.onBrand },
  addBtn: { marginLeft: "auto", width: 44, height: 38, backgroundColor: colors.brand, alignItems: "center", justifyContent: "center" },
  form: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface2, padding: spacing.md, gap: spacing.sm },
  kindRow: { flexDirection: "row", gap: spacing.sm },
  kind: { flex: 1, height: 42, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  kindText: { color: colors.muted, fontFamily: fonts.displayBold, fontSize: 12 },
  input: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, color: colors.onSurface, fontSize: 15, paddingHorizontal: spacing.md, height: 46 },
  saveBtn: { backgroundColor: colors.brand, height: 48, alignItems: "center", justifyContent: "center" },
  saveText: { color: colors.onBrand, fontFamily: fonts.displayBold, fontSize: 14, letterSpacing: 1 },
  empty: { color: colors.faint, textAlign: "center", marginTop: spacing.xl },
  card: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface2, padding: spacing.md, gap: spacing.xs },
  cTop: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  pill: { borderWidth: 1, paddingHorizontal: spacing.sm, paddingVertical: 3 },
  pillText: { fontFamily: fonts.displayBold, fontSize: 10 },
  cDate: { color: colors.faint, fontFamily: fonts.mono, fontSize: 11 },
  resolved: { color: colors.cash, fontFamily: fonts.displayBold, fontSize: 10, marginLeft: "auto" },
  cWho: { color: colors.onSurface2, fontFamily: fonts.displayBold, fontSize: 13, marginTop: 2 },
  cDesc: { color: colors.onSurface2, fontSize: 14, lineHeight: 20 },
  cActions: { flexDirection: "row", gap: spacing.lg, marginTop: spacing.sm, alignItems: "center" },
  act: { flexDirection: "row", alignItems: "center", gap: 5 },
  actText: { fontFamily: fonts.displayBold, fontSize: 11, letterSpacing: 0.5 },
});
