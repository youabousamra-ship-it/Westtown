import { useCallback, useEffect, useState } from "react";
import { View, Text, StyleSheet, Pressable, TextInput, ActivityIndicator } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { Plus, Trash2, Camera, Car, MapPin, CheckCircle2 } from "lucide-react-native";
import ScreenHeader from "@/src/components/ScreenHeader";
import { apiGet, mutate, errorMessage } from "@/src/lib/api";
import { useAuth } from "@/src/context/AuthContext";
import { useToast } from "@/src/context/ToastContext";
import { colors, fonts, spacing } from "@/src/theme";
import { money } from "@/src/lib/format";

const REASONS = ["impound", "accident", "private"];
const LIENS = [
  { key: "none", label: "No lien" },
  { key: "notice_sent", label: "Notice sent" },
  { key: "lien_filed", label: "Lien filed" },
  { key: "ready_to_sell", label: "Ready to sell" },
];
const todayStr = () => new Date().toISOString().slice(0, 10);
const BLANK = { vehicle: "", plate: "", vin: "", location: "", daily_rate: "", owner_name: "",
  owner_contact: "", reason: "impound", notes: "", photo_base64: "" };

export default function Storage() {
  const { user } = useAuth();
  const owner = user?.role === "owner";
  const toast = useToast();
  const [rows, setRows] = useState<any[]>([]);
  const [meta, setMeta] = useState<{ stored_count: number; accruing_total: number }>({ stored_count: 0, accruing_total: 0 });
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState<"stored" | "all">("stored");
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<any>({ ...BLANK });
  const [expanded, setExpanded] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await apiGet("/storage", filter === "stored" ? { status: "stored" } : {});
      setRows(r.data?.rows || []);
      setMeta({ stored_count: r.data?.stored_count || 0, accruing_total: r.data?.accruing_total || 0 });
    } catch (e) { toast.show(errorMessage(e), "error"); }
    setLoading(false);
  }, [filter]);
  useEffect(() => { load(); }, [load]);

  const set = (k: string, v: any) => setForm((f: any) => ({ ...f, [k]: v }));
  const num = (v: any) => parseFloat(v) || 0;

  const pickPhoto = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], base64: true, quality: 0.4 });
    if (!res.canceled && res.assets[0]?.base64) set("photo_base64", `data:image/jpeg;base64,${res.assets[0].base64}`);
  };
  const save = async () => {
    if (!form.vehicle.trim()) { toast.show("Vehicle description required", "error"); return; }
    try {
      await mutate("POST", "/storage", { ...form, daily_rate: num(form.daily_rate), entry_date: todayStr() });
      toast.show("Vehicle added", "success");
      setForm({ ...BLANK }); setShowForm(false); load();
    } catch (e) { toast.show(errorMessage(e), "error"); }
  };
  const release = async (id: string) => { await mutate("PATCH", `/storage/${id}`, { status: "released" }); load(); };
  const setLien = async (id: string, lien_status: string) => { await mutate("PATCH", `/storage/${id}`, { lien_status }); load(); };
  const del = async (id: string) => { await mutate("DELETE", `/storage/${id}`); load(); };

  const F = (label: string, key: string, opts: any = {}) => (
    <View style={{ flex: opts.flex || 1 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput style={styles.input} value={String(form[key] ?? "")} onChangeText={(v) => set(key, v)} keyboardType={opts.kb} placeholder={opts.ph} placeholderTextColor={colors.faint} testID={`storage-${key}`} />
    </View>
  );

  if (showForm) {
    return (
      <View style={styles.root}>
        <ScreenHeader title="Store Vehicle" />
        <KeyboardAwareScrollView bottomOffset={20} contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm, paddingBottom: 100 }}>
          {F("VEHICLE (year make model)", "vehicle", { ph: "2015 Honda Civic" })}
          <View style={styles.row}>{F("PLATE", "plate")}{F("VIN", "vin")}</View>
          {F("LOCATION (row / space)", "location", { ph: "Row B — 12" })}
          <View style={styles.row}>{F("DAILY RATE $", "daily_rate", { kb: "decimal-pad" })}
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>REASON</Text>
              <View style={styles.pillRow}>
                {REASONS.map((r) => (
                  <Pressable key={r} onPress={() => set("reason", r)} style={[styles.pill, form.reason === r && styles.pillOn]}>
                    <Text style={[styles.pillText, form.reason === r && styles.pillTextOn]}>{r}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          </View>
          <View style={styles.row}>{F("OWNER NAME", "owner_name")}{F("OWNER CONTACT", "owner_contact")}</View>
          {F("NOTES", "notes")}
          <Pressable testID="storage-photo" onPress={pickPhoto} style={styles.photoBtn}><Camera size={16} color={colors.onSurface} /><Text style={styles.photoText}>{form.photo_base64 ? "ENTRY PHOTO ✓" : "ADD ENTRY PHOTO"}</Text></Pressable>
          <View style={{ flexDirection: "row", gap: spacing.sm, marginTop: spacing.md }}>
            <Pressable testID="storage-cancel" onPress={() => setShowForm(false)} style={styles.cancelBtn}><Text style={styles.cancelText}>CANCEL</Text></Pressable>
            <Pressable testID="storage-save-btn" onPress={save} style={styles.saveBtn}><Text style={styles.saveText}>SAVE</Text></Pressable>
          </View>
        </KeyboardAwareScrollView>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <ScreenHeader title="Storage Yard" subtitle={`${meta.stored_count} on lot · ${money(meta.accruing_total)} accruing`} />
      <Pressable testID="storage-add-btn" onPress={() => { setForm({ ...BLANK }); setShowForm(true); }} style={styles.addBar}>
        <Plus size={18} color={colors.onBrand} /><Text style={styles.addBarText}>STORE VEHICLE</Text>
      </Pressable>
      <View style={styles.filterRow}>
        {(["stored", "all"] as const).map((f) => (
          <Pressable key={f} testID={`storage-filter-${f}`} onPress={() => setFilter(f)} style={[styles.filterChip, filter === f && styles.filterOn]}>
            <Text style={[styles.filterText, filter === f && styles.filterTextOn]}>{f === "stored" ? "ON LOT" : "ALL"}</Text>
          </Pressable>
        ))}
      </View>
      <KeyboardAwareScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm, paddingBottom: 60 }} testID="storage-list">
        {loading && <ActivityIndicator color={colors.brand} />}
        {!loading && rows.length === 0 && <Text style={styles.empty}>No vehicles in storage.</Text>}
        {rows.map((s) => {
          const isOpen = expanded === s.id;
          const released = s.status === "released";
          return (
            <View key={s.id} style={styles.card} testID={`storage-row-${s.id}`}>
              <Pressable onPress={() => setExpanded(isOpen ? null : s.id)}>
                <View style={styles.cardTop}>
                  {s.photo_base64 ? <Image source={{ uri: s.photo_base64 }} style={styles.photo} contentFit="cover" /> : <View style={[styles.photo, styles.photoPlaceholder]}><Car size={22} color={colors.faint} /></View>}
                  <View style={{ flex: 1 }}>
                    <Text style={styles.name}>{s.vehicle || "Vehicle"}</Text>
                    <Text style={styles.meta}>{[s.plate, s.vin].filter(Boolean).join(" · ") || "—"}</Text>
                    <View style={styles.drvRow}><MapPin size={11} color={colors.muted} /><Text style={styles.drvText}>{s.location || "Unassigned"}</Text></View>
                  </View>
                  <View style={{ alignItems: "flex-end" }}>
                    <Text style={styles.fee}>{money(s.accrued_fee)}</Text>
                    <Text style={styles.days}>{s.days_stored}d{released ? " · OUT" : ""}</Text>
                  </View>
                </View>
              </Pressable>
              <View style={styles.badges}>
                <Badge text={s.reason} />
                <Badge text={LIENS.find((l) => l.key === s.lien_status)?.label || "No lien"} color={s.lien_status === "ready_to_sell" ? colors.orange : undefined} />
                {released && <Badge text="RELEASED" color={colors.cash} />}
              </View>
              {isOpen && (
                <View style={styles.expWrap}>
                  {s.owner_name || s.owner_contact ? <Text style={styles.detail}>Owner: {s.owner_name} {s.owner_contact}</Text> : null}
                  {s.notes ? <Text style={styles.detail}>{s.notes}</Text> : null}
                  <Text style={styles.detail}>Entered {s.entry_date}{released ? ` · Released ${s.release_date}` : ""} · {money(s.daily_rate)}/day</Text>
                  <Text style={styles.lienLabel}>LIEN PROCESS</Text>
                  <View style={styles.pillRow}>
                    {LIENS.map((l) => (
                      <Pressable key={l.key} testID={`lien-${l.key}-${s.id}`} onPress={() => setLien(s.id, l.key)} style={[styles.pill, s.lien_status === l.key && styles.pillOn]}>
                        <Text style={[styles.pillText, s.lien_status === l.key && styles.pillTextOn]}>{l.label}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <View style={{ flexDirection: "row", gap: spacing.sm, marginTop: spacing.sm }}>
                    {!released && <Pressable testID={`release-${s.id}`} onPress={() => release(s.id)} style={styles.releaseBtn}><CheckCircle2 size={16} color={colors.onBrand} /><Text style={styles.saveText}>RELEASE</Text></Pressable>}
                    {owner && <Pressable testID={`storage-del-${s.id}`} onPress={() => del(s.id)} style={styles.delBtn}><Trash2 size={16} color={colors.unmarked} /></Pressable>}
                  </View>
                </View>
              )}
            </View>
          );
        })}
      </KeyboardAwareScrollView>
    </View>
  );
}

function Badge({ text, color }: any) {
  return (
    <View style={[styles.badge, color ? { borderColor: color } : null]}>
      <Text style={[styles.badgeText, color ? { color } : null]}>{String(text).replace(/_/g, " ")}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  addBar: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, backgroundColor: colors.brand, height: 52, marginHorizontal: spacing.lg },
  addBarText: { color: colors.onBrand, fontFamily: fonts.displayBold, fontSize: 14, letterSpacing: 1 },
  filterRow: { flexDirection: "row", gap: spacing.sm, paddingHorizontal: spacing.lg, paddingTop: spacing.md },
  filterChip: { flex: 1, height: 38, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface2, alignItems: "center", justifyContent: "center" },
  filterOn: { backgroundColor: colors.brand, borderColor: colors.brand },
  filterText: { color: colors.muted, fontFamily: fonts.displayBold, fontSize: 11, letterSpacing: 0.5 },
  filterTextOn: { color: colors.onBrand },
  empty: { color: colors.faint, textAlign: "center", marginTop: spacing.xl },
  card: { backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border, padding: spacing.md },
  cardTop: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  photo: { width: 48, height: 48, borderWidth: 1, borderColor: colors.border },
  photoPlaceholder: { alignItems: "center", justifyContent: "center", backgroundColor: colors.surface },
  name: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 15 },
  meta: { color: colors.muted, fontFamily: fonts.mono, fontSize: 11, marginTop: 2 },
  drvRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 },
  drvText: { color: colors.muted, fontFamily: fonts.displayBold, fontSize: 11 },
  fee: { color: colors.onSurface, fontFamily: fonts.monoBold, fontSize: 16 },
  days: { color: colors.faint, fontFamily: fonts.mono, fontSize: 10, marginTop: 2 },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginTop: spacing.sm },
  badge: { borderWidth: 1, borderColor: colors.border, paddingHorizontal: spacing.sm, paddingVertical: 5 },
  badgeText: { color: colors.muted, fontFamily: fonts.displayBold, fontSize: 10, textTransform: "uppercase" },
  expWrap: { marginTop: spacing.md, gap: 6, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.md },
  detail: { color: colors.onSurface2, fontSize: 12 },
  lienLabel: { color: colors.faint, fontFamily: fonts.displayBold, fontSize: 10, letterSpacing: 1, marginTop: spacing.sm },
  pillRow: { flexDirection: "row", flexWrap: "wrap", gap: 4 },
  pill: { borderWidth: 1, borderColor: colors.border, paddingHorizontal: spacing.sm, paddingVertical: 6 },
  pillOn: { backgroundColor: colors.brand, borderColor: colors.brand },
  pillText: { color: colors.muted, fontFamily: fonts.display, fontSize: 11, textTransform: "capitalize" },
  pillTextOn: { color: colors.onBrand },
  releaseBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: colors.brand, height: 46 },
  delBtn: { width: 54, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center", height: 46 },
  label: { color: colors.faint, fontFamily: fonts.displayBold, fontSize: 10, letterSpacing: 1, marginBottom: 4, marginTop: 4 },
  row: { flexDirection: "row", gap: spacing.sm },
  input: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, color: colors.onSurface, fontSize: 15, paddingHorizontal: spacing.md, height: 46 },
  photoBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, borderWidth: 1, borderColor: colors.border, height: 46, marginTop: spacing.sm },
  photoText: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 11 },
  cancelBtn: { flex: 1, borderWidth: 1, borderColor: colors.border, height: 54, alignItems: "center", justifyContent: "center" },
  cancelText: { color: colors.muted, fontFamily: fonts.displayBold, fontSize: 14 },
  saveBtn: { flex: 2, backgroundColor: colors.brand, height: 54, alignItems: "center", justifyContent: "center" },
  saveText: { color: colors.onBrand, fontFamily: fonts.displayBold, fontSize: 14, letterSpacing: 1 },
});
