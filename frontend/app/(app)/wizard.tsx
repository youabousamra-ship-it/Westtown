import { useEffect, useMemo, useState } from "react";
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
  Truck,
  Route,
  Percent,
  Check,
  BatteryCharging,
} from "lucide-react-native";

import { useLedger, PaymentMethod } from "@/src/context/LedgerContext";
import { useSettings } from "@/src/context/SettingsContext";
import { useToast } from "@/src/context/ToastContext";
import { apiGet } from "@/src/lib/api";
import { colors, fonts, spacing } from "@/src/theme";
import { money } from "@/src/lib/format";

const numOf = (v: string) => parseFloat(v) || 0;

const CASH_STEPS = ["driver", "service", "amount", "source", "phone", "ticket", "payment"] as const;
const BATTERY_STEPS = ["driver", "battery", "amount", "payment"] as const;
type Step = (typeof CASH_STEPS)[number] | (typeof BATTERY_STEPS)[number];

const META: Record<Step, { title: string; Icon: any }> = {
  driver: { title: "Who's the driver?", Icon: User },
  amount: { title: "How much?", Icon: DollarSign },
  service: { title: "What service?", Icon: Wrench },
  source: { title: "Where's the call from?", Icon: Radio },
  phone: { title: "Customer details?", Icon: Phone },
  ticket: { title: "Ticket / Call #?", Icon: Hash },
  payment: { title: "How was it paid?", Icon: Banknote },
  battery: { title: "Which battery?", Icon: BatteryCharging },
};

export default function Wizard() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const { mode } = useLocalSearchParams<{ mode: string }>();
  const isBattery = mode === "battery";
  const steps = isBattery ? BATTERY_STEPS : CASH_STEPS;
  const { services, providers, driverNames, driverSuggestions, createCall } = useLedger();
  const { settings } = useSettings();

  const DEADHEAD_RATE = settings.deadhead_rate ?? 3.5;
  const TAX_RATE = settings.sales_tax_pct ?? 0.06;
  const CARD_FEE_PCT = settings.card_fee_pct ?? 0.04;

  const [idx, setIdx] = useState(0);
  const [saving, setSaving] = useState(false);
  const [lookup, setLookup] = useState<any>(null);
  const [batteryGroups, setBatteryGroups] = useState<any[]>([]);
  const [data, setData] = useState({
    driver_name: "",
    base: "",
    extra_equipment: "",
    second_truck: "",
    tire_plug: "",
    deadhead_miles: "",
    tax_on: false,
    card_fee: true,
    service: "",
    provider: "",
    customer_phone: "",
    customer_name: "",
    customer_email: "",
    sms_opt_in: false,
    email_opt_in: false,
    ticket: "",
    battery_group: "",
  });

  const step = steps[idx] as Step;
  const meta = META[step];
  const set = (k: keyof typeof data, v: string | boolean) => setData((d) => ({ ...d, [k]: v }));
  const next = () => setIdx((i) => Math.min(i + 1, steps.length - 1));
  const back = () => setIdx((i) => Math.max(i - 1, 0));

  const totals = useMemo(() => {
    const base = numOf(data.base);
    const equip = numOf(data.extra_equipment);
    const truck2 = numOf(data.second_truck);
    const plug = numOf(data.tire_plug);
    const miles = numOf(data.deadhead_miles);
    const deadhead = isBattery ? 0 : miles * DEADHEAD_RATE;
    const subtotal = isBattery ? base : base + equip + truck2 + plug + deadhead;
    const tax = !isBattery && data.tax_on ? subtotal * TAX_RATE : 0;
    return { base, equip, truck2, plug, miles, deadhead, subtotal, tax, total: subtotal + tax };
  }, [data, isBattery, DEADHEAD_RATE, TAX_RATE]);

  const allDrivers = useMemo(
    () => [...new Set([...driverNames, ...driverSuggestions])].sort(),
    [driverNames, driverSuggestions]
  );

  const canNext = step === "driver" ? data.driver_name.trim().length > 0 : true;

  // Load battery groups for the battery-sale picker.
  useEffect(() => {
    if (!isBattery) return;
    let alive = true;
    (async () => {
      try {
        const r = await apiGet("/battery-groups");
        if (alive) setBatteryGroups(r.data || []);
      } catch {
        /* ignore */
      }
    })();
    return () => {
      alive = false;
    };
  }, [isBattery]);

  // CRM: look up repeat-customer history when a phone number is entered
  useEffect(() => {
    if (isBattery) return;
    const digits = data.customer_phone.replace(/\D/g, "");
    if (digits.length < 7) {
      setLookup(null);
      return;
    }
    let alive = true;
    const t = setTimeout(async () => {
      try {
        const r = await apiGet("/customers/lookup", { phone: data.customer_phone });
        if (alive) setLookup(r.data);
      } catch {
        /* ignore lookup errors */
      }
    }, 450);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [data.customer_phone, isBattery]);

  const taxPctLabel = `${Math.round(TAX_RATE * 100)}%`;
  const cardPctLabel = `${Math.round(CARD_FEE_PCT * 100)}%`;
  const reviewSubtitle = data.driver_name + (data.service ? ` · ${data.service}` : "");
  const breakdownParts = [`Base ${money(totals.base)}`];
  if (totals.equip > 0) breakdownParts.push(`Equip ${money(totals.equip)}`);
  if (totals.truck2 > 0) breakdownParts.push(`2nd Truck ${money(totals.truck2)}`);
  if (totals.plug > 0) breakdownParts.push(`Plug ${money(totals.plug)}`);
  if (totals.deadhead > 0) breakdownParts.push(`Deadhead ${money(totals.deadhead)}`);
  if (totals.tax > 0) breakdownParts.push(`Tax ${money(totals.tax)}`);
  const breakdownStr = breakdownParts.join("  ·  ");

  const submit = async (paymentMethod: PaymentMethod) => {
    setSaving(true);
    const res = await createCall(
      {
        driver_name: data.driver_name,
        amount: totals.total,
        base_amount: totals.base,
        extra_equipment: totals.equip,
        second_truck: totals.truck2,
        tire_plug: totals.plug,
        deadhead_miles: totals.miles,
        tax_applied: data.tax_on,
        card_fee: data.card_fee,
        service: data.service,
        provider: data.provider,
        customer_phone: data.customer_phone,
        customer_name: data.customer_name,
        customer_email: data.customer_email,
        sms_opt_in: data.sms_opt_in,
        email_opt_in: data.email_opt_in,
        ticket: data.ticket,
        battery_group: data.battery_group,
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
            {!isBattery && (
              <Text style={styles.sectionLabel}>
                {data.service ? `${data.service.toUpperCase()} — ENTER PRICE` : "ENTER PRICE"}
              </Text>
            )}
            <View style={styles.amountWrap}>
              <DollarSign size={22} color={colors.faint} />
              <TextInput
                testID="wizard-amount-input"
                autoFocus
                keyboardType="decimal-pad"
                style={styles.amountInput}
                placeholder="0.00"
                placeholderTextColor={colors.faint}
                value={data.base}
                onChangeText={(v) => set("base", v)}
              />
            </View>

            {!isBattery && (
              <>
                <Text style={styles.sectionLabel}>ADD-ONS</Text>
                <View style={styles.addonRow}>
                  <View style={styles.addonLabelWrap}>
                    <Wrench size={16} color={colors.muted} />
                    <Text style={styles.addonLabel}>Extra Equipment</Text>
                  </View>
                  <View style={styles.addonInputWrap}>
                    <Text style={styles.dollarSign}>$</Text>
                    <TextInput
                      testID="wizard-extra-equipment"
                      keyboardType="decimal-pad"
                      style={styles.addonInput}
                      placeholder="0"
                      placeholderTextColor={colors.faint}
                      value={data.extra_equipment}
                      onChangeText={(v) => set("extra_equipment", v)}
                    />
                  </View>
                </View>

                <View style={styles.addonRow}>
                  <View style={styles.addonLabelWrap}>
                    <Truck size={16} color={colors.muted} />
                    <Text style={styles.addonLabel}>2nd Truck</Text>
                  </View>
                  <View style={styles.addonInputWrap}>
                    <Text style={styles.dollarSign}>$</Text>
                    <TextInput
                      testID="wizard-second-truck"
                      keyboardType="decimal-pad"
                      style={styles.addonInput}
                      placeholder="0"
                      placeholderTextColor={colors.faint}
                      value={data.second_truck}
                      onChangeText={(v) => set("second_truck", v)}
                    />
                  </View>
                </View>

                <View style={styles.addonRow}>
                  <View style={styles.addonLabelWrap}>
                    <Wrench size={16} color={colors.muted} />
                    <Text style={styles.addonLabel}>Tire Plug</Text>
                  </View>
                  <View style={styles.addonInputWrap}>
                    <Text style={styles.dollarSign}>$</Text>
                    <TextInput
                      testID="wizard-tire-plug"
                      keyboardType="decimal-pad"
                      style={styles.addonInput}
                      placeholder="0"
                      placeholderTextColor={colors.faint}
                      value={data.tire_plug}
                      onChangeText={(v) => set("tire_plug", v)}
                    />
                  </View>
                </View>

                <View style={styles.addonRow}>
                  <View style={styles.addonLabelWrap}>
                    <Route size={16} color={colors.muted} />
                    <Text style={styles.addonLabel}>Deadhead ({money(DEADHEAD_RATE)}/mi)</Text>
                  </View>
                  <View style={styles.addonInputWrap}>
                    <TextInput
                      testID="wizard-deadhead-miles"
                      keyboardType="decimal-pad"
                      style={styles.addonInput}
                      placeholder="0 mi"
                      placeholderTextColor={colors.faint}
                      value={data.deadhead_miles}
                      onChangeText={(v) => set("deadhead_miles", v)}
                    />
                  </View>
                </View>
                {totals.deadhead > 0 && (
                  <Text style={styles.deadheadNote}>
                    {data.deadhead_miles} mi × {money(DEADHEAD_RATE)} = {money(totals.deadhead)}
                  </Text>
                )}

                <Pressable
                  testID="wizard-tax-toggle"
                  onPress={() => set("tax_on", !data.tax_on)}
                  style={[styles.taxRow, data.tax_on && styles.taxRowActive]}
                >
                  <View style={styles.addonLabelWrap}>
                    <Percent size={16} color={data.tax_on ? colors.brand : colors.muted} />
                    <Text style={[styles.addonLabel, data.tax_on && { color: colors.brand }]}>
                      {taxPctLabel} MI Sales Tax
                    </Text>
                  </View>
                  <View style={[styles.checkbox, data.tax_on && styles.checkboxOn]}>
                    {data.tax_on && <Check size={14} color={colors.onBrand} />}
                  </View>
                </Pressable>

                <View style={styles.totalBox}>
                  <View style={styles.totalRow}>
                    <Text style={styles.totalLabel}>Subtotal</Text>
                    <Text style={styles.totalVal}>{money(totals.subtotal)}</Text>
                  </View>
                  {data.tax_on && (
                    <View style={styles.totalRow}>
                      <Text style={styles.totalLabel}>Tax ({taxPctLabel})</Text>
                      <Text style={styles.totalVal}>{money(totals.tax)}</Text>
                    </View>
                  )}
                  <View style={[styles.totalRow, styles.grandRow]}>
                    <Text style={styles.grandLabel}>TOTAL</Text>
                    <Text style={styles.grandVal}>{money(totals.total)}</Text>
                  </View>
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

        {step === "battery" && (
          <View style={styles.serviceGrid}>
            {batteryGroups.map((b) => {
              const active = data.battery_group === b.name;
              return (
                <Pressable
                  key={b.id}
                  testID={`wizard-battery-${b.name}`}
                  onPress={() => {
                    set("battery_group", b.name);
                    next();
                  }}
                  style={[styles.serviceCard, active && styles.serviceCardActive]}
                >
                  <Text style={[styles.serviceName, active && styles.onActive]}>{b.name}</Text>
                </Pressable>
              );
            })}
            {batteryGroups.length === 0 && (
              <Text style={styles.hint}>No battery groups yet — add them under More → Manage lists.</Text>
            )}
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
          <View style={{ gap: spacing.md }}>
            <TextInput
              testID="wizard-name-input"
              style={styles.input}
              placeholder="Customer name (optional)"
              placeholderTextColor={colors.faint}
              value={data.customer_name}
              onChangeText={(v) => set("customer_name", v)}
            />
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
            <TextInput
              testID="wizard-email-input"
              autoCapitalize="none"
              keyboardType="email-address"
              style={styles.input}
              placeholder="Customer email (optional)"
              placeholderTextColor={colors.faint}
              value={data.customer_email}
              onChangeText={(v) => set("customer_email", v)}
            />
            <Pressable
              testID="wizard-sms-optin"
              onPress={() => set("sms_opt_in", !data.sms_opt_in)}
              style={[styles.optRow, data.sms_opt_in && styles.optRowActive]}
            >
              <View style={styles.addonLabelWrap}>
                <Phone size={16} color={data.sms_opt_in ? colors.brand : colors.muted} />
                <Text style={[styles.addonLabel, data.sms_opt_in && { color: colors.brand }]}>
                  Customer OK to receive texts / offers
                </Text>
              </View>
              <View style={[styles.checkbox, data.sms_opt_in && { backgroundColor: colors.brand, borderColor: colors.brand }]}>
                {data.sms_opt_in && <Check size={14} color={colors.onBrand} />}
              </View>
            </Pressable>
            <Text style={styles.optHint}>
              Saved to the customer record for future marketing. Keep customer info confidential.
            </Text>
            {lookup && (lookup.customer || (lookup.stats && lookup.stats.calls > 0)) && (
              <View style={styles.repeatBanner} testID="wizard-repeat-customer">
                <View style={styles.repeatHead}>
                  <User size={16} color={colors.brand} />
                  <Text style={styles.repeatName}>
                    {lookup.customer ? lookup.customer.name : "Repeat customer"}
                  </Text>
                  {lookup.customer?.ctype && lookup.customer.ctype !== "retail" ? (
                    <Text style={styles.repeatTag}>{String(lookup.customer.ctype).replace("_", " ").toUpperCase()}</Text>
                  ) : null}
                </View>
                <Text style={styles.repeatSub}>
                  {lookup.stats.calls} previous tow{lookup.stats.calls === 1 ? "" : "s"}
                  {lookup.stats.total_spent > 0 ? ` · ${money(lookup.stats.total_spent)} spent` : ""}
                  {lookup.stats.last_call ? ` · last ${lookup.stats.last_call}` : ""}
                </Text>
                {lookup.customer?.notes ? (
                  <Text style={styles.repeatNotes} numberOfLines={2}>{lookup.customer.notes}</Text>
                ) : null}
              </View>
            )}
          </View>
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
              <Text style={styles.reviewSub}>{reviewSubtitle}</Text>
              <Text style={styles.reviewAmount}>{money(totals.total)}</Text>
              {!isBattery && totals.total !== totals.base ? (
                <Text style={styles.reviewBreakdown}>{breakdownStr}</Text>
              ) : null}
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
            <Pressable
              testID="wizard-card-fee-toggle"
              onPress={() => set("card_fee", !data.card_fee)}
              style={[styles.cardFeeRow, data.card_fee && styles.cardFeeRowActive]}
            >
              <View style={styles.addonLabelWrap}>
                <CreditCard size={16} color={data.card_fee ? colors.card : colors.muted} />
                <Text style={[styles.addonLabel, data.card_fee && { color: colors.card }]}>
                  Add {cardPctLabel} card fee {data.card_fee ? `(+${money(totals.total * CARD_FEE_PCT)})` : "— waived"}
                </Text>
              </View>
              <View style={[styles.checkbox, data.card_fee && { backgroundColor: colors.card, borderColor: colors.card }]}>
                {data.card_fee && <Check size={14} color={colors.onBrand} />}
              </View>
            </Pressable>
            <Text style={styles.cardFeeHint}>Fee only applies when paid by CARD. Turn off for customers you don&apos;t charge it to.</Text>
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
  sectionLabel: { color: colors.faint, fontFamily: fonts.displayBold, fontSize: 11, letterSpacing: 1, marginTop: spacing.sm },
  addonRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface2,
    paddingLeft: spacing.md,
    height: 52,
  },
  addonLabelWrap: { flexDirection: "row", alignItems: "center", gap: spacing.sm, flex: 1 },
  addonLabel: { color: colors.onSurface, fontFamily: fonts.display, fontSize: 14 },
  addonInputWrap: {
    flexDirection: "row",
    alignItems: "center",
    borderLeftWidth: 1,
    borderLeftColor: colors.border,
    paddingHorizontal: spacing.md,
    height: 52,
    width: 120,
  },
  dollarSign: { color: colors.faint, fontFamily: fonts.mono, fontSize: 16 },
  addonInput: { flex: 1, color: colors.onSurface, fontFamily: fonts.monoBold, fontSize: 16, height: 52, marginLeft: 4, textAlign: "right" },
  deadheadNote: { color: colors.muted, fontFamily: fonts.mono, fontSize: 12, textAlign: "right", marginTop: -spacing.xs },
  taxRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface2,
    paddingHorizontal: spacing.md,
    height: 52,
  },
  taxRowActive: { borderColor: colors.brand },
  checkbox: { width: 24, height: 24, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  checkboxOn: { backgroundColor: colors.brand, borderColor: colors.brand },
  totalBox: { borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.surface2, padding: spacing.md, gap: spacing.xs, marginTop: spacing.sm },
  totalRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  totalLabel: { color: colors.muted, fontFamily: fonts.display, fontSize: 13 },
  totalVal: { color: colors.onSurface, fontFamily: fonts.mono, fontSize: 14 },
  grandRow: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.xs, marginTop: spacing.xs },
  grandLabel: { color: colors.brand, fontFamily: fonts.displayBold, fontSize: 14, letterSpacing: 1 },
  grandVal: { color: colors.brand, fontFamily: fonts.monoBold, fontSize: 20 },
  reviewBreakdown: { color: colors.muted, fontFamily: fonts.mono, fontSize: 11, textAlign: "center", marginTop: spacing.sm, paddingHorizontal: spacing.md },
  cardFeeHint: { color: colors.faint, fontFamily: fonts.display, fontSize: 12, textAlign: "center" },
  cardFeeRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface2,
    paddingHorizontal: spacing.md,
    height: 52,
  },
  cardFeeRowActive: { borderColor: colors.card },
  optRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface2,
    paddingHorizontal: spacing.md,
    height: 52,
  },
  optRowActive: { borderColor: colors.brand },
  optHint: { color: colors.faint, fontSize: 12, lineHeight: 17 },
  repeatBanner: { borderWidth: 1, borderColor: colors.brand, backgroundColor: colors.surface2, padding: spacing.md, gap: 6 },
  repeatHead: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  repeatName: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 15, flexShrink: 1 },
  repeatTag: { color: colors.onBrand, backgroundColor: colors.brand, fontFamily: fonts.displayBold, fontSize: 9, letterSpacing: 0.5, paddingHorizontal: 6, paddingVertical: 2 },
  repeatSub: { color: colors.muted, fontFamily: fonts.mono, fontSize: 12 },
  repeatNotes: { color: colors.faint, fontFamily: fonts.display, fontSize: 12, fontStyle: "italic" },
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
