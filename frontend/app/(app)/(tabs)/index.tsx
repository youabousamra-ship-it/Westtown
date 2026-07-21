import { useMemo, useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  FlatList,
  ScrollView,
  RefreshControl,
  ActivityIndicator,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import {
  LogOut,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  Phone,
  BatteryCharging,
  Receipt,
  HandCoins,
  CloudOff,
  RefreshCw,
  SlidersHorizontal,
  LayoutGrid,
  Star,
  X,
  ShieldAlert,
} from "lucide-react-native";

import { useAuth } from "@/src/context/AuthContext";
import { useLedger, trySync } from "@/src/context/LedgerContext";
import { useNet } from "@/src/context/NetContext";
import { useSettings } from "@/src/context/SettingsContext";
import { useToast } from "@/src/context/ToastContext";
import { SHIFTS, prettyDate, addDays, todayStr } from "@/src/lib/shifts";
import { colors, fonts, spacing } from "@/src/theme";
import { apiGet } from "@/src/lib/api";
import { storage } from "@/src/utils/storage";
import { money } from "@/src/lib/format";
import CallRow from "@/src/components/CallRow";
import SummaryPanel from "@/src/components/SummaryPanel";

const TABS: { key: "all" | "day" | "evening" | "night"; label: string }[] = [
  { key: "all", label: "Full Day" },
  ...SHIFTS.map((s) => ({ key: s.key, label: s.label })),
];

const TYPE_TABS: { key: "all" | "cash_call" | "battery"; label: string }[] = [
  { key: "all", label: "All" },
  { key: "cash_call", label: "Cash Calls" },
  { key: "battery", label: "Batteries" },
];

export default function Dashboard() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user, logout } = useAuth();
  const { online, pending } = useNet();
  const { settings } = useSettings();
  const toast = useToast();
  const {
    date,
    setDate,
    shift,
    setShift,
    entries,
    summary,
    payouts,
    loading,
    offline,
    load,
    markEntry,
    deleteEntry,
    deletePayout,
    reloadRefs,
    driverNames,
    services,
  } = useLedger();

  const serviceNames = useMemo(() => services.map((s) => s.name), [services]);

  const unmarked = summary?.totals?.unmarked_count || 0;
  const isToday = date === todayStr();
  const shiftTitle = shift === "all" ? "Full Day Sheet" : SHIFTS.find((s) => s.key === shift)?.full;
  const owner = user?.role === "owner";

  const [snapshot, setSnapshot] = useState<any>(null);
  const [sec, setSec] = useState<any>(null);
  const [aaaDismissed, setAaaDismissed] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [typeFilter, setTypeFilter] = useState<"all" | "cash_call" | "battery">("all");

  const displayedEntries = useMemo(
    () =>
      typeFilter === "all"
        ? entries
        : entries.filter((e) => (e.entry_type || "cash_call") === typeFilter),
    [entries, typeFilter]
  );

  const onSyncNow = async () => {
    if (syncing) return;
    setSyncing(true);
    try {
      await trySync();
    } finally {
      setSyncing(false);
    }
  };

  const loadSnapshot = useCallback(async () => {
    try { const r = await apiGet("/dashboard/snapshot"); setSnapshot(r.data); } catch { /* ignore */ }
  }, []);
  const loadSec = useCallback(async () => {
    if (!owner) return;
    try { const r = await apiGet("/security/summary"); setSec(r.data); } catch { /* ignore */ }
  }, [owner]);
  useEffect(() => {
    loadSnapshot();
    loadSec();
    (async () => {
      const key = `aaa_banner_${todayStr()}`;
      const done = await storage.getItem(key, false as any);
      setAaaDismissed(!!done);
    })();
  }, [loadSnapshot, loadSec]);

  const dismissAaa = async () => {
    setAaaDismissed(true);
    await storage.setItem(`aaa_banner_${todayStr()}`, true as any);
  };

  // Remind dispatch about AAA surveys every hour while the app is open.
  useEffect(() => {
    const id = setInterval(() => {
      toast.show("Reminder: ask every AAA customer for a 5-star survey ⭐", "info");
    }, 60 * 60 * 1000);
    return () => clearInterval(id);
  }, [toast]);

  const onRefresh = async () => {
    await trySync();
    await Promise.all([load(), reloadRefs(), loadSnapshot(), loadSec()]);
  };

  const header = useMemo(
    () => (
      <View>
        {owner && sec && sec.unresolved > 0 && (
          <Pressable testID="security-alert-bar" onPress={() => router.push("/(app)/security")} style={styles.secBar}>
            <ShieldAlert size={16} color={colors.onBrand} />
            <Text style={styles.secText}>
              {sec.unresolved} security alert{sec.unresolved > 1 ? "s" : ""}
              {sec.critical > 0 ? ` · ${sec.critical} critical` : ""} — review activity
            </Text>
            <ChevronRight size={16} color={colors.onBrand} />
          </Pressable>
        )}
        {!aaaDismissed && (
          <Pressable testID="aaa-reminder-bar" onPress={() => router.push("/(app)/reminders")} style={styles.aaaBar}>
            <Star size={16} color={colors.onBrand} />
            <Text style={styles.aaaText}>Remind drivers about AAA surveys today — goal 90%+</Text>
            <Pressable testID="aaa-dismiss" onPress={dismissAaa} hitSlop={10}><X size={16} color={colors.onBrand} /></Pressable>
          </Pressable>
        )}
        {owner && snapshot && (
          <View style={styles.snapshot} testID="today-snapshot">
            <Text style={styles.snapshotTitle}>TODAY&apos;S SNAPSHOT</Text>
            <View style={styles.snapGrid}>
              <SnapStat label="REVENUE" value={money(snapshot.sales)} />
              <SnapStat label="CALLS" value={String(snapshot.calls)} />
              <SnapStat label="UNTURNED CASH" value={money(snapshot.unturned_cash)} warn={snapshot.unturned_cash > 0} />
              <SnapStat label="ON THE CLOCK" value={String(snapshot.clocked_in)} />
              <SnapStat label="TRUCKS NEED ATTN" value={String(snapshot.fleet_attention)} warn={snapshot.fleet_attention > 0} onPress={() => router.push("/(app)/fleet")} />
              <SnapStat label="OPEN COMPLAINTS" value={String(snapshot.open_complaints)} warn={snapshot.open_complaints > 0} onPress={() => router.push("/(app)/complaints")} />
            </View>
          </View>
        )}
        <View style={styles.actions}>
          <Pressable
            testID="start-cashcall-btn"
            style={styles.cashCallBtn}
            onPress={() => router.push("/(app)/wizard?mode=cash_call")}
          >
            <Phone size={20} color={colors.onBrand} strokeWidth={2.5} />
            <Text style={styles.cashCallText}>CASH CALL</Text>
          </Pressable>
          <Pressable
            testID="start-battery-btn"
            style={styles.secondaryBtn}
            onPress={() => router.push("/(app)/wizard?mode=battery")}
          >
            <BatteryCharging size={18} color={colors.onSurface} />
            <Text style={styles.secondaryText}>BATTERY</Text>
          </Pressable>
        </View>
        <View style={styles.actions}>
          <Pressable testID="open-charge-btn" style={styles.thirdBtn} onPress={() => router.push("/(app)/charge")}>
            <Receipt size={16} color={colors.onSurface2} />
            <Text style={styles.thirdText}>CHARGE DRIVER</Text>
          </Pressable>
          <Pressable testID="open-payout-btn" style={styles.thirdBtn} onPress={() => router.push("/(app)/payout")}>
            <HandCoins size={16} color={colors.onSurface2} />
            <Text style={styles.thirdText}>CASH PAYOUT</Text>
          </Pressable>
        </View>

        <View style={styles.sheetTitleRow}>
          <Text style={styles.sheetTitle}>{shiftTitle}</Text>
          <Text style={styles.count}>
            {displayedEntries.length} {displayedEntries.length === 1 ? "entry" : "entries"}
          </Text>
        </View>
      </View>
    ),
    [displayedEntries.length, shiftTitle, router, snapshot, aaaDismissed, owner, sec]
  );

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      {/* Brand header */}
      <View style={styles.topbar}>
        <View style={styles.brandRow}>
          <Image
            source={settings.logo_base64 ? { uri: settings.logo_base64 } : require("../../../assets/images/logo-mark.png")}
            style={styles.headerLogo}
            contentFit="contain"
          />
          <Text style={styles.brandSub} numberOfLines={1}>
            {user?.name} · {user?.role}
          </Text>
        </View>
        <View style={styles.topActions}>
          <Pressable testID="open-more-btn" onPress={() => router.push("/(app)/more")} style={styles.iconGhost}>
            <LayoutGrid size={18} color={colors.onSurface} />
          </Pressable>
          <Pressable testID="open-manage-btn" onPress={() => router.push("/(app)/manage")} style={styles.iconGhost}>
            <SlidersHorizontal size={18} color={colors.onSurface} />
          </Pressable>
          <Pressable
            testID="logout-btn"
            onPress={async () => {
              await logout();
              router.replace("/login");
            }}
            style={styles.outBtn}
          >
            <LogOut size={14} color={colors.onSurface} />
            <Text style={styles.outText}>OUT</Text>
          </Pressable>
        </View>
      </View>

      {/* Offline / sync bar */}
      {(!online || offline || pending > 0) && (
        <View style={styles.offlineBar} testID="offline-bar">
          <CloudOff size={14} color={colors.onBrand} />
          <Text style={styles.offlineText}>
            {online
              ? pending > 0
                ? `Syncing ${pending} change${pending > 1 ? "s" : ""}…`
                : "Showing saved data"
              : `Offline${pending > 0 ? ` · ${pending} queued` : ""} — changes save & sync later`}
          </Text>
          {pending > 0 && (
            <Pressable testID="sync-now-btn" onPress={onSyncNow} disabled={syncing} style={styles.syncNowBtn}>
              {syncing ? (
                <ActivityIndicator size="small" color={colors.onBrand} />
              ) : (
                <>
                  <RefreshCw size={13} color={colors.onBrand} />
                  <Text style={styles.syncNowText}>SYNC NOW</Text>
                </>
              )}
            </Pressable>
          )}
        </View>
      )}

      {/* Date nav */}
      <View style={styles.dateBar}>
        <Pressable testID="prev-day" style={styles.navBtn} onPress={() => setDate(addDays(date, -1))}>
          <ChevronLeft size={20} color={colors.onSurface} />
        </Pressable>
        <View style={styles.dateMid}>
          <Text style={styles.dateText}>{prettyDate(date)}</Text>
          {!isToday && (
            <Pressable testID="today-btn" onPress={() => setDate(todayStr())}>
              <Text style={styles.todayLink}>TODAY</Text>
            </Pressable>
          )}
        </View>
        <Pressable testID="next-day" style={styles.navBtn} onPress={() => setDate(addDays(date, 1))}>
          <ChevronRight size={20} color={colors.onSurface} />
        </Pressable>
      </View>

      {/* Shift tabs (horizontal scroller) */}
      <View style={styles.shiftWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.shiftRow}
        >
          {TABS.map((t) => {
            const active = shift === t.key;
            return (
              <Pressable
                key={t.key}
                testID={`shift-${t.key === "all" ? "all" : t.key}`}
                onPress={() => setShift(t.key)}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{t.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {/* Type filter (All / Cash Calls / Batteries) */}
      <View style={styles.typeRow}>
        {TYPE_TABS.map((t) => {
          const active = typeFilter === t.key;
          return (
            <Pressable
              key={t.key}
              testID={`type-${t.key}`}
              onPress={() => setTypeFilter(t.key)}
              style={[styles.typeChip, active && styles.typeChipActive]}
            >
              <Text style={[styles.typeText, active && styles.typeTextActive]}>{t.label}</Text>
            </Pressable>
          );
        })}
      </View>

      {/* Unmarked banner */}
      {unmarked > 0 && (
        <View style={styles.banner} testID="unmarked-banner">
          <AlertTriangle size={18} color={colors.onSurface} />
          <Text style={styles.bannerText}>
            {unmarked} call{unmarked > 1 ? "s" : ""} UNMARKED — mark before shift change.
          </Text>
        </View>
      )}

      {/* Entries list */}
      <FlatList
        data={displayedEntries}
        keyExtractor={(e) => e.id}
        renderItem={({ item }) => (
          <CallRow entry={item} onMark={markEntry} onDelete={deleteEntry} drivers={driverNames} services={serviceNames} />
        )}
        ListHeaderComponent={header}
        contentContainerStyle={{
          paddingHorizontal: spacing.lg,
          paddingTop: spacing.md,
          paddingBottom: insets.bottom + spacing.xxl,
        }}
        ListEmptyComponent={
          <View style={styles.empty} testID="entries-empty">
            <Text style={styles.emptyTitle}>No calls logged yet</Text>
            <Text style={styles.emptySub}>Tap CASH CALL when the phone rings.</Text>
          </View>
        }
        ListFooterComponent={
          <View style={{ marginTop: spacing.md }}>
            <SummaryPanel summary={summary} payouts={payouts} onDeletePayout={deletePayout} />
          </View>
        }
        refreshControl={
          <RefreshControl refreshing={loading} onRefresh={onRefresh} tintColor={colors.brand} />
        }
      />
    </View>
  );
}

function SnapStat({ label, value, warn, onPress }: any) {
  const Wrap: any = onPress ? Pressable : View;
  return (
    <Wrap style={styles.snapStat} onPress={onPress} testID={onPress ? `snap-${label}` : undefined}>
      <Text style={styles.snapLabel}>{label}</Text>
      <Text style={[styles.snapValue, warn && { color: colors.unmarked }]}>{value}</Text>
    </Wrap>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  aaaBar: { flexDirection: "row", alignItems: "center", gap: spacing.sm, backgroundColor: colors.battery, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, marginBottom: spacing.md },
  aaaText: { flex: 1, color: colors.onBrand, fontFamily: fonts.displayBold, fontSize: 12 },
  secBar: { flexDirection: "row", alignItems: "center", gap: spacing.sm, backgroundColor: colors.unmarked, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, marginBottom: spacing.md },
  secText: { flex: 1, color: colors.onBrand, fontFamily: fonts.displayBold, fontSize: 12 },
  snapshot: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface2, padding: spacing.md, marginBottom: spacing.md },
  snapshotTitle: { color: colors.brand, fontFamily: fonts.displayBold, fontSize: 11, letterSpacing: 1, marginBottom: spacing.sm },
  snapGrid: { flexDirection: "row", flexWrap: "wrap" },
  snapStat: { width: "33.33%", paddingVertical: spacing.sm },
  snapLabel: { color: colors.faint, fontFamily: fonts.displayBold, fontSize: 8, letterSpacing: 0.5 },
  snapValue: { color: colors.onSurface, fontFamily: fonts.monoBold, fontSize: 15, marginTop: 3 },
  topbar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  brandRow: { flexDirection: "column", gap: 2, flex: 1 },
  headerLogo: { width: 150, height: 40 },
  logo: { height: 36, width: 36, backgroundColor: colors.brand, alignItems: "center", justifyContent: "center" },
  brandName: { color: colors.onSurface, fontFamily: fonts.displayBlack, fontSize: 14, letterSpacing: 0.5 },
  brandSub: { color: colors.brand, fontFamily: fonts.mono, fontSize: 10, letterSpacing: 1, marginTop: 1 },
  topActions: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  iconGhost: {
    height: 38,
    width: 38,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  outBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    height: 38,
  },
  outText: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 11, letterSpacing: 1 },
  offlineBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.brandDim,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  offlineText: { color: colors.onBrand, fontFamily: fonts.displayBold, fontSize: 12, flex: 1 },
  syncNowBtn: {
    marginLeft: "auto",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    minWidth: 92,
    height: 30,
    paddingHorizontal: spacing.sm,
    borderWidth: 1,
    borderColor: colors.onBrand,
  },
  syncNowText: { color: colors.onBrand, fontFamily: fonts.displayBold, fontSize: 11, letterSpacing: 0.5 },
  dateBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  navBtn: {
    height: 44,
    width: 44,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  dateMid: { flex: 1, alignItems: "center" },
  dateText: { color: colors.onSurface, fontFamily: fonts.mono, fontSize: 14 },
  todayLink: { color: colors.brand, fontFamily: fonts.displayBold, fontSize: 11, letterSpacing: 1, marginTop: 2 },
  shiftWrap: { borderTopWidth: 1, borderTopColor: colors.border, borderBottomWidth: 1, borderBottomColor: colors.border },
  shiftRow: { paddingHorizontal: spacing.lg, gap: spacing.sm, paddingVertical: spacing.sm, alignItems: "center" },
  chip: {
    flexShrink: 0,
    height: 40,
    paddingHorizontal: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface2,
    alignItems: "center",
    justifyContent: "center",
  },
  chipActive: { backgroundColor: colors.brand, borderColor: colors.brand },
  chipText: { color: colors.muted, fontFamily: fonts.displayBold, fontSize: 12, letterSpacing: 0.5 },
  chipTextActive: { color: colors.onBrand },
  typeRow: {
    flexDirection: "row",
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  typeChip: {
    flex: 1,
    height: 34,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface2,
    alignItems: "center",
    justifyContent: "center",
  },
  typeChipActive: { backgroundColor: colors.surface3, borderColor: colors.onSurface2 },
  typeText: { color: colors.faint, fontFamily: fonts.displayBold, fontSize: 11, letterSpacing: 0.5 },
  typeTextActive: { color: colors.onSurface },
  banner: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.unmarked,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  bannerText: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 13, flex: 1 },
  actions: { flexDirection: "row", gap: spacing.sm, marginBottom: spacing.sm },
  cashCallBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    backgroundColor: colors.brand,
    height: 60,
  },
  cashCallText: { color: colors.onBrand, fontFamily: fonts.displayBlack, fontSize: 16, letterSpacing: 1 },
  secondaryBtn: {
    width: 130,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface2,
    height: 60,
  },
  secondaryText: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 12, letterSpacing: 0.5 },
  thirdBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface2,
    height: 48,
  },
  thirdText: { color: colors.onSurface2, fontFamily: fonts.displayBold, fontSize: 11, letterSpacing: 0.5 },
  sheetTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: spacing.sm,
    marginBottom: spacing.md,
  },
  sheetTitle: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 18 },
  count: { color: colors.faint, fontFamily: fonts.mono, fontSize: 12 },
  empty: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface2,
    padding: spacing.xxl,
    alignItems: "center",
  },
  emptyTitle: { color: colors.muted, fontFamily: fonts.displayBold, fontSize: 15 },
  emptySub: { color: colors.faint, fontSize: 13, marginTop: spacing.xs },
});
