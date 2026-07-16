import { useMemo, useState } from "react";
import { View, Text, StyleSheet, Pressable, TextInput, ActivityIndicator } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { KeyboardAwareScrollView, KeyboardStickyView } from "react-native-keyboard-controller";
import { useLocalSearchParams, useRouter } from "expo-router";
import {
  User,
  DollarSign,
  Wrench,
  Radio,
  Phone,
  Hash,
  Banknote,
  ArrowLeft,
  ArrowRight,
  X,
  CreditCard,
  ScrollText,
  Clock,
} from "lucide-react-native";

import { useLedger, PaymentMethod } from "@/src/context/LedgerContext";
import { useToast } from "@/src/context/ToastContext";
import { colors, fonts, spacing } from "@/src/theme";
import { money } from "@/src/lib/format";

const CASH_STEPS = ["driver", "amount", "service", "source", "phone", "ticket", "payment"] as const;
const BATTERY_STEPS = ["driver", "amount", "payment"] as const;
type Step = (typeof CASH_STEPS)[number];

const META: Record<Step, { title: string; Icon: any }> = {
  driver: { title: "Who's the driver?", Icon: User },
  amount: { title: "How much?", Icon: DollarSign },
  service: { title: "What service?", Icon: Wrench },
  source: { title: "Where's the call from?", Icon: Radio },
  phone: { title: "Customer phone?", Icon: Phone },
  ticket: { title: "Ticket / Call #?", Icon: Hash },
  payment: { title: "How was it paid?", Icon: Banknote },
};

export default function Wizard() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const { mode } = useLocalSearchParams<{ mode: string }>();
  const isBattery = mode === "battery";
  const steps = isBattery ? BATTERY_STEPS : CASH_STEPS;
  const { services, providers, driverNames, driverSuggestions, createCall } = useLedger();

  const [idx, setIdx] = useState(0);
  const [saving, setSaving] = useState(false);
  const [data, setData] = useState({
    driver_name: "",
    amount: "",
    service: "",
    provider: "",
    customer_phone: "",
    ticket: "",
  });

  const step = steps[idx] as Step;
  const meta = META[step];
  const set = (k: keyof typeof data, v: string) => setData((d) => ({ ...d, [k]: v }));
  const next = () => setIdx((i) => Math.min(i + 1, steps.length - 1));
  const back = () => setIdx((i) => Math.max(i - 1, 0));

  const allDrivers = useMemo(
    () => [...new Set([...driverNames, ...driverSuggestions])].sort(),
    [driverNames, driverSuggestions]
  );

  const canNext = step === "driver" ? data.driver_name.trim().length > 0 : true;

  const submit = async (paymentMethod: PaymentMethod) => {
    setSaving(true);
    const res = await createCall(
      {
        driver_name: data.driver_name,
        amount: parseFloat(data.amount) || 0,
        service: data.service,
        provider: data.provider,
        customer_phone: data.customer_phone,
        ticket: data.ticket,
        entry_type: isBattery ? "battery" : "cash_call",
      },
      paymentMethod
    );
    setSaving(false);
    toast.show(
      res.queued
        ? "Saved offline — will sync"
        : paymentMethod
        ? `Logged — paid ${paymentMethod}`
        : "Logged — mark payment later",
      res.queued ? "info" : "success"
    );
    router.back();
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top + spacing.sm }]}>
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={[styles.kicker, { color: isBattery ? colors.battery : colors.muted }]}>
            {isBattery ? "BATTERY SALE" : "CASH CALL"} · STEP {idx + 1} OF {steps.length}
          </Text>
          <View style={styles.titleRow}>
            <meta.Icon size={22} color={colors.brand} />
            <Text style={styles.title}>{meta.title}</Text>
          </View>
        </View>
        <Pressable testID="wizard-close" onPress={() => router.back()} style={styles.closeBtn}>
          <X size={22} color={colors.onSurface} />
        </Pressable>
      </View>

      {/* Progress */}
      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, { width: `${((idx + 1) / steps.length) * 100}%` }]} />
      </View>

      <KeyboardAwareScrollView
        bottomOffset={90}
        contentContainerStyle={{ padding: spacing.lg, paddingBottom: 120 }}
        keyboardShouldPersistTaps="handled"
      >
        {step === "driver" && (
          <View style={{ gap: spacing.md }}>
            <TextInput
              testID="wizard-driver-input"
              autoFocus
              style={styles.input}
              placeholder="Type driver name"
              placeholderTextColor={colors.faint}
              value={data.driver_name}
              onChangeText={(v) => set("driver_name", v)}
            />
            <View style={styles.chipWrap}>
              {allDrivers.map((n) => (
                <Pressable
                  key={n}
                  testID={`wizard-driver-${n}`}
                  onPress={() => {
                    set("driver_name", n);
                    next();
                  }}
                  style={styles.selChip}
                >
                  <Text style={styles.selChipText}>{n}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}

        {step === "amount" && (
          <View style={{ gap: spacing.md }}>
            <View style={styles.amountWrap}>
              <DollarSign size={22} color={colors.faint} />
              <TextInput
                testID="wizard-amount-input"
                autoFocus
                keyboardType="decimal-pad"
                style={styles.amountInput}
                placeholder="0.00"
                placeholderTextColor={colors.faint}
                value={data.amount}
                onChangeText={(v) => set("amount", v)}
              />
            </View>
            {!isBattery && services.length > 0 && (
              <>
                <Text style={styles.hint}>Or tap a service to fill the price</Text>
                <View style={styles.serviceGrid}>
                  {services.map((s) => {
                    const active = data.service === s.name;
                    return (
                      <Pressable
                        key={s.id}
                        testID={`wizard-service-fill-${s.name}`}
                        onPress={() => {
                          set("amount", String(s.price ?? 0));
                          set("service", s.name);
                        }}
                        style={[styles.serviceCard, active && styles.serviceCardActive]}
                      >
                        <Text style={[styles.serviceName, active && styles.onActive]}>{s.name}</Text>
                        <Text style={[styles.servicePrice, active && styles.onActive]}>
                          {money(s.price ?? 0)}+
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </>
            )}
          </View>
        )}

        {step === "service" && (
          <View style={styles.serviceGrid}>
            {services.map((s) => {
              const active = data.service === s.name;
              return (
                <Pressable
                  key={s.id}
                  testID={`wizard-service-${s.name}`}
                  onPress={() => {
                    set("service", s.name);
                    next();
                  }}
                  style={[styles.serviceCard, active && styles.serviceCardActive]}
                >
                  <Text style={[styles.serviceName, active && styles.onActive]}>{s.name}</Text>
                </Pressable>
              );
            })}
          </View>
        )}

        {step === "source" && (
          <View style={styles.chipWrap}>
            {providers.map((p) => {
              const active = data.provider === p.name;
              return (
                <Pressable
                  key={p.id}
                  testID={`wizard-source-${p.name}`}
                  onPress={() => {
                    set("provider", p.name);
                    next();
                  }}
                  style={[styles.selChip, active && styles.selChipActive]}
                >
                  <Text style={[styles.selChipText, active && styles.onActive]}>{p.name}</Text>
                </Pressable>
              );
            })}
          </View>
        )}

        {step === "phone" && (
          <TextInput
            testID="wizard-phone-input"
            autoFocus
            keyboardType="phone-pad"
            style={styles.input}
            placeholder="Customer phone (optional)"
            placeholderTextColor={colors.faint}
            value={data.customer_phone}
            onChangeText={(v) => set("customer_phone", v)}
          />
        )}

        {step === "ticket" && (
          <TextInput
            testID="wizard-ticket-input"
            autoFocus
            style={[styles.input, { fontFamily: fonts.mono }]}
            placeholder="Ticket / Call # (optional)"
            placeholderTextColor={colors.faint}
            value={data.ticket}
            onChangeText={(v) => set("ticket", v)}
          />
        )}

        {step === "payment" && (
          <View style={{ gap: spacing.lg }}>
            <View style={styles.reviewBox}>
              <Text style={styles.reviewSub}>
                {data.driver_name}
                {data.service ? ` · ${data.service}` : ""}
              </Text>
              <Text style={styles.reviewAmount}>{money(parseFloat(data.amount) || 0)}</Text>
            </View>
            <View style={styles.payRow}>
              <Pressable
                testID="wizard-pay-cash"
                disabled={saving}
                onPress={() => submit("cash")}
                style={[styles.payBtn, { borderColor: colors.cash, backgroundColor: colors.cashBg }]}
              >
                <Banknote size={22} color={colors.cash} />
                <Text style={[styles.payText, { color: colors.cash }]}>CASH</Text>
              </Pressable>
              <Pressable
                testID="wizard-pay-card"
                disabled={saving}
                onPress={() => submit("card")}
                style={[styles.payBtn, { borderColor: colors.card, backgroundColor: colors.cardBg }]}
              >
                <CreditCard size={22} color={colors.card} />
                <Text style={[styles.payText, { color: colors.card }]}>CARD</Text>
              </Pressable>
              <Pressable
                testID="wizard-pay-check"
                disabled={saving}
                onPress={() => submit("check")}
                style={[styles.payBtn, { borderColor: colors.check, backgroundColor: colors.checkBg }]}
              >
                <ScrollText size={22} color={colors.check} />
                <Text style={[styles.payText, { color: colors.check }]}>CHECK</Text>
              </Pressable>
            </View>
            <Pressable testID="wizard-pay-later" disabled={saving} onPress={() => submit(null)} style={styles.laterBtn}>
              {saving ? <ActivityIndicator color={colors.muted} /> : <Clock size={16} color={colors.muted} />}
              <Text style={styles.laterText}>Add unmarked — mark payment later</Text>
            </Pressable>
          </View>
        )}
      </KeyboardAwareScrollView>

      {/* Sticky footer nav (hidden on payment step) */}
      {step !== "payment" && (
        <KeyboardStickyView>
          <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.md }]}>
            <Pressable testID="wizard-back" onPress={back} disabled={idx === 0} style={styles.footBack}>
              <ArrowLeft size={18} color={idx === 0 ? colors.faint : colors.onSurface} />
              <Text style={[styles.footBackText, idx === 0 && { color: colors.faint }]}>BACK</Text>
            </Pressable>
            <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
              {["service", "source", "phone", "ticket"].includes(step) && (
                <Pressable testID="wizard-skip" onPress={next} style={styles.skipBtn}>
                  <Text style={styles.skipText}>SKIP</Text>
                </Pressable>
              )}
              <Pressable
                testID="wizard-next"
                onPress={next}
                disabled={!canNext}
                style={[styles.nextBtn, !canNext && { opacity: 0.4 }]}
              >
                <Text style={styles.nextText}>
                  {isBattery && step === "amount" ? "REVIEW" : "NEXT"}
                </Text>
                <ArrowRight size={18} color={colors.onSurface} />
              </Pressable>
            </View>
          </View>
        </KeyboardStickyView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  header: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
  },
  kicker: { fontFamily: fonts.displayBold, fontSize: 11, letterSpacing: 1 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginTop: spacing.xs },
  title: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 24, flexShrink: 1 },
  closeBtn: { height: 40, width: 40, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.border },
  progressTrack: { height: 3, backgroundColor: colors.surface3 },
  progressFill: { height: 3, backgroundColor: colors.brand },
  input: {
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.onSurface,
    fontSize: 18,
    paddingHorizontal: spacing.md,
    height: 56,
  },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  selChip: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface2,
    paddingHorizontal: spacing.lg,
    height: 48,
    justifyContent: "center",
  },
  selChipActive: { backgroundColor: colors.brand, borderColor: colors.brand },
  selChipText: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 14 },
  onActive: { color: colors.onBrand },
  amountWrap: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
  },
  amountInput: { flex: 1, color: colors.onSurface, fontFamily: fonts.monoBold, fontSize: 30, height: 68, marginLeft: spacing.sm },
  hint: { color: colors.faint, fontFamily: fonts.displayBold, fontSize: 11, letterSpacing: 0.5 },
  serviceGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  serviceCard: {
    width: "48%",
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface2,
    padding: spacing.md,
    minHeight: 56,
    justifyContent: "center",
  },
  serviceCardActive: { backgroundColor: colors.brand, borderColor: colors.brand },
  serviceName: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 13 },
  servicePrice: { color: colors.muted, fontFamily: fonts.mono, fontSize: 11, marginTop: 2 },
  reviewBox: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface2,
    alignItems: "center",
    paddingVertical: spacing.lg,
  },
  reviewSub: { color: colors.muted, fontFamily: fonts.displayBold, fontSize: 12, letterSpacing: 0.5 },
  reviewAmount: { color: colors.onSurface, fontFamily: fonts.monoBold, fontSize: 34, marginTop: spacing.xs },
  payRow: { flexDirection: "row", gap: spacing.sm },
  payBtn: { flex: 1, alignItems: "center", justifyContent: "center", gap: 6, borderWidth: 1, paddingVertical: spacing.lg },
  payText: { fontFamily: fonts.displayBold, fontSize: 13, letterSpacing: 1 },
  laterBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    height: 52,
  },
  laterText: { color: colors.muted, fontFamily: fonts.display, fontSize: 14 },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  footBack: { flexDirection: "row", alignItems: "center", gap: 4, height: 48, paddingHorizontal: spacing.sm },
  footBackText: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 13, letterSpacing: 1 },
  skipBtn: { height: 48, justifyContent: "center", paddingHorizontal: spacing.md },
  skipText: { color: colors.faint, fontFamily: fonts.displayBold, fontSize: 13, letterSpacing: 1 },
  nextBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: colors.surface3,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    paddingHorizontal: spacing.xl,
    height: 48,
  },
  nextText: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 14, letterSpacing: 1 },
});
