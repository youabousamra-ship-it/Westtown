import { useState } from "react";
import { View, Text, StyleSheet, Pressable, TextInput, ActivityIndicator } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useRouter } from "expo-router";
import { X, Wrench, AlertTriangle, ChevronLeft, ChevronRight } from "lucide-react-native";

import { mutate, errorMessage } from "@/src/lib/api";
import { useLedger } from "@/src/context/LedgerContext";
import { useToast } from "@/src/context/ToastContext";
import { todayStr, addDays, prettyDate } from "@/src/lib/shifts";
import { colors, fonts, spacing } from "@/src/theme";

export default function ChargeModal() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const { equipment, driverSuggestions } = useLedger();

  const [driver, setDriver] = useState("");
  const [type, setType] = useState<"equipment" | "damage">("equipment");
  const [item, setItem] = useState("");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayStr());
  const [saving, setSaving] = useState(false);

  const pickItem = (name: string, price?: number) => {
    setItem(name);
    setDescription(name);
    if (price && price > 0 && (!amount || parseFloat(amount) === 0)) setAmount(String(price));
  };

  const submit = async () => {
    if (!driver.trim() || !(parseFloat(amount) > 0)) {
      toast.show("Enter a driver and amount", "error");
      return;
    }
    setSaving(true);
    try {
      const r = await mutate("POST", "/charges", {
        driver_name: driver.trim(),
        charge_type: type,
        description: description.trim(),
        amount: parseFloat(amount),
        date,
      });
      toast.show(r.queued ? "Saved offline — will sync" : "Charge added", r.queued ? "info" : "success");
      router.back();
    } catch (e) {
      toast.show(errorMessage(e), "error");
    }
    setSaving(false);
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top + spacing.sm }]}>
      <View style={styles.header}>
        <Text style={styles.title}>Charge a Driver</Text>
        <Pressable testID="charge-close" onPress={() => router.back()} style={styles.closeBtn}>
          <X size={22} color={colors.onSurface} />
        </Pressable>
      </View>
      <Text style={styles.desc}>Equipment they bought or damages they owe — deducted on payday.</Text>

      <KeyboardAwareScrollView bottomOffset={90} contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: 140 }}>
        <View style={styles.toggleRow}>
          <Pressable
            testID="charge-type-equipment"
            onPress={() => setType("equipment")}
            style={[styles.toggle, type === "equipment" && styles.toggleActive]}
          >
            <Wrench size={16} color={type === "equipment" ? colors.onBrand : colors.muted} />
            <Text style={[styles.toggleText, type === "equipment" && styles.toggleTextActive]}>EQUIPMENT</Text>
          </Pressable>
          <Pressable
            testID="charge-type-damage"
            onPress={() => setType("damage")}
            style={[styles.toggle, type === "damage" && styles.toggleDamage]}
          >
            <AlertTriangle size={16} color={type === "damage" ? colors.onSurface : colors.muted} />
            <Text style={[styles.toggleText, type === "damage" && { color: colors.onSurface }]}>DAMAGE</Text>
          </Pressable>
        </View>

        <Text style={styles.label}>DRIVER</Text>
        <TextInput
          testID="charge-driver-input"
          style={styles.input}
          placeholder="Driver name"
          placeholderTextColor={colors.faint}
          value={driver}
          onChangeText={setDriver}
        />
        {driverSuggestions.length > 0 && (
          <View style={styles.chipWrap}>
            {driverSuggestions.map((d) => (
              <Pressable key={d} onPress={() => setDriver(d)} style={styles.miniChip}>
                <Text style={styles.miniChipText}>{d}</Text>
              </Pressable>
            ))}
          </View>
        )}

        {type === "equipment" && equipment.length > 0 && (
          <>
            <Text style={styles.label}>EQUIPMENT ITEM (OPTIONAL)</Text>
            <View style={styles.chipWrap}>
              {equipment.map((eq) => (
                <Pressable
                  key={eq.id}
                  testID={`charge-equipment-${eq.name}`}
                  onPress={() => pickItem(eq.name, eq.price)}
                  style={[styles.miniChip, item === eq.name && styles.miniChipActive]}
                >
                  <Text style={[styles.miniChipText, item === eq.name && styles.onActive]}>{eq.name}</Text>
                </Pressable>
              ))}
            </View>
          </>
        )}

        <Text style={styles.label}>DESCRIPTION</Text>
        <TextInput
          testID="charge-description-input"
          style={styles.input}
          placeholder={type === "damage" ? "What was damaged" : "Item / note"}
          placeholderTextColor={colors.faint}
          value={description}
          onChangeText={setDescription}
        />

        <View style={styles.row2}>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>AMOUNT</Text>
            <TextInput
              testID="charge-amount-input"
              style={[styles.input, { fontFamily: fonts.monoBold }]}
              keyboardType="decimal-pad"
              placeholder="0.00"
              placeholderTextColor={colors.faint}
              value={amount}
              onChangeText={setAmount}
            />
          </View>
          <View style={{ flex: 1.4 }}>
            <Text style={styles.label}>DATE</Text>
            <View style={styles.dateStepper}>
              <Pressable onPress={() => setDate(addDays(date, -1))} style={styles.stepBtn}>
                <ChevronLeft size={18} color={colors.onSurface} />
              </Pressable>
              <Text style={styles.dateText}>{prettyDate(date)}</Text>
              <Pressable onPress={() => setDate(addDays(date, 1))} style={styles.stepBtn}>
                <ChevronRight size={18} color={colors.onSurface} />
              </Pressable>
            </View>
          </View>
        </View>
      </KeyboardAwareScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.md }]}>
        <Pressable testID="charge-submit-btn" onPress={submit} disabled={saving} style={styles.submit}>
          {saving ? <ActivityIndicator color={colors.onBrand} /> : <Text style={styles.submitText}>ADD CHARGE</Text>}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.lg,
  },
  title: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 24 },
  closeBtn: { height: 40, width: 40, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.border },
  desc: { color: colors.muted, fontSize: 13, paddingHorizontal: spacing.lg, marginTop: spacing.xs },
  toggleRow: { flexDirection: "row", borderWidth: 1, borderColor: colors.border },
  toggle: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, height: 48, backgroundColor: colors.surface2 },
  toggleActive: { backgroundColor: colors.brand },
  toggleDamage: { backgroundColor: colors.unmarked },
  toggleText: { color: colors.muted, fontFamily: fonts.displayBold, fontSize: 12, letterSpacing: 0.5 },
  toggleTextActive: { color: colors.onBrand },
  label: { color: colors.faint, fontFamily: fonts.displayBold, fontSize: 11, letterSpacing: 1 },
  input: {
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.onSurface,
    fontSize: 16,
    paddingHorizontal: spacing.md,
    height: 52,
  },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  miniChip: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface2, paddingHorizontal: spacing.md, height: 40, justifyContent: "center" },
  miniChipActive: { backgroundColor: colors.brand, borderColor: colors.brand },
  miniChipText: { color: colors.onSurface2, fontFamily: fonts.display, fontSize: 13 },
  onActive: { color: colors.onBrand },
  row2: { flexDirection: "row", gap: spacing.md },
  dateStepper: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface2, height: 52 },
  stepBtn: { width: 40, height: 52, alignItems: "center", justifyContent: "center" },
  dateText: { flex: 1, textAlign: "center", color: colors.onSurface, fontFamily: fonts.mono, fontSize: 12 },
  footer: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: colors.border },
  submit: { backgroundColor: colors.brand, height: 56, alignItems: "center", justifyContent: "center" },
  submitText: { color: colors.onBrand, fontFamily: fonts.displayBold, fontSize: 15, letterSpacing: 1 },
});
