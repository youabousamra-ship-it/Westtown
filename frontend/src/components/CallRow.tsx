import { useEffect, useState } from "react";
import { View, Text, Pressable, StyleSheet, TextInput, ScrollView, Alert } from "react-native";
import {
  Banknote,
  CreditCard,
  ScrollText,
  XCircle,
  Trash2,
  BatteryCharging,
  Check,
  Clock,
  Undo2,
  Pencil,
  CloudOff,
} from "lucide-react-native";
import { colors, fonts, spacing } from "@/src/theme";
import { money } from "@/src/lib/format";
import { useSettings } from "@/src/context/SettingsContext";
import type { Entry } from "@/src/context/LedgerContext";

const REASON_CHIPS = ["Truck down", "Unavailable", "Closer unit", "Shift change"];

const PM = {
  cash: { label: "CASH", color: colors.cash, bg: colors.cashBg },
  card: { label: "CARD", color: colors.card, bg: colors.cardBg },
  check: { label: "CHECK", color: colors.check, bg: colors.checkBg },
};

function QuickBtn({
  testID,
  onPress,
  color,
  bg,
  children,
}: {
  testID: string;
  onPress: () => void;
  color: string;
  bg: string;
  children: React.ReactNode;
}) {
  return (
    <Pressable testID={testID} onPress={onPress} style={[styles.qbtn, { backgroundColor: bg, borderColor: color }]}>
      {children}
    </Pressable>
  );
}

export default function CallRow({
  entry: e,
  onMark,
  onDelete,
  drivers = [],
  services = [],
}: {
  entry: Entry;
  onMark: (id: string, updates: Partial<Entry>) => void;
  onDelete: (id: string) => void;
  drivers?: string[];
  services?: string[];
}) {
  const [editing, setEditing] = useState(false);
  const [val, setVal] = useState(String(e.amount));
  useEffect(() => setVal(String(e.amount)), [e.amount]);
  const [driverEditing, setDriverEditing] = useState(false);
  const [nameVal, setNameVal] = useState(e.driver_name);
  useEffect(() => setNameVal(e.driver_name), [e.driver_name]);
  const [pendingDriver, setPendingDriver] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [serviceEditing, setServiceEditing] = useState(false);
  const [svcVal, setSvcVal] = useState(e.service || "");
  useEffect(() => setSvcVal(e.service || ""), [e.service]);
  const { settings } = useSettings();
  const feePct = settings.card_fee_pct ?? 0.04;
  const feePctLabel = `${Math.round(feePct * 100)}%`;

  const chooseDriver = (name?: string) => {
    const n = (name ?? nameVal).trim();
    setDriverEditing(false);
    if (!n || n === e.driver_name) {
      setNameVal(e.driver_name);
      return;
    }
    setPendingDriver(n);
    setReason("");
  };

  const confirmReassign = (skip?: boolean) => {
    if (!pendingDriver) return;
    onMark(e.id, { driver_name: pendingDriver, reassign_reason: skip ? "" : reason.trim() });
    setPendingDriver(null);
    setReason("");
  };

  const cancelReassign = () => {
    setPendingDriver(null);
    setReason("");
    setNameVal(e.driver_name);
  };

  const saveService = (svc?: string) => {
    const s = (svc ?? svcVal).trim();
    setServiceEditing(false);
    if (s !== (e.service || "")) onMark(e.id, { service: s });
    else setSvcVal(e.service || "");
  };

  const saveAmount = () => {
    setEditing(false);
    const n = parseFloat(val);
    if (!isNaN(n) && n !== e.amount) onMark(e.id, { amount: n });
    else setVal(String(e.amount));
  };

  const isBattery = e.entry_type === "battery";

  return (
    <View style={[styles.card, e.status === "open" && styles.cardOpen]} testID={`entry-row-${e.id}`}>
      <View style={styles.topRow}>
        <View style={{ flex: 1, paddingRight: spacing.sm }}>
          {pendingDriver ? (
            <View style={{ gap: 8 }}>
              <Text style={styles.reassignLabel}>
                Reassign {e.driver_name} → {pendingDriver}. Why?
              </Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.chipScroll}>
                {REASON_CHIPS.map((rc) => {
                  const on = reason === rc;
                  return (
                    <Pressable key={rc} testID={`reason-chip-${e.id}-${rc}`} onPress={() => setReason(rc)} style={[styles.pickChip, on && styles.pickChipOn]}>
                      <Text style={[styles.pickChipText, on && { color: colors.onBrand }]}>{rc}</Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
              <TextInput
                testID={`reason-input-${e.id}`}
                value={reason}
                onChangeText={setReason}
                placeholder="Optional note"
                placeholderTextColor={colors.faint}
                style={styles.editInput}
              />
              <View style={styles.reassignBtns}>
                <Pressable testID={`reassign-save-${e.id}`} onPress={() => confirmReassign(false)} style={styles.saveBtn}>
                  <Text style={styles.saveBtnText}>SAVE</Text>
                </Pressable>
                <Pressable testID={`reassign-skip-${e.id}`} onPress={() => confirmReassign(true)} style={styles.skipBtn}>
                  <Text style={styles.skipBtnText}>SKIP</Text>
                </Pressable>
                <Pressable testID={`reassign-cancel-${e.id}`} onPress={cancelReassign} style={styles.skipBtn}>
                  <Text style={styles.skipBtnText}>CANCEL</Text>
                </Pressable>
              </View>
            </View>
          ) : driverEditing ? (
            <View style={{ gap: 6 }}>
              <TextInput
                testID={`driver-input-${e.id}`}
                autoFocus
                value={nameVal}
                onChangeText={setNameVal}
                onSubmitEditing={() => chooseDriver()}
                placeholder="Driver name"
                placeholderTextColor={colors.faint}
                style={styles.editInput}
              />
              {drivers.length > 0 && (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.chipScroll}>
                  {drivers.filter((d) => d !== e.driver_name).map((d) => (
                    <Pressable key={d} testID={`driver-pick-${e.id}-${d}`} onPress={() => chooseDriver(d)} style={styles.pickChip}>
                      <Text style={styles.pickChipText}>{d}</Text>
                    </Pressable>
                  ))}
                </ScrollView>
              )}
            </View>
          ) : (
            <Pressable testID={`driver-edit-${e.id}`} onPress={() => setDriverEditing(true)} style={styles.nameRow} hitSlop={4}>
              {isBattery && <BatteryCharging size={16} color={colors.battery} />}
              <Text style={styles.driver} numberOfLines={1}>
                {e.driver_name || "—"}
              </Text>
              <Pencil size={11} color={colors.faint} />
              {e.pending && <CloudOff size={13} color={colors.faint} />}
            </Pressable>
          )}
          {isBattery ? (
            <Text style={styles.batteryTag}>BATTERY SALE</Text>
          ) : serviceEditing ? (
            <View style={{ gap: 6, marginTop: 6 }}>
              <TextInput
                testID={`service-input-${e.id}`}
                autoFocus
                value={svcVal}
                onChangeText={setSvcVal}
                onSubmitEditing={() => saveService()}
                placeholder="Service (e.g. Tow, Tire, Jumpstart, Fuel)"
                placeholderTextColor={colors.faint}
                style={styles.editInput}
              />
              {services.length > 0 && (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.chipScroll}>
                  {services.filter((s) => s !== e.service).map((s) => (
                    <Pressable key={s} testID={`service-pick-${e.id}-${s}`} onPress={() => saveService(s)} style={styles.pickChip}>
                      <Text style={styles.pickChipText}>{s}</Text>
                    </Pressable>
                  ))}
                </ScrollView>
              )}
            </View>
          ) : (
            <Pressable testID={`service-edit-${e.id}`} onPress={() => setServiceEditing(true)} style={styles.subRow} hitSlop={4}>
              <Text style={styles.sub} numberOfLines={1}>
                {e.service ? e.service : "Set service"}
                {e.provider ? `  ·  ${e.provider}` : ""}
              </Text>
              <Pencil size={10} color={colors.faint} />
            </Pressable>
          )}
          {(e.customer_phone || e.ticket) ? (
            <Text style={styles.meta} numberOfLines={1}>
              {e.customer_phone || ""}
              {e.ticket ? `  #${e.ticket}` : ""}
            </Text>
          ) : null}
          {e.reassignments && e.reassignments.length > 0 ? (
            <Text style={styles.reassignNote} numberOfLines={2}>
              ↔ {e.reassignments[e.reassignments.length - 1].from} → {e.reassignments[e.reassignments.length - 1].to}
              {e.reassignments[e.reassignments.length - 1].reason ? ` · ${e.reassignments[e.reassignments.length - 1].reason}` : ""}
              {` (${e.reassignments[e.reassignments.length - 1].by})`}
              {e.reassignments.length > 1 ? `  +${e.reassignments.length - 1} more` : ""}
            </Text>
          ) : null}
        </View>

        <View style={{ alignItems: "flex-end" }}>
          {editing ? (
            <TextInput
              testID={`amount-input-${e.id}`}
              autoFocus
              keyboardType="decimal-pad"
              value={val}
              onChangeText={setVal}
              onBlur={saveAmount}
              onSubmitEditing={saveAmount}
              style={styles.amountInput}
            />
          ) : (
            <Pressable
              testID={`amount-edit-${e.id}`}
              onPress={() => setEditing(true)}
              style={styles.amountBtn}
            >
              <Text style={styles.amount}>{money(e.amount)}</Text>
              <Pencil size={12} color={colors.faint} />
            </Pressable>
          )}
          {e.status === "paid" && e.payment_method === "card" && (
            <Pressable
              testID={`card-fee-toggle-${e.id}`}
              onPress={() => onMark(e.id, { card_fee: e.card_fee === false })}
              hitSlop={6}
            >
              {e.card_fee === false ? (
                <Text style={styles.feeOff}>no card fee · tap to add</Text>
              ) : (
                <Text style={styles.fee}>
                  +{feePctLabel} {money(e.amount * feePct)} = {money(e.amount * (1 + feePct))} · tap to waive
                </Text>
              )}
            </Pressable>
          )}
        </View>
      </View>

      {/* Status / actions */}
      <View style={styles.actionRow}>
        <View style={styles.actionLeft}>
          {e.status === "open" && (
            <>
              <View style={styles.unmarkedPill}>
                <Clock size={12} color={colors.unmarked} />
                <Text style={styles.unmarkedText}>UNMARKED</Text>
              </View>
              <QuickBtn testID={`mark-cash-${e.id}`} onPress={() => onMark(e.id, { payment_method: "cash" })} color={colors.cash} bg={colors.cashBg}>
                <Banknote size={18} color={colors.cash} />
              </QuickBtn>
              <QuickBtn testID={`mark-card-${e.id}`} onPress={() => onMark(e.id, { payment_method: "card" })} color={colors.card} bg={colors.cardBg}>
                <CreditCard size={18} color={colors.card} />
              </QuickBtn>
              <QuickBtn testID={`mark-check-${e.id}`} onPress={() => onMark(e.id, { payment_method: "check" })} color={colors.check} bg={colors.checkBg}>
                <ScrollText size={18} color={colors.check} />
              </QuickBtn>
              <QuickBtn testID={`mark-canceled-${e.id}`} onPress={() => onMark(e.id, { status: "canceled" })} color={colors.border} bg={colors.surface3}>
                <XCircle size={18} color={colors.muted} />
              </QuickBtn>
            </>
          )}

          {e.status === "paid" && e.payment_method && (
            <>
              <View style={[styles.badge, { backgroundColor: PM[e.payment_method].bg, borderColor: PM[e.payment_method].color }]}>
                <Text style={[styles.badgeText, { color: PM[e.payment_method].color }]}>
                  {PM[e.payment_method].label}
                </Text>
              </View>
              <Pressable testID={`reopen-${e.id}`} onPress={() => onMark(e.id, { status: "open", payment_method: null })} style={styles.iconBtn}>
                <Undo2 size={16} color={colors.muted} />
              </Pressable>
              {e.payment_method === "cash" &&
                (e.turned_in ? (
                  <Pressable
                    testID={`unturn-${e.id}`}
                    onPress={() => onMark(e.id, { turned_in: false })}
                    style={[styles.owesChip, { backgroundColor: colors.cashBg, borderColor: colors.cash }]}
                  >
                    <Check size={12} color={colors.cash} />
                    <Text style={[styles.owesText, { color: colors.cash }]}>TURNED IN</Text>
                  </Pressable>
                ) : (
                  <Pressable
                    testID={`turnin-${e.id}`}
                    onPress={() => onMark(e.id, { turned_in: true })}
                    style={[styles.owesChip, { backgroundColor: colors.batteryBg, borderColor: colors.orange }]}
                  >
                    <Text style={[styles.owesText, { color: colors.orange }]}>
                      OWES {money(e.amount)} → TURN IN
                    </Text>
                  </Pressable>
                ))}
            </>
          )}

          {e.status === "canceled" && (
            <>
              <View style={styles.canceledPill}>
                <Text style={styles.canceledText}>CANCELED</Text>
              </View>
              <Pressable testID={`reopen-${e.id}`} onPress={() => onMark(e.id, { status: "open" })} style={styles.iconBtn}>
                <Undo2 size={16} color={colors.muted} />
              </Pressable>
            </>
          )}
        </View>

        <Pressable
          testID={`delete-${e.id}`}
          onPress={() =>
            Alert.alert(
              "Void this call?",
              `Remove ${e.driver_name || "this"} ${e.entry_type === "battery" ? "battery sale" : "call"} of ${money(e.amount || 0)} from the sheet? It will be kept in the voided log for the owners.`,
              [
                { text: "Cancel", style: "cancel" },
                { text: "Void call", style: "destructive", onPress: () => onDelete(e.id) },
              ]
            )
          }
          style={styles.iconBtn}
          hitSlop={8}
        >
          <Trash2 size={18} color={colors.faint} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  cardOpen: { borderColor: colors.unmarked, borderLeftWidth: 4 },
  topRow: { flexDirection: "row", justifyContent: "space-between" },
  nameRow: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  driver: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 16 },
  sub: { color: colors.onSurface2, fontSize: 13, marginTop: 2 },
  subRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 },
  editInput: {
    color: colors.onSurface,
    fontFamily: fonts.displayBold,
    fontSize: 15,
    borderWidth: 2,
    borderColor: colors.brand,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
  },
  chipScroll: { gap: 6, paddingVertical: 2 },
  pickChip: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface3,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
  },
  pickChipText: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 12 },
  pickChipOn: { backgroundColor: colors.brand, borderColor: colors.brand },
  reassignLabel: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 13 },
  reassignBtns: { flexDirection: "row", gap: 8 },
  saveBtn: { flex: 1, height: 38, backgroundColor: colors.brand, alignItems: "center", justifyContent: "center" },
  saveBtnText: { color: colors.onBrand, fontFamily: fonts.displayBold, fontSize: 12, letterSpacing: 0.5 },
  skipBtn: { flex: 1, height: 38, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface3, alignItems: "center", justifyContent: "center" },
  skipBtnText: { color: colors.muted, fontFamily: fonts.displayBold, fontSize: 12, letterSpacing: 0.5 },
  reassignNote: { color: colors.orange, fontFamily: fonts.mono, fontSize: 11, marginTop: 3 },
  batteryTag: { color: colors.battery, fontFamily: fonts.displayBold, fontSize: 11, letterSpacing: 1, marginTop: 2 },
  meta: { color: colors.faint, fontFamily: fonts.mono, fontSize: 11, marginTop: 2 },
  amountBtn: { flexDirection: "row", alignItems: "center", gap: 4 },
  amount: { color: colors.onSurface, fontFamily: fonts.monoBold, fontSize: 18 },
  amountInput: {
    color: colors.onSurface,
    fontFamily: fonts.monoBold,
    fontSize: 18,
    borderWidth: 2,
    borderColor: colors.brand,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    minWidth: 96,
    textAlign: "right",
  },
  fee: { color: colors.card, fontFamily: fonts.mono, fontSize: 10, marginTop: 2 },
  feeOff: { color: colors.faint, fontFamily: fonts.mono, fontSize: 10, marginTop: 2, textDecorationLine: "underline" },
  actionRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: spacing.md,
  },
  actionLeft: { flexDirection: "row", alignItems: "center", gap: spacing.sm, flexWrap: "wrap", flex: 1 },
  qbtn: {
    height: 40,
    width: 40,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  iconBtn: { height: 36, width: 36, alignItems: "center", justifyContent: "center" },
  unmarkedPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.unmarkedBg,
    borderWidth: 1,
    borderColor: colors.unmarked,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
  },
  unmarkedText: { color: colors.unmarked, fontFamily: fonts.displayBold, fontSize: 11, letterSpacing: 0.5 },
  badge: { borderWidth: 1, paddingHorizontal: spacing.md, paddingVertical: 8 },
  badgeText: { fontFamily: fonts.displayBold, fontSize: 12, letterSpacing: 1 },
  owesChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderWidth: 1,
    paddingHorizontal: spacing.sm,
    paddingVertical: 8,
  },
  owesText: { fontFamily: fonts.displayBold, fontSize: 11, letterSpacing: 0.3 },
  canceledPill: {
    backgroundColor: colors.surface3,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
  },
  canceledText: {
    color: colors.faint,
    fontFamily: fonts.displayBold,
    fontSize: 12,
    letterSpacing: 1,
    textDecorationLine: "line-through",
  },
});
