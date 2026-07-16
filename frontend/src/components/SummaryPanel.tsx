import { View, Text, StyleSheet, Pressable } from "react-native";
import {
  TrendingUp,
  Banknote,
  CreditCard,
  ScrollText,
  BatteryCharging,
  HandCoins,
  Trash2,
} from "lucide-react-native";
import { colors, fonts, spacing } from "@/src/theme";
import { money } from "@/src/lib/format";
import type { Summary, Payout } from "@/src/context/LedgerContext";

function Stat({ label, value, accent }: { label: string; value: string; accent?: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={[styles.statValue, accent ? { color: accent } : null]}>{value}</Text>
    </View>
  );
}

export default function SummaryPanel({
  summary,
  payouts,
  onDeletePayout,
}: {
  summary: Summary | null;
  payouts: Payout[];
  onDeletePayout: (id: string) => void;
}) {
  if (!summary) return null;
  const t = summary.totals;
  const payoutTotal = payouts.reduce((s, p) => s + (Number(p.amount) || 0), 0);

  return (
    <View style={{ gap: spacing.md }}>
      {/* Totals */}
      <View style={styles.panel}>
        <View style={styles.header}>
          <TrendingUp size={16} color={colors.brand} />
          <Text style={styles.headerText}>SHIFT TOTALS</Text>
        </View>
        <View style={styles.grid}>
          <Stat label="TOTAL SALES" value={money(t.total_sales)} />
          <Stat label="CASH CALLS" value={money(t.cash_call_total)} />
          <Stat label="DRIVER OWES" value={money(t.owed_total)} accent={t.owed_total > 0 ? colors.orange : undefined} />
          <Stat label="TURNED IN" value={money(t.turned_in_total)} accent={colors.cash} />
        </View>
        <View style={styles.tiles}>
          <View style={[styles.tile, { borderColor: colors.cash, backgroundColor: colors.cashBg }]}>
            <Banknote size={16} color={colors.cash} />
            <Text style={[styles.tileVal, { color: colors.cash }]}>{money(t.cash_total)}</Text>
            <Text style={[styles.tileLabel, { color: colors.cash }]}>CASH</Text>
          </View>
          <View style={[styles.tile, { borderColor: colors.card, backgroundColor: colors.cardBg }]}>
            <CreditCard size={16} color={colors.card} />
            <Text style={[styles.tileVal, { color: colors.card }]}>{money(t.card_total)}</Text>
            <Text style={[styles.tileLabel, { color: colors.card }]}>CARD</Text>
          </View>
          <View style={[styles.tile, { borderColor: colors.check, backgroundColor: colors.checkBg }]}>
            <ScrollText size={16} color={colors.check} />
            <Text style={[styles.tileVal, { color: colors.check }]}>{money(t.check_total)}</Text>
            <Text style={[styles.tileLabel, { color: colors.check }]}>CHECK</Text>
          </View>
        </View>
        {t.card_fee_total > 0 && (
          <View style={[styles.stripe, { borderColor: colors.card, backgroundColor: colors.cardBg }]}>
            <Text style={[styles.stripeLabel, { color: colors.card }]}>CARD +4% FEE</Text>
            <Text style={[styles.stripeVal, { color: colors.card }]}>
              {money(t.card_fee_total)} → {money(t.card_charged_total)}
            </Text>
          </View>
        )}
        <View style={[styles.stripe, { borderColor: colors.battery, backgroundColor: colors.batteryBg, marginTop: spacing.sm }]}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <BatteryCharging size={14} color={colors.battery} />
            <Text style={[styles.stripeLabel, { color: colors.battery }]}>BATTERY SALES</Text>
          </View>
          <Text style={[styles.stripeVal, { color: colors.battery }]}>{money(t.battery_total)}</Text>
        </View>
      </View>

      {/* Cash paid out */}
      {payouts.length > 0 && (
        <View style={styles.panel}>
          <View style={styles.headerLight}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <HandCoins size={15} color={colors.muted} />
              <Text style={styles.headerLightText}>CASH PAID OUT</Text>
            </View>
            <Text style={[styles.stripeVal, { color: colors.unmarked }]}>−{money(payoutTotal)}</Text>
          </View>
          {payouts.map((p) => (
            <View key={p.id} style={styles.rowLine} testID={`payout-${p.id}`}>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowName}>
                  {p.recipient || "—"}{"  "}
                  <Text style={styles.rowType}>{p.payout_type.toUpperCase()}</Text>
                </Text>
                {p.description ? <Text style={styles.rowMeta}>{p.description}</Text> : null}
              </View>
              <Text style={[styles.rowVal, { color: colors.unmarked }]}>−{money(p.amount)}</Text>
              <Pressable testID={`delete-payout-${p.id}`} onPress={() => onDeletePayout(p.id)} style={{ padding: 6 }} hitSlop={8}>
                <Trash2 size={16} color={colors.faint} />
              </Pressable>
            </View>
          ))}
        </View>
      )}

      {/* Driver balances */}
      <View style={styles.panel}>
        <View style={styles.headerLight}>
          <Text style={styles.headerLightText}>DRIVER BALANCES</Text>
        </View>
        {summary.drivers.length === 0 ? (
          <Text style={styles.emptyLine}>No drivers yet.</Text>
        ) : (
          summary.drivers.map((d) => (
            <View key={d.driver_name} style={styles.rowLine}>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowName}>{d.driver_name}</Text>
                <Text style={styles.rowMeta}>Sales {money(d.sales)}</Text>
              </View>
              {d.owes > 0 ? (
                <Text style={[styles.rowVal, { color: colors.orange }]}>owes {money(d.owes)}</Text>
              ) : (
                <Text style={[styles.rowVal, { color: colors.cash }]}>settled</Text>
              )}
            </View>
          ))
        )}
      </View>

      {/* By source */}
      {summary.providers.length > 0 && (
        <View style={styles.panel}>
          <View style={styles.headerLight}>
            <Text style={styles.headerLightText}>SALES BY SOURCE</Text>
          </View>
          {summary.providers.map((p) => (
            <View key={p.provider} style={styles.rowLine}>
              <Text style={[styles.rowName, { flex: 1 }]}>{p.provider}</Text>
              <Text style={styles.rowVal}>{money(p.total)}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border },
  header: {
    backgroundColor: colors.surface,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerText: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 13, letterSpacing: 1 },
  headerLight: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerLightText: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 13, letterSpacing: 1 },
  grid: { flexDirection: "row", flexWrap: "wrap", padding: spacing.sm, gap: spacing.sm },
  stat: {
    width: "48%",
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    padding: spacing.md,
  },
  statLabel: { color: colors.faint, fontFamily: fonts.displayBold, fontSize: 10, letterSpacing: 0.8 },
  statValue: { color: colors.onSurface, fontFamily: fonts.monoBold, fontSize: 18, marginTop: 4 },
  tiles: { flexDirection: "row", gap: spacing.sm, paddingHorizontal: spacing.sm, paddingBottom: spacing.sm },
  tile: { flex: 1, borderWidth: 1, alignItems: "center", paddingVertical: spacing.md, gap: 4 },
  tileVal: { fontFamily: fonts.monoBold, fontSize: 14 },
  tileLabel: { fontFamily: fonts.displayBold, fontSize: 10 },
  stripe: {
    marginHorizontal: spacing.sm,
    marginBottom: spacing.sm,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  stripeLabel: { fontFamily: fonts.displayBold, fontSize: 11, letterSpacing: 0.5 },
  stripeVal: { fontFamily: fonts.monoBold, fontSize: 13 },
  rowLine: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.divider,
    gap: spacing.sm,
  },
  rowName: { color: colors.onSurface, fontFamily: fonts.display, fontSize: 14 },
  rowType: { color: colors.faint, fontFamily: fonts.displayBold, fontSize: 9 },
  rowMeta: { color: colors.faint, fontFamily: fonts.mono, fontSize: 11, marginTop: 2 },
  rowVal: { color: colors.onSurface, fontFamily: fonts.monoBold, fontSize: 13 },
  emptyLine: { color: colors.faint, fontSize: 13, padding: spacing.md },
});
