import { useEffect, useState } from "react";
import { View, Text, StyleSheet, Pressable, TextInput, ActivityIndicator, Platform, Linking } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { Camera, Bell, Check } from "lucide-react-native";
import ScreenHeader from "@/src/components/ScreenHeader";
import { useSettings } from "@/src/context/SettingsContext";
import { useToast } from "@/src/context/ToastContext";
import { storage } from "@/src/utils/storage";
import { DEFAULT_REMINDERS, ensureNotificationPermission, getPermissionStatus, scheduleDailyReminders, cancelAllReminders } from "@/src/lib/notifications";
import { colors, fonts, spacing } from "@/src/theme";

const ACCENTS = ["#5FBB2F", "#F59E0B", "#2563EB", "#DC2626", "#9333EA", "#0EA5E9"];
const REMINDERS_KEY = "reminders_enabled";
const fmtTime = (h: number, m: number) => {
  const ampm = h >= 12 ? "PM" : "AM";
  const hh = h % 12 === 0 ? 12 : h % 12;
  return `${hh}:${String(m).padStart(2, "0")} ${ampm}`;
};

export default function SettingsScreen() {
  const { settings, save } = useSettings();
  const toast = useToast();
  const [name, setName] = useState(settings.company_name);
  const [phone, setPhone] = useState(settings.phone);
  const [address, setAddress] = useState(settings.address);
  const [logo, setLogo] = useState(settings.logo_base64);
  const [accent, setAccent] = useState(settings.accent_color);
  const [saving, setSaving] = useState(false);
  const [remindersOn, setRemindersOn] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const webUnsupported = Platform.OS === "web";

  useEffect(() => {
    setName(settings.company_name); setPhone(settings.phone); setAddress(settings.address);
    setLogo(settings.logo_base64); setAccent(settings.accent_color);
  }, [settings]);

  useEffect(() => {
    (async () => {
      if (webUnsupported) return;
      const enabled = await storage.getItem(REMINDERS_KEY, false as any);
      const perm = await getPermissionStatus();
      setRemindersOn(!!enabled && perm.granted);
      setBlocked(!perm.granted && !perm.canAskAgain && !!enabled);
    })();
  }, [webUnsupported]);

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
    const ok = await scheduleDailyReminders();
    await storage.setItem(REMINDERS_KEY, ok as any);
    setRemindersOn(ok); setBlocked(false);
    toast.show(ok ? "Daily reminders on" : "Could not schedule", ok ? "success" : "error");
  };

  const pickLogo = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], base64: true, quality: 0.6 });
    if (!res.canceled && res.assets[0]?.base64) setLogo(`data:image/png;base64,${res.assets[0].base64}`);
  };

  const onSave = async () => {
    setSaving(true);
    const ok = await save({ company_name: name.trim(), phone, address, logo_base64: logo, accent_color: accent });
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
          <Text style={styles.hint}>On-device reminders (work when the app is closed, on a real build):</Text>
          {DEFAULT_REMINDERS.map((r) => (
            <View key={r.id} style={styles.remRow}>
              <Check size={13} color={remindersOn ? colors.cash : colors.faint} />
              <Text style={styles.remTime}>{fmtTime(r.hour, r.minute)}</Text>
              <Text style={styles.remBody} numberOfLines={1}>{r.title.replace(/[☀️]/g, "").trim()}</Text>
            </View>
          ))}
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
  remTitle: { flex: 1, color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 13, letterSpacing: 1 },
  switch: { width: 52, height: 30, borderRadius: 15, backgroundColor: colors.border, padding: 3, justifyContent: "center" },
  switchOn: { backgroundColor: colors.brand },
  knob: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.surface },
  knobOn: { alignSelf: "flex-end", backgroundColor: colors.onBrand },
  remRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  remTime: { color: colors.onSurface, fontFamily: fonts.monoBold, fontSize: 12, width: 68 },
  remBody: { flex: 1, color: colors.muted, fontSize: 12 },
  openSettingsBtn: { borderWidth: 1, borderColor: colors.brand, height: 44, alignItems: "center", justifyContent: "center", marginTop: 4 },
  openSettingsText: { color: colors.brand, fontFamily: fonts.displayBold, fontSize: 12, letterSpacing: 0.5 },
  saveBtn: { backgroundColor: colors.brand, height: 56, alignItems: "center", justifyContent: "center", marginTop: spacing.sm },
  saveText: { color: colors.onBrand, fontFamily: fonts.displayBold, fontSize: 15, letterSpacing: 1 },
});
