import { useEffect, useState } from "react";
import { View, Text, StyleSheet, Pressable, ScrollView, ActivityIndicator, Linking } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { X, Phone, BatteryCharging } from "lucide-react-native";

import { apiGet, errorMessage } from "@/src/lib/api";
import { useToast } from "@/src/context/ToastContext";
import { colors, fonts, spacing } from "@/src/theme";
import { money } from "@/src/lib/format";

const TYPE_LABEL: Record<string, string> = {
  equipment: "Equipment",
  damage: "Damage",
  adjustment: "Charge",
  payment: "Payment",
  loan: "Cash Loan",
};
const PM_COLOR: Record<string, string> = { cash: colors.cash, card: colors.card, check: colors.check };

type Profile = {
  name: string;
  phone?: string;
  role?: string;
  balance: number;
  ledger: { id?: string; date: string; charge_type: string; description: string; amount: number }[];
  stats: { total_sales: number; calls: number; open_owed: number };
  entries: { id: string; date: string; entry_type: string; service?: string; provider?: string; amount: number; status: string; payment_method?: string }[];
};

export default function EmployeeProfile() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const { name } = useLocalSearchParams<{ name: string }>();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const r = await apiGet<Profile>("/employees/profile", { name });
        setProfile(r.data);
      } catch (e) {
        toast.show(errorMessage(e), "error");
      }
      setLoading(false);
    })();
  }, [name]);

  const statusText = (e: Profile["entries"][number]) => {
    if (e.status === "canceled") return { label: "canceled", color: colors.faint };
    if (e.status === "open") return { label: "UNMARKED", color: colors.unmarked };
    return { label: (e.payment_method || "").toUpperCase(), color: PM_COLOR[e.payment_method || ""] || colors.onSurface };
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top + spacing.sm }]}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{name}</Text>
          {profile?.phone ? (
            <Pressable onPress={() => Linking.openURL(`tel:${profile.phone}`)} style={styles.phoneRow}>
              <Phone size={13} color={colors.brand} />
              <Text style={styles.phone}>{profile.phone}</Text>
            </Pressable>
          ) : (
            <Text style={styles.role}>{profile?.role || ""}</Text>
          )}
        </View>
        <Pressable testID="employee-close" onPress={() => router.back()} style={styles.closeBtn}>
          <X size={22} color={colors.onSurface} />
        </Pressable>
      </View>

      {loading ? (
        <ActivityIndicator color={colors.brand} style={{ marginTop: spacing.xxl }} />
      ) : profile ? (
        <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.xxl }}>
          <View style={styles.statsRow}>
            <Stat label="BILL BALANCE" value={money(profile.balance)} color={profile.balance > 0 ? colors.orange : colors.cash} tid="profile-balance" />
            <Stat label="LIFETIME SALES" value={money(profile.stats?.total_sales || 0)} />
            <Stat label="NOT TURNED IN" value={money(profile.stats?.open_owed || 0)} color={colors.orange} />
          </View>

          {profile.ledger?.length > 0 && (
            <>
              <Text style={styles.section}>BILL LEDGER</Text>
              <View style={styles.panel}>
                {profile.ledger.map((l, i) => (
                  <View key={l.id || i} style={styles.ledgerRow}>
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
            </>
          )}

          <Text style={styles.section}>CASH-CALL HISTORY ({profile.entries?.length || 0})</Text>
          <View style={styles.panel} testID="profile-entries">
            {profile.entries?.length === 0 ? (
              <Text style={styles.empty}>No calls logged for this name.</Text>
            ) : (
              profile.entries.map((e) => {
                const st = statusText(e);
                return (
                  <View key={e.id} style={styles.entryRow}>
                    <Text style={styles.entryDate}>{e.date}</Text>
                    <View style={{ flex: 1, paddingHorizontal: spacing.sm }}>
                      {e.entry_type === "battery" ? (
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                          <BatteryCharging size={13} color={colors.battery} />
                          <Text style={[styles.entryService, { color: colors.battery }]}>Battery</Text>
                        </View>
                      ) : (
                        <Text style={styles.entryService} numberOfLines={1}>{e.service || e.provider || "—"}</Text>
                      )}
                    </View>
                    <Text style={styles.entryAmt}>{money(e.amount)}</Text>
                    <Text style={[styles.entryStatus, { color: st.color }]}>{st.label}</Text>
                  </View>
                );
              })
            )}
          </View>
        </ScrollView>
      ) : (
        <Text style={styles.empty}>Profile unavailable.</Text>
      )}
    </View>
  );
}

function Stat({ label, value, color, tid }: { label: string; value: string; color?: string; tid?: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={[styles.statValue, color ? { color } : null]} testID={tid}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  header: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", paddingHorizontal: spacing.lg },
  title: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 24 },
  phoneRow: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 4 },
  phone: { color: colors.brand, fontFamily: fonts.mono, fontSize: 13 },
  role: { color: colors.faint, fontSize: 13, marginTop: 4 },
  closeBtn: { height: 40, width: 40, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.border },
  statsRow: { flexDirection: "row", gap: spacing.sm },
  stat: { flex: 1, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface2, padding: spacing.md },
  statLabel: { color: colors.faint, fontFamily: fonts.displayBold, fontSize: 9, letterSpacing: 0.5 },
  statValue: { color: colors.onSurface, fontFamily: fonts.monoBold, fontSize: 16, marginTop: 4 },
  section: { color: colors.faint, fontFamily: fonts.displayBold, fontSize: 11, letterSpacing: 1, marginTop: spacing.lg, marginBottom: spacing.sm },
  panel: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface2 },
  ledgerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.md, paddingVertical: spacing.sm, gap: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.divider },
  ledgerText: { color: colors.muted, fontSize: 12, flex: 1 },
  ledgerDate: { fontFamily: fonts.mono, color: colors.faint },
  ledgerType: { fontFamily: fonts.displayBold, color: colors.onSurface2, fontSize: 11 },
  ledgerAmt: { fontFamily: fonts.mono, fontSize: 12 },
  entryRow: { flexDirection: "row", alignItems: "center", paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.divider },
  entryDate: { color: colors.faint, fontFamily: fonts.mono, fontSize: 11, width: 78 },
  entryService: { color: colors.onSurface2, fontSize: 13 },
  entryAmt: { color: colors.onSurface, fontFamily: fonts.mono, fontSize: 13, width: 74, textAlign: "right" },
  entryStatus: { fontFamily: fonts.displayBold, fontSize: 10, width: 66, textAlign: "right" },
  empty: { color: colors.faint, textAlign: "center", padding: spacing.lg },
});
