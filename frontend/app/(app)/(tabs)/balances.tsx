import { useCallback, useEffect, useState } from "react";
import { View, Text, StyleSheet, Pressable, TextInput, ActivityIndicator } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { Wallet, ChevronDown, ChevronRight, Plus } from "lucide-react-native";

import { apiGet, mutate, errorMessage } from "@/src/lib/api";
import { useToast } from "@/src/context/ToastContext";
import { todayStr } from "@/src/lib/shifts";
import { colors, fonts, spacing } from "@/src/theme";
import { money } from "@/src/lib/format";

const TYPE_LABEL: Record<string, string> = {
  equipment: "Equipment",
  damage: "Damage",
  adjustment: "Charge",
  payment: "Payment",
  loan: "Cash Loan",
};

type Ledger = { id?: string; date: string; charge_type: string; description: string; amount: number };
type BRow = { driver_name: string; charges: number; payments: number; balance: number; ledger: Ledger[] };
type Data = { rows: BRow[]; total_outstanding: number };

export default function Balances() {
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);

  const [driver, setDriver] = useState("");
  const [kind, setKind] = useState<"payment" | "adjustment">("payment");
  const [amount, setAmount] = useState("");
  const [desc, setDesc] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await apiGet<Data>("/balances");
      setData(r.data);
    } catch (e) {
      toast.show(errorMessage(e), "error");
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const submit = async () => {
    if (!driver.trim() || !(parseFloat(amount) > 0)) {
      toast.show("Enter driver and amount", "error");
      return;
    }
    try {
      const r = await mutate("POST", "/charges", {
        driver_name: driver.trim(),
        charge_type: kind,
        description: desc.trim() || (kind === "payment" ? "Payment" : "Charge"),
        amount: parseFloat(amount),
        date: todayStr(),
      });
      toast.show(r.queued ? "Saved offline — will sync" : kind === "payment" ? "Payment recorded" : "Charge added", r.queued ? "info" : "success");
      setDriver("");
      setAmount("");
      setDesc("");
      if (!r.queued) load();
    } catch (e) {
      toast.show(errorMessage(e), "error");
    }
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.topbar}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
          <Wallet size={20} color={colors.brand} />
          <Text style={styles.h1}>Driver Bills</Text>
        </View>
        <View style={{ alignItems: "flex-end" }}>
          <Text style={styles.outLabel}>OUTSTANDING</Text>
          <Text style={styles.outVal} testID="total-outstanding">{money(data?.total_outstanding || 0)}</Text>
        </View>
      </View>

      <KeyboardAwareScrollView
        bottomOffset={20}
        contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.xxl }}
        testID="balances-list"
      >
        {/* Add form */}
        <View style={styles.form}>
          <View style={styles.toggleRow}>
            <Pressable testID="balance-kind-payment" onPress={() => setKind("payment")} style={[styles.toggle, kind === "payment" && styles.toggleActive]}>
              <Text style={[styles.toggleText, kind === "payment" && styles.toggleTextActive]}>PAYMENT (−)</Text>
            </Pressable>
            <Pressable testID="balance-kind-adjustment" onPress={() => setKind("adjustment")} style={[styles.toggle, kind === "adjustment" && styles.toggleActive]}>
              <Text style={[styles.toggleText, kind === "adjustment" && styles.toggleTextActive]}>CHARGE (+)</Text>
            </Pressable>
          </View>
          <View style={{ flexDirection: "row", gap: spacing.sm, marginTop: spacing.sm }}>
            <TextInput
              testID="balance-driver-input"
              style={[styles.input, { flex: 1 }]}
              placeholder="Driver"
              placeholderTextColor={colors.faint}
              value={driver}
              onChangeText={setDriver}
            />
            <TextInput
              testID="balance-amount-input"
              style={[styles.input, { width: 100, fontFamily: fonts.monoBold }]}
              keyboardType="decimal-pad"
              placeholder="0.00"
              placeholderTextColor={colors.faint}
              value={amount}
              onChangeText={setAmount}
            />
          </View>
          <View style={{ flexDirection: "row", gap: spacing.sm, marginTop: spacing.sm }}>
            <TextInput
              testID="balance-desc-input"
              style={[styles.input, { flex: 1 }]}
              placeholder="Note (optional)"
              placeholderTextColor={colors.faint}
              value={desc}
              onChangeText={setDesc}
            />
            <Pressable testID="balance-submit-btn" onPress={submit} style={styles.addBtn}>
              <Plus size={22} color={colors.onBrand} />
            </Pressable>
          </View>
        </View>

        {loading && <ActivityIndicator color={colors.brand} style={{ marginTop: spacing.xl }} />}
        {!loading && (!data || data.rows.length === 0) && <Text style={styles.empty}>No driver balances yet.</Text>}
        {!loading &&
          data?.rows.map((r) => {
            const open = expanded === r.driver_name;
            return (
              <View key={r.driver_name} style={styles.row} testID={`balance-row-${r.driver_name}`}>
                <Pressable onPress={() => setExpanded(open ? null : r.driver_name)} style={styles.rowHead}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1 }}>
                    {open ? <ChevronDown size={16} color={colors.muted} /> : <ChevronRight size={16} color={colors.muted} />}
                    <Text style={styles.rowName}>{r.driver_name}</Text>
                  </View>
                  <Text style={[styles.rowBal, { color: r.balance > 0 ? colors.orange : colors.cash }]}>{money(r.balance)}</Text>
                </Pressable>
                {open && (
                  <View style={styles.ledger}>
                    {r.ledger.map((l, i) => (
                      <View key={l.id || `${l.date}-${i}`} style={styles.ledgerRow}>
                        <Text style={styles.ledgerText} numberOfLines={1}>
                          <Text style={styles.ledgerDate}>{l.date} </Text>
                          <Text style={styles.ledgerType}>{(TYPE_LABEL[l.charge_type] || l.charge_type).toUpperCase()} </Text>
                          {l.description}
                        </Text>
                        <Text style={[styles.ledgerAmt, { color: l.charge_type === "payment" ? colors.cash : colors.onSurface2 }]}>
                          {l.charge_type === "payment" ? "−" : "+"}{money(l.amount)}
                        </Text>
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

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  topbar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  h1: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 22 },
  outLabel: { color: colors.faint, fontFamily: fonts.displayBold, fontSize: 9, letterSpacing: 1 },
  outVal: { color: colors.orange, fontFamily: fonts.monoBold, fontSize: 18 },
  form: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface2, padding: spacing.md, marginBottom: spacing.lg },
  toggleRow: { flexDirection: "row", borderWidth: 1, borderColor: colors.border },
  toggle: { flex: 1, height: 42, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface },
  toggleActive: { backgroundColor: colors.brand },
  toggleText: { color: colors.muted, fontFamily: fonts.displayBold, fontSize: 12 },
  toggleTextActive: { color: colors.onBrand },
  input: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, color: colors.onSurface, fontSize: 15, paddingHorizontal: spacing.md, height: 48 },
  addBtn: { width: 48, height: 48, backgroundColor: colors.brand, alignItems: "center", justifyContent: "center" },
  empty: { color: colors.faint, textAlign: "center", marginTop: spacing.xl },
  row: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface2, marginBottom: spacing.sm },
  rowHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: spacing.md },
  rowName: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 15 },
  rowBal: { fontFamily: fonts.monoBold, fontSize: 16 },
  ledger: { borderTopWidth: 1, borderTopColor: colors.divider, backgroundColor: colors.surface, paddingHorizontal: spacing.md },
  ledgerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: spacing.sm, gap: spacing.sm },
  ledgerText: { color: colors.muted, fontSize: 12, flex: 1 },
  ledgerDate: { fontFamily: fonts.mono, color: colors.faint },
  ledgerType: { fontFamily: fonts.displayBold, color: colors.onSurface2, fontSize: 11 },
  ledgerAmt: { fontFamily: fonts.mono, fontSize: 12 },
});
