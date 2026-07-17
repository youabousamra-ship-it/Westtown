import { useCallback, useEffect, useState } from "react";
import { View, Text, StyleSheet, Pressable, TextInput, ActivityIndicator, ScrollView, Modal, Share } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { ChevronLeft, ChevronRight, Pencil, X, Star, Trophy, Share2 } from "lucide-react-native";
import ScreenHeader from "@/src/components/ScreenHeader";
import { apiGet, mutate, errorMessage } from "@/src/lib/api";
import { useAuth } from "@/src/context/AuthContext";
import { useToast } from "@/src/context/ToastContext";
import { todayStr, addDays } from "@/src/lib/shifts";
import { colors, fonts, spacing } from "@/src/theme";
import { money } from "@/src/lib/format";

function weekBounds(anchor: string) {
  const [y, m, d] = anchor.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  const start = addDays(anchor, -((dt.getDay() + 6) % 7));
  return { from: start, to: addDays(start, 6) };
}
const fmtLabel = (s: string) => {
  const d = new Date(s + "T00:00:00");
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
};

export default function Scorecard() {
  const { user } = useAuth();
  const owner = user?.role === "owner";
  const toast = useToast();
  const [anchor, setAnchor] = useState(todayStr());
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [edit, setEdit] = useState<any>(null);

  const wb = weekBounds(anchor);
  const load = useCallback(async () => {
    setLoading(true);
    try { const r = await apiGet("/scorecard", { date_from: wb.from, date_to: wb.to }); setData(r.data); }
    catch (e) { toast.show(errorMessage(e), "error"); }
    setLoading(false);
  }, [anchor]);
  useEffect(() => { load(); }, [load]);

  const num = (v: any) => parseFloat(v) || 0;
  const openEdit = (r: any) => setEdit({
    driver_name: r.driver_name,
    aaa_survey_score: String(r.aaa_survey_score || ""), response_time_min: String(r.response_time_min || ""),
    on_time_pct: String(r.on_time_pct || ""), damage_claims: String(r.damage_claims || ""),
    cleanliness_score: String(r.cleanliness_score || ""), notes: r.notes || "",
  });
  const saveEdit = async () => {
    try {
      await mutate("POST", "/scorecard", {
        driver_name: edit.driver_name, date: wb.to,
        aaa_survey_score: num(edit.aaa_survey_score), response_time_min: num(edit.response_time_min),
        on_time_pct: num(edit.on_time_pct), damage_claims: num(edit.damage_claims),
        cleanliness_score: num(edit.cleanliness_score), notes: edit.notes,
      });
      toast.show("Scorecard updated", "success");
      setEdit(null); load();
    } catch (e) { toast.show(errorMessage(e), "error"); }
  };

  const goalMet = data && data.company_aaa >= data.aaa_goal;

  const shareReport = async () => {
    if (!data) return;
    const lines = [
      `WEST TOWN TOWING — Weekly Driver Scorecard`,
      `${fmtLabel(wb.from)} – ${fmtLabel(wb.to)}`,
      ``,
      `Company AAA: ${data.company_aaa}% (goal ${data.aaa_goal}%) — ${data.company_aaa === 0 ? "no data" : goalMet ? "ON TARGET" : "BELOW GOAL"}`,
      ``,
    ];
    if (data.rows.length === 0) {
      lines.push("No driver activity this week.");
    } else {
      data.rows.forEach((r: any) => {
        lines.push(`• ${r.driver_name}`);
        lines.push(`   AAA ${r.aaa_survey_score || 0}% · ${r.calls} calls · ${money(r.revenue)}`);
        const extra = [
          r.complaints ? `${r.complaints} complaint${r.complaints === 1 ? "" : "s"}` : null,
          r.on_time_pct ? `on-time ${r.on_time_pct}%` : null,
          r.cleanliness_score ? `clean ${r.cleanliness_score}%` : null,
          r.damage_claims ? `${r.damage_claims} damage` : null,
        ].filter(Boolean).join(" · ");
        if (extra) lines.push(`   ${extra}`);
      });
    }
    try { await Share.share({ message: lines.join("\n") }); }
    catch { toast.show("Could not open share", "error"); }
  };

  return (
    <View style={styles.root}>
      <ScreenHeader title="Driver Scorecard" subtitle={`${fmtLabel(wb.from)} – ${fmtLabel(wb.to)}`} />
      <View style={styles.nav}>
        <Pressable testID="sc-prev" onPress={() => setAnchor(addDays(anchor, -7))} style={styles.navBtn}><ChevronLeft size={18} color={colors.onSurface} /></Pressable>
        <Pressable testID="sc-today" onPress={() => setAnchor(todayStr())}><Text style={styles.navToday}>THIS WEEK</Text></Pressable>
        <Pressable testID="sc-next" onPress={() => setAnchor(addDays(anchor, 7))} style={styles.navBtn}><ChevronRight size={18} color={colors.onSurface} /></Pressable>
      </View>
      <Pressable testID="sc-share" onPress={shareReport} style={styles.shareBtn}>
        <Share2 size={16} color={colors.onBrand} /><Text style={styles.shareText}>SHARE WEEKLY REPORT</Text>
      </Pressable>

      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm, paddingBottom: 60 }} testID="scorecard-content">
        {loading && <ActivityIndicator color={colors.brand} />}
        {data && (
          <View style={[styles.goalCard, { borderColor: goalMet ? colors.cash : colors.battery }]} testID="aaa-goal-card">
            <Trophy size={22} color={goalMet ? colors.cash : colors.battery} />
            <View style={{ flex: 1 }}>
              <Text style={styles.goalLabel}>COMPANY AAA SCORE</Text>
              <Text style={[styles.goalVal, { color: goalMet ? colors.cash : colors.battery }]}>{data.company_aaa}% <Text style={styles.goalGoal}>/ {data.aaa_goal}% goal</Text></Text>
            </View>
            <Text style={[styles.goalTag, { color: goalMet ? colors.cash : colors.battery }]}>{data.company_aaa === 0 ? "NO DATA" : goalMet ? "ON TARGET" : "BELOW GOAL"}</Text>
          </View>
        )}
        {data && data.rows.length === 0 && <Text style={styles.empty}>No driver activity this week.</Text>}
        {data && data.rows.map((r: any) => (
          <View key={r.driver_name} style={styles.card} testID={`sc-row-${r.driver_name}`}>
            <View style={styles.cardTop}>
              <Text style={styles.name}>{r.driver_name}</Text>
              {r.aaa_survey_score > 0 && <View style={styles.aaaChip}><Star size={11} color={colors.battery} /><Text style={styles.aaaText}>{r.aaa_survey_score}%</Text></View>}
              {owner && <Pressable testID={`sc-edit-${r.driver_name}`} onPress={() => openEdit(r)} style={styles.editBtn}><Pencil size={14} color={colors.muted} /></Pressable>}
            </View>
            <View style={styles.metrics}>
              <Metric label="CALLS" value={String(r.calls)} />
              <Metric label="REVENUE" value={money(r.revenue)} />
              <Metric label="COMPLAINTS" value={String(r.complaints)} bad={r.complaints > 0} />
              <Metric label="INSPECTIONS" value={`${r.inspections_passed}/${r.inspections_done}`} />
              <Metric label="ON-TIME" value={r.on_time_pct ? `${r.on_time_pct}%` : "—"} />
              <Metric label="RESPONSE" value={r.response_time_min ? `${r.response_time_min}m` : "—"} />
              <Metric label="CLEANLINESS" value={r.cleanliness_score ? `${r.cleanliness_score}%` : "—"} />
              <Metric label="DAMAGE" value={String(r.damage_claims)} bad={r.damage_claims > 0} />
            </View>
            {r.notes ? <Text style={styles.notes}>{r.notes}</Text> : null}
          </View>
        ))}
      </ScrollView>

      <Modal visible={!!edit} transparent animationType="fade" onRequestClose={() => setEdit(null)}>
        <View style={styles.overlay}>
          <KeyboardAwareScrollView bottomOffset={20} contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: spacing.lg }}>
            <View style={styles.modal} testID="sc-edit-modal">
              <View style={styles.modalHead}>
                <Text style={styles.modalTitle}>{edit?.driver_name}</Text>
                <Pressable testID="sc-edit-close" onPress={() => setEdit(null)} style={styles.closeBtn}><X size={18} color={colors.muted} /></Pressable>
              </View>
              {edit && (
                <>
                  <View style={styles.row}>
                    <Field label="AAA SURVEY %" v={edit.aaa_survey_score} onC={(t) => setEdit((e: any) => ({ ...e, aaa_survey_score: t }))} tid="f-aaa" />
                    <Field label="ON-TIME %" v={edit.on_time_pct} onC={(t) => setEdit((e: any) => ({ ...e, on_time_pct: t }))} tid="f-ontime" />
                  </View>
                  <View style={styles.row}>
                    <Field label="RESPONSE (MIN)" v={edit.response_time_min} onC={(t) => setEdit((e: any) => ({ ...e, response_time_min: t }))} tid="f-response" />
                    <Field label="CLEANLINESS %" v={edit.cleanliness_score} onC={(t) => setEdit((e: any) => ({ ...e, cleanliness_score: t }))} tid="f-clean" />
                  </View>
                  <Field label="DAMAGE CLAIMS" v={edit.damage_claims} onC={(t) => setEdit((e: any) => ({ ...e, damage_claims: t }))} tid="f-damage" />
                  <Text style={styles.fLabel}>NOTES</Text>
                  <TextInput style={[styles.input, { height: 60, textAlignVertical: "top", paddingTop: spacing.sm }]} multiline value={edit.notes} onChangeText={(t) => setEdit((e: any) => ({ ...e, notes: t }))} placeholder="Coaching notes" placeholderTextColor={colors.faint} testID="f-notes" />
                  <Pressable testID="sc-edit-save" onPress={saveEdit} style={styles.saveBtn}><Text style={styles.saveText}>SAVE SCORECARD</Text></Pressable>
                </>
              )}
            </View>
          </KeyboardAwareScrollView>
        </View>
      </Modal>
    </View>
  );
}

function Metric({ label, value, bad }: any) {
  return (
    <View style={styles.metric}>
      <Text style={styles.mLabel}>{label}</Text>
      <Text style={[styles.mValue, bad && { color: colors.unmarked }]}>{value}</Text>
    </View>
  );
}
function Field({ label, v, onC, tid }: any) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={styles.fLabel}>{label}</Text>
      <TextInput style={[styles.input, { fontFamily: fonts.monoBold }]} keyboardType="decimal-pad" value={v} onChangeText={onC} placeholder="0" placeholderTextColor={colors.faint} testID={tid} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  nav: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  navBtn: { height: 40, width: 44, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  navToday: { color: colors.brand, fontFamily: fonts.displayBold, fontSize: 12, letterSpacing: 1 },
  shareBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, backgroundColor: colors.brand, height: 46, marginHorizontal: spacing.lg, marginBottom: spacing.sm },
  shareText: { color: colors.onBrand, fontFamily: fonts.displayBold, fontSize: 13, letterSpacing: 1 },
  goalCard: { flexDirection: "row", alignItems: "center", gap: spacing.md, borderWidth: 1, backgroundColor: colors.surface2, padding: spacing.md },
  goalLabel: { color: colors.faint, fontFamily: fonts.displayBold, fontSize: 10, letterSpacing: 0.8 },
  goalVal: { fontFamily: fonts.monoBold, fontSize: 24, marginTop: 2 },
  goalGoal: { color: colors.muted, fontFamily: fonts.mono, fontSize: 12 },
  goalTag: { fontFamily: fonts.displayBold, fontSize: 11 },
  empty: { color: colors.faint, textAlign: "center", marginTop: spacing.xl },
  card: { backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border, padding: spacing.md },
  cardTop: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  name: { flex: 1, color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 16 },
  aaaChip: { flexDirection: "row", alignItems: "center", gap: 4, borderWidth: 1, borderColor: colors.battery, paddingHorizontal: spacing.sm, paddingVertical: 4 },
  aaaText: { color: colors.battery, fontFamily: fonts.monoBold, fontSize: 12 },
  editBtn: { height: 32, width: 32, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.border },
  metrics: { flexDirection: "row", flexWrap: "wrap", marginTop: spacing.sm },
  metric: { width: "25%", paddingVertical: spacing.sm },
  mLabel: { color: colors.faint, fontFamily: fonts.displayBold, fontSize: 8, letterSpacing: 0.5 },
  mValue: { color: colors.onSurface, fontFamily: fonts.monoBold, fontSize: 14, marginTop: 3 },
  notes: { color: colors.onSurface2, fontSize: 12, marginTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.divider, paddingTop: spacing.sm },
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.7)" },
  modal: { backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.borderStrong, padding: spacing.lg },
  modalHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: spacing.md },
  modalTitle: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 18 },
  closeBtn: { height: 32, width: 32, alignItems: "center", justifyContent: "center" },
  row: { flexDirection: "row", gap: spacing.sm },
  fLabel: { color: colors.faint, fontFamily: fonts.displayBold, fontSize: 10, letterSpacing: 1, marginBottom: 4, marginTop: 6 },
  input: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, color: colors.onSurface, fontSize: 15, paddingHorizontal: spacing.md, height: 46 },
  saveBtn: { backgroundColor: colors.brand, height: 52, alignItems: "center", justifyContent: "center", marginTop: spacing.lg },
  saveText: { color: colors.onBrand, fontFamily: fonts.displayBold, fontSize: 14, letterSpacing: 1 },
});
