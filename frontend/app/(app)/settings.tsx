import { useEffect, useState } from "react";
import { View, Text, StyleSheet, Pressable, TextInput, ActivityIndicator, Platform, Linking, Modal } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { Camera, Bell, Plus, Trash2, X, Pencil } from "lucide-react-native";
import ScreenHeader from "@/src/components/ScreenHeader";
import { useSettings } from "@/src/context/SettingsContext";
import { useToast } from "@/src/context/ToastContext";
import { storage } from "@/src/utils/storage";
import { Reminder, loadReminders, saveReminders, newReminderId, ensureNotificationPermission, getPermissionStatus, scheduleDailyReminders, cancelAllReminders } from "@/src/lib/notifications";
import { colors, fonts, spacing } from "@/src/theme";

const ACCENTS = ["#5FBB2F", "#F59E0B", "#2563EB", "#DC2626", "#9333EA", "#0EA5E9"];
const REMINDERS_KEY = "reminders_enabled";
const fmtTime = (h: number, m: number) => {
  const ampm = h >= 12 ? "PM" : "AM";
  const hh = h % 12 === 0 ? 12 : h % 12;
  return `${hh}:${String(m).padStart(2, "0")} ${ampm}`;
};
const to24 = (h12: number, ampm: "AM" | "PM") => (ampm === "AM" ? (h12 === 12 ? 0 : h12) : (h12 === 12 ? 12 : h12 + 12));

export default function SettingsScreen() {
  const { settings, save } = useSettings();
  const toast = useToast();
  const [name, setName] = useState(settings.company_name);
  const [phone, setPhone] = useState(settings.phone);
  const [address, setAddress] = useState(settings.address);
  const [logo, setLogo] = useState(settings.logo_base64);
  const [accent, setAccent] = useState(settings.accent_color);
  const [taxPct, setTaxPct] = useState(String((settings.sales_tax_pct ?? 0.06) * 100));
  const [cardPct, setCardPct] = useState(String((settings.card_fee_pct ?? 0.04) * 100));
  const [deadheadRate, setDeadheadRate] = useState(String(settings.deadhead_rate ?? 3.5));
  const [saving, setSaving] = useState(false);
  const [remindersOn, setRemindersOn] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [editing, setEditing] = useState<any>(null);
  const webUnsupported = Platform.OS === "web";

  useEffect(() => {
    setName(settings.company_name); setPhone(settings.phone); setAddress(settings.address);
    setLogo(settings.logo_base64); setAccent(settings.accent_color);
    setTaxPct(String((settings.sales_tax_pct ?? 0.06) * 100));
    setCardPct(String((settings.card_fee_pct ?? 0.04) * 100));
    setDeadheadRate(String(settings.deadhead_rate ?? 3.5));
  }, [settings]);

  useEffect(() => {
    (async () => {
      setReminders(await loadReminders());
      if (webUnsupported) return;
      const enabled = await storage.getItem(REMINDERS_KEY, false as any);
      const perm = await getPermissionStatus();
      setRemindersOn(!!enabled && perm.granted);
      setBlocked(!perm.granted && !perm.canAskAgain && !!enabled);
    })();
  }, [webUnsupported]);

  const persistAndReschedule = async (next: Reminder[]) => {
    setReminders(next);
    await saveReminders(next);
    if (remindersOn) await scheduleDailyReminders(next);
  };

  const toggleReminders = async () => {
    if (remindersOn) {
      await cancelAllReminders();
      await storage.setItem(REMINDERS_KEY, false as any);
      setRemindersOn(false); setBlocked(false);
      toast.show("Daily reminders turned off", "info");
      return;
    }
    const perm = await ensureNotificationPermission();
    if (!perm.granted) {
      setBlocked(!perm.canAskAgain);
      toast.show(perm.canAskAgain ? "Notification permission needed" : "Enable notifications in Settings", "error");
      return;
    }
    const ok = await scheduleDailyReminders(reminders);
    await storage.setItem(REMINDERS_KEY, ok as any);
    setRemindersOn(ok); setBlocked(false);
    toast.show(ok ? "Daily reminders on" : "Could not schedule", ok ? "success" : "error");
  };

  const openEdit = (r: Reminder | null) => {
    const base: Reminder = r || { id: newReminderId(), title: "New reminder", body: "", hour: 8, minute: 0, enabled: true, channelId: "reminders" };
    setEditing({ ...base, isNew: !r, h12: base.hour % 12 === 0 ? 12 : base.hour % 12, ampm: base.hour >= 12 ? "PM" : "AM", minuteStr: String(base.minute).padStart(2, "0") });
  };
  const saveEdit = async () => {
    const e = editing;
    const hour = to24(Math.min(12, Math.max(1, parseInt(e.h12) || 12)), e.ampm);
    const minute = Math.min(59, Math.max(0, parseInt(e.minuteStr) || 0));
    const r: Reminder = { id: e.id, title: (e.title || "Reminder").trim(), body: (e.body || "").trim(), hour, minute, enabled: e.enabled, scheduleAware: e.scheduleAware, channelId: "reminders" };
    const exists = reminders.some((x) => x.id === r.id);
    const next = exists ? reminders.map((x) => (x.id === r.id ? r : x)) : [...reminders, r];
    next.sort((a, b) => a.hour * 60 + a.minute - (b.hour * 60 + b.minute));
    await persistAndReschedule(next);
    setEditing(null);
    toast.show("Reminder saved", "success");
  };
  const deleteReminder = async () => {
    await persistAndReschedule(reminders.filter((x) => x.id !== editing.id));
    setEditing(null);
    toast.show("Reminder removed", "info");
  };
  const toggleOne = async (r: Reminder) => {
    await persistAndReschedule(reminders.map((x) => (x.id === r.id ? { ...x, enabled: !x.enabled } : x)));
  };

  const pickLogo = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], base64: true, quality: 0.6 });
    if (!res.canceled && res.assets[0]?.base64) setLogo(`data:image/png;base64,${res.assets[0].base64}`);
  };

  const onSave = async () => {
    setSaving(true);
    const ok = await save({
      company_name: name.trim(), phone, address, logo_base64: logo, accent_color: accent,
      sales_tax_pct: (parseFloat(taxPct) || 0) / 100,
      card_fee_pct: (parseFloat(cardPct) || 0) / 100,
      deadhead_rate: parseFloat(deadheadRate) || 0,
    });
    setSaving(false);
    toast.show(ok ? "Company settings saved" : "Saved offline — will sync", ok ? "success" : "info");
  };

  return (
    <View style={styles.root}>
      <ScreenHeader title="Company Settings" subtitle="Branding & contact info" />
      <KeyboardAwareScrollView bottomOffset={20} contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: 100 }}>
        <View style={styles.logoWrap}>
          {logo ? <Image source={{ uri: logo }} style={styles.logo} contentFit="contain" /> :
            <View style={[styles.logo, styles.logoEmpty]}><Text style={styles.logoEmptyText}>No logo</Text></View>}
          <Pressable testID="settings-logo-btn" onPress={pickLogo} style={styles.logoBtn}>
            <Camera size={16} color={colors.onSurface} /><Text style={styles.logoBtnText}>UPLOAD LOGO</Text>
          </Pressable>
        </View>

        <Field label="COMPANY NAME" value={name} onChange={setName} tid="settings-name" />
        <Field label="PHONE" value={phone} onChange={setPhone} tid="settings-phone" kb="phone-pad" />
        <Field label="ADDRESS" value={address} onChange={setAddress} tid="settings-address" />

        <Text style={styles.label}>ACCENT COLOR</Text>
        <View style={styles.accents}>
          {ACCENTS.map((c) => (
            <Pressable key={c} testID={`accent-${c}`} onPress={() => setAccent(c)} style={[styles.swatch, { backgroundColor: c }, accent === c && styles.swatchOn]} />
          ))}
        </View>
        <Text style={styles.hint}>Accent updates the logo/brand metadata now; full in-app recolor applies on the next app update.</Text>

        <View style={styles.remCard}>
          <View style={styles.remHead}>
            <Text style={styles.remTitle}>PRICING & FEES</Text>
          </View>
          <Text style={styles.hint}>Used to auto-calculate call totals in the Cash Call wizard.</Text>
          <View style={styles.feeRow}>
            <Text style={styles.feeLabel}>MI Sales Tax</Text>
            <View style={styles.feeInputWrap}>
              <TextInput testID="settings-tax-pct" style={styles.feeInput} keyboardType="decimal-pad" value={taxPct} onChangeText={setTaxPct} placeholderTextColor={colors.faint} />
              <Text style={styles.feeUnit}>%</Text>
            </View>
          </View>
          <View style={styles.feeRow}>
            <Text style={styles.feeLabel}>Card Processing Fee</Text>
            <View style={styles.feeInputWrap}>
              <TextInput testID="settings-card-pct" style={styles.feeInput} keyboardType="decimal-pad" value={cardPct} onChangeText={setCardPct} placeholderTextColor={colors.faint} />
              <Text style={styles.feeUnit}>%</Text>
            </View>
          </View>
          <View style={styles.feeRow}>
            <Text style={styles.feeLabel}>Deadhead Rate</Text>
            <View style={styles.feeInputWrap}>
              <Text style={styles.feeUnit}>$</Text>
              <TextInput testID="settings-deadhead-rate" style={styles.feeInput} keyboardType="decimal-pad" value={deadheadRate} onChangeText={setDeadheadRate} placeholderTextColor={colors.faint} />
              <Text style={styles.feeUnit}>/mi</Text>
            </View>
          </View>
        </View>

        <View style={styles.remCard}>
          <View style={styles.remHead}>
            <Bell size={18} color={colors.brand} />
            <Text style={styles.remTitle}>DAILY REMINDERS</Text>
            <Pressable
              testID="reminders-toggle"
              onPress={toggleReminders}
              disabled={webUnsupported}
              style={[styles.switch, remindersOn && styles.switchOn, webUnsupported && { opacity: 0.4 }]}
            >
              <View style={[styles.knob, remindersOn && styles.knobOn]} />
            </Pressable>
          </View>
          <Text style={styles.hint}>On-device reminders (fire when the app is closed, on a real build). Tap one to edit its time.</Text>
          {reminders.map((r) => (
            <Pressable key={r.id} testID={`rem-row-${r.id}`} onPress={() => openEdit(r)} style={styles.remRow}>
              <Pressable testID={`rem-enable-${r.id}`} onPress={() => toggleOne(r)} style={[styles.dot, r.enabled && styles.dotOn]} hitSlop={8} />
              <Text style={[styles.remTime, !r.enabled && styles.remOff]}>{fmtTime(r.hour, r.minute)}</Text>
              <Text style={[styles.remBody, !r.enabled && styles.remOff]} numberOfLines={1}>{r.title}{r.scheduleAware ? " · work days only" : ""}</Text>
              <Pencil size={14} color={colors.faint} />
            </Pressable>
          ))}
          <Pressable testID="rem-add" onPress={() => openEdit(null)} style={styles.remAdd}>
            <Plus size={16} color={colors.brand} /><Text style={styles.remAddText}>ADD REMINDER</Text>
          </Pressable>
          {blocked && (
            <Pressable testID="reminders-open-settings" onPress={() => Linking.openSettings()} style={styles.openSettingsBtn}>
              <Text style={styles.openSettingsText}>OPEN SETTINGS TO ENABLE</Text>
            </Pressable>
          )}
          {webUnsupported && <Text style={styles.hint}>Notifications only work on the phone app, not the web preview.</Text>}
        </View>

        <Pressable testID="settings-save-btn" onPress={onSave} disabled={saving} style={styles.saveBtn}>
          {saving ? <ActivityIndicator color={colors.onBrand} /> : <Text style={styles.saveText}>SAVE SETTINGS</Text>}
        </Pressable>
      </KeyboardAwareScrollView>

      <Modal visible={!!editing} transparent animationType="fade" onRequestClose={() => setEditing(null)}>
        <View style={styles.overlay}>
          <KeyboardAwareScrollView bottomOffset={20} contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: spacing.lg }}>
            <View style={styles.modal} testID="rem-edit-modal">
              <View style={styles.modalHead}>
                <Text style={styles.modalTitle}>{editing?.isNew ? "New Reminder" : "Edit Reminder"}</Text>
                <Pressable testID="rem-edit-close" onPress={() => setEditing(null)} style={styles.closeBtn}><X size={18} color={colors.muted} /></Pressable>
              </View>
              {editing && (
                <>
                  <Text style={styles.label}>LABEL</Text>
                  <TextInput style={styles.input} value={editing.title} onChangeText={(v) => setEditing((e: any) => ({ ...e, title: v }))} placeholder="Reminder name" placeholderTextColor={colors.faint} testID="rem-title" />
                  <Text style={[styles.label, { marginTop: spacing.sm }]}>MESSAGE (optional)</Text>
                  <TextInput style={[styles.input, { height: 64, textAlignVertical: "top", paddingTop: spacing.sm }]} multiline value={editing.body} onChangeText={(v) => setEditing((e: any) => ({ ...e, body: v }))} placeholder="What to remind" placeholderTextColor={colors.faint} testID="rem-body" />
                  <Text style={[styles.label, { marginTop: spacing.sm }]}>TIME</Text>
                  <View style={styles.timeRow}>
                    <TextInput style={styles.timeInput} keyboardType="number-pad" maxLength={2} value={String(editing.h12)} onChangeText={(v) => setEditing((e: any) => ({ ...e, h12: v }))} testID="rem-hour" />
                    <Text style={styles.colon}>:</Text>
                    <TextInput style={styles.timeInput} keyboardType="number-pad" maxLength={2} value={editing.minuteStr} onChangeText={(v) => setEditing((e: any) => ({ ...e, minuteStr: v }))} testID="rem-minute" />
                    <View style={styles.ampmWrap}>
                      {(["AM", "PM"] as const).map((a) => (
                        <Pressable key={a} testID={`rem-${a}`} onPress={() => setEditing((e: any) => ({ ...e, ampm: a }))} style={[styles.ampm, editing.ampm === a && styles.ampmOn]}>
                          <Text style={[styles.ampmText, editing.ampm === a && styles.ampmTextOn]}>{a}</Text>
                        </Pressable>
                      ))}
                    </View>
                  </View>
                  <Pressable testID="rem-enabled" onPress={() => setEditing((e: any) => ({ ...e, enabled: !e.enabled }))} style={styles.optRow}>
                    <Text style={styles.optText}>Enabled</Text>
                    <View style={[styles.switch, editing.enabled && styles.switchOn]}><View style={[styles.knob, editing.enabled && styles.knobOn]} /></View>
                  </Pressable>
                  <Pressable testID="rem-schedaware" onPress={() => setEditing((e: any) => ({ ...e, scheduleAware: !e.scheduleAware }))} style={styles.optRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.optText}>Only on scheduled work days</Text>
                      <Text style={styles.optSub}>Skips days when no driver is scheduled</Text>
                    </View>
                    <View style={[styles.switch, editing.scheduleAware && styles.switchOn]}><View style={[styles.knob, editing.scheduleAware && styles.knobOn]} /></View>
                  </Pressable>
                  <View style={{ flexDirection: "row", gap: spacing.sm, marginTop: spacing.md }}>
                    {!editing.isNew && <Pressable testID="rem-delete" onPress={deleteReminder} style={styles.delBtn}><Trash2 size={18} color={colors.unmarked} /></Pressable>}
                    <Pressable testID="rem-save" onPress={saveEdit} style={styles.saveBtn2}><Text style={styles.saveText}>SAVE</Text></Pressable>
                  </View>
                </>
              )}
            </View>
          </KeyboardAwareScrollView>
        </View>
      </Modal>
    </View>
  );
}

function Field({ label, value, onChange, tid, kb }: any) {
  return (
    <View>
      <Text style={styles.label}>{label}</Text>
      <TextInput style={styles.input} value={value} onChangeText={onChange} testID={tid} keyboardType={kb} placeholderTextColor={colors.faint} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  logoWrap: { alignItems: "center", gap: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface2, padding: spacing.lg },
  logo: { width: 180, height: 70 },
  logoEmpty: { alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.border },
  logoEmptyText: { color: colors.faint, fontFamily: fonts.mono, fontSize: 12 },
  logoBtn: { flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1, borderColor: colors.border, paddingHorizontal: spacing.lg, height: 44 },
  logoBtnText: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 12, letterSpacing: 1 },
  label: { color: colors.faint, fontFamily: fonts.displayBold, fontSize: 10, letterSpacing: 1, marginBottom: 4 },
  input: { backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border, color: colors.onSurface, fontSize: 16, paddingHorizontal: spacing.md, height: 50 },
  accents: { flexDirection: "row", gap: spacing.sm },
  swatch: { width: 44, height: 44, borderWidth: 2, borderColor: colors.border },
  swatchOn: { borderColor: colors.onSurface },
  hint: { color: colors.faint, fontSize: 11 },
  remCard: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface2, padding: spacing.md, gap: spacing.sm },
  remHead: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  feeRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  feeLabel: { flex: 1, color: colors.onSurface, fontSize: 14 },
  feeInputWrap: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, paddingHorizontal: spacing.sm, height: 44 },
  feeInput: { color: colors.onSurface, fontFamily: fonts.monoBold, fontSize: 16, minWidth: 44, textAlign: "center" },
  feeUnit: { color: colors.faint, fontFamily: fonts.mono, fontSize: 13 },
  remTitle: { flex: 1, color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 13, letterSpacing: 1 },
  switch: { width: 52, height: 30, borderRadius: 15, backgroundColor: colors.border, padding: 3, justifyContent: "center" },
  switchOn: { backgroundColor: colors.brand },
  knob: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.surface },
  knobOn: { alignSelf: "flex-end", backgroundColor: colors.onBrand },
  remRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingVertical: 6 },
  dot: { width: 16, height: 16, borderRadius: 8, borderWidth: 1, borderColor: colors.border },
  dotOn: { backgroundColor: colors.cash, borderColor: colors.cash },
  remTime: { color: colors.onSurface, fontFamily: fonts.monoBold, fontSize: 12, width: 68 },
  remBody: { flex: 1, color: colors.muted, fontSize: 12 },
  remOff: { color: colors.faint, textDecorationLine: "line-through" },
  remAdd: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, borderWidth: 1, borderColor: colors.border, height: 42, marginTop: 4 },
  remAddText: { color: colors.brand, fontFamily: fonts.displayBold, fontSize: 12, letterSpacing: 0.5 },
  openSettingsBtn: { borderWidth: 1, borderColor: colors.brand, height: 44, alignItems: "center", justifyContent: "center", marginTop: 4 },
  openSettingsText: { color: colors.brand, fontFamily: fonts.displayBold, fontSize: 12, letterSpacing: 0.5 },
  saveBtn: { backgroundColor: colors.brand, height: 56, alignItems: "center", justifyContent: "center", marginTop: spacing.sm },
  saveText: { color: colors.onBrand, fontFamily: fonts.displayBold, fontSize: 15, letterSpacing: 1 },
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.7)" },
  modal: { backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.borderStrong, padding: spacing.lg },
  modalHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: spacing.sm },
  modalTitle: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 18 },
  closeBtn: { height: 32, width: 32, alignItems: "center", justifyContent: "center" },
  timeRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  timeInput: { width: 60, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, color: colors.onSurface, fontFamily: fonts.monoBold, fontSize: 20, textAlign: "center", height: 52 },
  colon: { color: colors.onSurface, fontFamily: fonts.monoBold, fontSize: 20 },
  ampmWrap: { flexDirection: "row", marginLeft: spacing.sm, borderWidth: 1, borderColor: colors.border },
  ampm: { width: 46, height: 52, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface },
  ampmOn: { backgroundColor: colors.brand },
  ampmText: { color: colors.muted, fontFamily: fonts.displayBold, fontSize: 13 },
  ampmTextOn: { color: colors.onBrand },
  optRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginTop: spacing.md },
  optText: { flex: 1, color: colors.onSurface, fontSize: 15 },
  optSub: { color: colors.faint, fontSize: 11, marginTop: 2 },
  delBtn: { width: 56, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center", height: 56, marginTop: spacing.sm },
  saveBtn2: { flex: 1, backgroundColor: colors.brand, height: 56, alignItems: "center", justifyContent: "center", marginTop: spacing.sm },
});
