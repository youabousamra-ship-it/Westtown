import { useState } from "react";
import { View, Text, StyleSheet, Pressable, TextInput, ActivityIndicator } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useRouter } from "expo-router";
import { X, UserCog, Package, MoreHorizontal } from "lucide-react-native";

import { mutate, errorMessage } from "@/src/lib/api";
import { useLedger } from "@/src/context/LedgerContext";
import { useToast } from "@/src/context/ToastContext";
import { currentShiftKey } from "@/src/lib/shifts";
import { colors, fonts, spacing } from "@/src/theme";

const TYPES = [
  { key: "loan", label: "Loan", Icon: UserCog, note: "Employee borrows cash (added to their bill)" },
  { key: "supplies", label: "Supplies", Icon: Package, note: "Cash to buy supplies" },
  { key: "other", label: "Other", Icon: MoreHorizontal, note: "Pay out to someone else" },
] as const;

export default function PayoutModal() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const { date, shift, driverSuggestions, load } = useLedger();

  const [type, setType] = useState<"loan" | "supplies" | "other">("loan");
  const [recipient, setRecipient] = useState("");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [saving, setSaving] = useState(false);

  const active = TYPES.find((t) => t.key === type)!;

  const submit = async () => {
    if (!(parseFloat(amount) > 0)) {
      toast.show("Enter an amount", "error");
      return;
    }
    if (type === "loan" && !recipient.trim()) {
      toast.show("Loans need the employee name", "error");
      return;
    }
    setSaving(true);
    try {
      const r = await mutate("POST", "/payouts", {
        payout_type: type,
        recipient: recipient.trim(),
        description: description.trim(),
        amount: parseFloat(amount),
        date,
        shift: shift === "all" ? currentShiftKey() : shift,
      });
      toast.show(r.queued ? "Saved offline — will sync" : "Payout recorded", r.queued ? "info" : "success");
      if (!r.queued) await load();
      router.back();
    } catch (e) {
      toast.show(errorMessage(e), "error");
    }
    setSaving(false);
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top + spacing.sm }]}>
      <View style={styles.header}>
        <Text style={styles.title}>Cash Payout</Text>
        <Pressable testID="payout-close" onPress={() => router.back()} style={styles.closeBtn}>
          <X size={22} color={colors.onSurface} />
        </Pressable>
      </View>
      <Text style={styles.desc}>Record cash leaving the drawer.</Text>

      <KeyboardAwareScrollView bottomOffset={90} contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: 140 }}>
        <View style={styles.toggleRow}>
          {TYPES.map((t) => {
            const on = type === t.key;
            return (
              <Pressable
                key={t.key}
                testID={`payout-type-${t.key}`}
                onPress={() => setType(t.key)}
                style={[styles.toggle, on && styles.toggleActive]}
              >
                <t.Icon size={15} color={on ? colors.onBrand : colors.muted} />
                <Text style={[styles.toggleText, on && styles.toggleTextActive]}>{t.label}</Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={styles.note}>{active.note}</Text>

        <Text style={styles.label}>{type === "loan" ? "EMPLOYEE" : "PAID TO (OPTIONAL)"}</Text>
        <TextInput
          testID="payout-recipient-input"
          style={styles.input}
          placeholder={type === "loan" ? "Employee name" : "Name / store"}
          placeholderTextColor={colors.faint}
          value={recipient}
          onChangeText={setRecipient}
        />
        {driverSuggestions.length > 0 && (
          <View style={styles.chipWrap}>
            {driverSuggestions.map((d) => (
              <Pressable key={d} onPress={() => setRecipient(d)} style={styles.miniChip}>
                <Text style={styles.miniChipText}>{d}</Text>
              </Pressable>
            ))}
          </View>
        )}

        <Text style={styles.label}>NOTE</Text>
        <TextInput
          testID="payout-description-input"
          style={styles.input}
          placeholder="What for (note)"
          placeholderTextColor={colors.faint}
          value={description}
          onChangeText={setDescription}
        />

        <Text style={styles.label}>AMOUNT</Text>
        <TextInput
          testID="payout-amount-input"
          style={[styles.input, { fontFamily: fonts.monoBold }]}
          keyboardType="decimal-pad"
          placeholder="0.00"
          placeholderTextColor={colors.faint}
          value={amount}
          onChangeText={setAmount}
        />
      </KeyboardAwareScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.md }]}>
        <Pressable testID="payout-submit-btn" onPress={submit} disabled={saving} style={styles.submit}>
          {saving ? <ActivityIndicator color={colors.onBrand} /> : <Text style={styles.submitText}>RECORD PAYOUT</Text>}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg },
  title: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 24 },
  closeBtn: { height: 40, width: 40, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.border },
  desc: { color: colors.muted, fontSize: 13, paddingHorizontal: spacing.lg, marginTop: spacing.xs },
  toggleRow: { flexDirection: "row", borderWidth: 1, borderColor: colors.border },
  toggle: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, height: 48, backgroundColor: colors.surface2 },
  toggleActive: { backgroundColor: colors.brand },
  toggleText: { color: colors.muted, fontFamily: fonts.displayBold, fontSize: 12 },
  toggleTextActive: { color: colors.onBrand },
  note: { color: colors.faint, fontSize: 12 },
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
  miniChipText: { color: colors.onSurface2, fontFamily: fonts.display, fontSize: 13 },
  footer: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: colors.border },
  submit: { backgroundColor: colors.brand, height: 56, alignItems: "center", justifyContent: "center" },
  submitText: { color: colors.onBrand, fontFamily: fonts.displayBold, fontSize: 15, letterSpacing: 1 },
});
