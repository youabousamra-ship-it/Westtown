import { useCallback, useEffect, useState } from "react";
import { View, Text, StyleSheet, Pressable, ScrollView, ActivityIndicator, Modal } from "react-native";
import { useRouter } from "expo-router";
import { ChevronLeft, ChevronRight, LogIn, LogOut, Trash2, Clock, ShieldCheck, Star, X } from "lucide-react-native";
import ScreenHeader from "@/src/components/ScreenHeader";
import { apiGet, mutate, errorMessage } from "@/src/lib/api";
import { useAuth } from "@/src/context/AuthContext";
import { useToast } from "@/src/context/ToastContext";
import { todayStr, addDays, prettyDate } from "@/src/lib/shifts";
import { colors, fonts, spacing } from "@/src/theme";
import { money } from "@/src/lib/format";

const TRUCK_CHECK = ["Check fluids — oil, coolant, transmission, brake, washer",
  "Check tire pressure & condition on all tires", "Test all lights & emergency flashers",
  "Walk around the truck — winch, straps, chains, wheel lifts, safety gear"];

function weekBounds(anchor: string) {
  const [y, m, d] = anchor.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  const start = addDays(anchor, -((dt.getDay() + 6) % 7));
  return { from: start, to: addDays(start, 6) };
}
function timeStr(iso?: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

export default function TimeClock() {
  const { user } = useAuth();
  const toast = useToast();
  const router = useRouter();
  const owner = user?.role === "owner";
  const [date, setDate] = useState(todayStr());
  const [tc, setTc] = useState<any>({ punches: [] });
  const [emps, setEmps] = useState<any[]>([]);
  const [week, setWeek] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [prompt, setPrompt] = useState<{ name: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [t, e] = await Promise.all([apiGet("/timeclock", { date }), apiGet("/employees")]);
      setTc(t.data);
      setEmps(e.data || []);
      const wb = weekBounds(date);
      const w = await apiGet(owner ? "/payroll" : "/timeclock/summary", { date_from: wb.from, date_to: wb.to });
      setWeek(w.data);
    } catch (e) { toast.show(errorMessage(e), "error"); }
    setLoading(false);
  }, [date, owner]);
  useEffect(() => { load(); }, [load]);

  const openIds = new Set((tc.punches || []).filter((p: any) => !p.clock_out).map((p: any) => p.employee_id));

  const act = async (path: string, body: any) => {
    try {
      const r = await mutate("POST", path, body);
      if (r.queued) toast.show("Saved offline", "info");
      await load();
      if (path === "/timeclock/punch") setPrompt({ name: body.employee_name });
    }
    catch (e) { toast.show(errorMessage(e), "error"); }
  };
  const del = async (id: string) => { await mutate("DELETE", `/timeclock/${id}`); load(); };

  return (
    <View style={styles.root}>
      <ScreenHeader title="Time Clock" subtitle={`${tc.clocked_in_count || 0} on the clock`} />
      <View style={styles.nav}>
        <Pressable testID="tc-prev" onPress={() => setDate(addDays(date, -1))} style={styles.navBtn}><ChevronLeft size={18} color={colors.onSurface} /></Pressable>
        <Text style={styles.navDate}>{prettyDate(date)}</Text>
        <Pressable testID="tc-next" onPress={() => setDate(addDays(date, 1))} style={styles.navBtn}><ChevronRight size={18} color={colors.onSurface} /></Pressable>
      </View>

      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: 60 }} testID="timeclock-content">
        {loading && <ActivityIndicator color={colors.brand} />}

        <Text style={styles.section}>PUNCH EMPLOYEES</Text>
        {emps.length === 0 && <Text style={styles.empty}>Add employees first (More → Employees).</Text>}
        {emps.map((e) => {
          const isIn = openIds.has(e.id);
          return (
            <View key={e.id} style={styles.empRow}>
              <Text style={styles.empName}>{e.name}</Text>
              {isIn ? (
                <Pressable testID={`punch-out-${e.name}`} onPress={() => act("/timeclock/out", { employee_id: e.id, employee_name: e.name })} style={[styles.btn, { borderColor: colors.unmarked }]}>
                  <LogOut size={16} color={colors.unmarked} /><Text style={[styles.btnText, { color: colors.unmarked }]}>OUT</Text>
                </Pressable>
              ) : (
                <Pressable testID={`punch-in-${e.name}`} onPress={() => act("/timeclock/punch", { employee_id: e.id, employee_name: e.name })} style={[styles.btn, { borderColor: colors.cash }]}>
                  <LogIn size={16} color={colors.cash} /><Text style={[styles.btnText, { color: colors.cash }]}>IN</Text>
                </Pressable>
              )}
            </View>
          );
        })}

        <Text style={styles.section}>TODAY&apos;S PUNCHES</Text>
        {(tc.punches || []).length === 0 && <Text style={styles.empty}>No punches yet.</Text>}
        {(tc.punches || []).map((p: any) => (
          <View key={p.id} style={styles.punch} testID={`punch-${p.id}`}>
            <View style={{ flex: 1 }}>
              <Text style={styles.empName}>{p.employee_name}</Text>
              <Text style={styles.punchTime}>{timeStr(p.clock_in)} → {p.clock_out ? timeStr(p.clock_out) : "on clock"}</Text>
            </View>
            <Text style={styles.hours}>{p.clock_out ? `${p.hours}h` : <Clock size={14} color={colors.brand} />}</Text>
            <Pressable testID={`punch-del-${p.id}`} onPress={() => del(p.id)} style={{ padding: 6 }}><Trash2 size={16} color={colors.faint} /></Pressable>
          </View>
        ))}

        {week && (
          <View style={styles.panel} testID="week-summary">
            <Text style={styles.section}>THIS WEEK {owner ? "· PAYROLL" : "· HOURS"}</Text>
            {(week.rows || []).length === 0 && <Text style={styles.empty}>No hours this week.</Text>}
            {(week.rows || []).map((r: any) => (
              <View key={r.employee_id} style={styles.wkRow}>
                <Text style={[styles.empName, { flex: 1 }]}>{r.employee_name}</Text>
                <Text style={styles.hours}>{r.hours}h</Text>
                {owner && <Text style={styles.gross}>{money(r.gross_pay)}</Text>}
              </View>
            ))}
            <View style={styles.wkTotal}>
              <Text style={[styles.empName, { flex: 1 }]}>TOTAL</Text>
              <Text style={styles.hours}>{week.total_hours}h</Text>
              {owner && <Text style={[styles.gross, { color: colors.brand }]}>{money(week.total_gross)}</Text>}
            </View>
          </View>
        )}
      </ScrollView>

      <Modal visible={!!prompt} transparent animationType="fade" onRequestClose={() => setPrompt(null)}>
        <View style={styles.overlay}>
          <View style={styles.modal} testID="punch-reminder">
            <View style={styles.modalHead}>
              <Text style={styles.modalTitle}>{prompt?.name} clocked in</Text>
              <Pressable testID="prompt-close" onPress={() => setPrompt(null)} style={styles.closeBtn}><X size={18} color={colors.muted} /></Pressable>
            </View>
            <View style={styles.reminderBox}>
              <View style={styles.reminderHead}><ShieldCheck size={16} color={colors.brand} /><Text style={styles.reminderHeadText}>REMIND THE DRIVER — TRUCK CHECK</Text></View>
              {TRUCK_CHECK.map((t, i) => (
                <View key={i} style={styles.reminderItem}><Text style={styles.bullet}>•</Text><Text style={styles.reminderText}>{t}</Text></View>
              ))}
            </View>
            <View style={[styles.reminderBox, { borderColor: colors.battery }]}>
              <View style={styles.reminderHead}><Star size={16} color={colors.battery} /><Text style={[styles.reminderHeadText, { color: colors.battery }]}>AAA SURVEYS</Text></View>
              <Text style={styles.reminderText}>Tell drivers to ask AAA members for a 5/5 survey. Our goal is to keep the score above 90%.</Text>
            </View>
            <View style={{ flexDirection: "row", gap: spacing.sm, marginTop: spacing.md }}>
              <Pressable testID="prompt-dismiss" onPress={() => setPrompt(null)} style={styles.ghostBtn}><Text style={styles.ghostText}>GOT IT</Text></Pressable>
              <Pressable testID="prompt-inspection" onPress={() => { setPrompt(null); router.push("/(app)/safety"); }} style={styles.primaryBtn}><Text style={styles.primaryText}>START INSPECTION</Text></Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  nav: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  navBtn: { height: 40, width: 44, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  navDate: { color: colors.onSurface, fontFamily: fonts.mono, fontSize: 13 },
  section: { color: colors.brand, fontFamily: fonts.displayBold, fontSize: 12, letterSpacing: 1, marginTop: spacing.sm },
  empty: { color: colors.faint, fontSize: 13 },
  empRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border, paddingHorizontal: spacing.md, height: 52 },
  empName: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 15 },
  btn: { flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1, paddingHorizontal: spacing.md, height: 40 },
  btnText: { fontFamily: fonts.displayBold, fontSize: 13, letterSpacing: 1 },
  punch: { flexDirection: "row", alignItems: "center", gap: spacing.sm, backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  punchTime: { color: colors.faint, fontFamily: fonts.mono, fontSize: 11, marginTop: 2 },
  hours: { color: colors.onSurface, fontFamily: fonts.monoBold, fontSize: 13, minWidth: 34, textAlign: "right" },
  panel: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface2, padding: spacing.md, gap: spacing.sm },
  wkRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  gross: { color: colors.cash, fontFamily: fonts.monoBold, fontSize: 13, minWidth: 70, textAlign: "right" },
  wkTotal: { flexDirection: "row", alignItems: "center", gap: spacing.md, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.sm },
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.7)", justifyContent: "center", padding: spacing.lg },
  modal: { backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.borderStrong, padding: spacing.lg },
  modalHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: spacing.md },
  modalTitle: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 18 },
  closeBtn: { height: 32, width: 32, alignItems: "center", justifyContent: "center" },
  reminderBox: { borderWidth: 1, borderColor: colors.brand, padding: spacing.md, gap: 6, marginBottom: spacing.sm },
  reminderHead: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 4 },
  reminderHeadText: { color: colors.brand, fontFamily: fonts.displayBold, fontSize: 11, letterSpacing: 0.5 },
  reminderItem: { flexDirection: "row", gap: 6 },
  bullet: { color: colors.muted, fontSize: 14 },
  reminderText: { color: colors.onSurface2, fontSize: 13, flex: 1, lineHeight: 18 },
  ghostBtn: { flex: 1, borderWidth: 1, borderColor: colors.border, height: 50, alignItems: "center", justifyContent: "center" },
  ghostText: { color: colors.muted, fontFamily: fonts.displayBold, fontSize: 13 },
  primaryBtn: { flex: 2, backgroundColor: colors.brand, height: 50, alignItems: "center", justifyContent: "center" },
  primaryText: { color: colors.onBrand, fontFamily: fonts.displayBold, fontSize: 13, letterSpacing: 1 },
});
