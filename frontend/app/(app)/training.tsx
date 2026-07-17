import { useCallback, useEffect, useState } from "react";
import { View, Text, StyleSheet, Pressable, TextInput, ActivityIndicator, ScrollView } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { Plus, Trash2, Check, ChevronLeft, GraduationCap, CircleCheck, User } from "lucide-react-native";
import ScreenHeader from "@/src/components/ScreenHeader";
import { apiGet, mutate, errorMessage } from "@/src/lib/api";
import { useAuth } from "@/src/context/AuthContext";
import { useToast } from "@/src/context/ToastContext";
import { colors, fonts, spacing } from "@/src/theme";

export default function Training() {
  const { user } = useAuth();
  const owner = user?.role === "owner";
  const toast = useToast();
  const [trainees, setTrainees] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [trainer, setTrainer] = useState(user?.name || "");
  const [detail, setDetail] = useState<any>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try { const r = await apiGet("/training"); setTrainees(r.data || []); }
    catch (e) { toast.show(errorMessage(e), "error"); }
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  const openDetail = async (id: string) => {
    try { const r = await apiGet(`/training/${id}`); setDetail(r.data); }
    catch (e) { toast.show(errorMessage(e), "error"); }
  };
  const add = async () => {
    if (!name.trim()) { toast.show("Enter driver name", "error"); return; }
    try {
      await mutate("POST", "/training", { name: name.trim(), trainer: trainer.trim() });
      toast.show("Trainee added", "success");
      setName(""); setAdding(false); load();
    } catch (e) { toast.show(errorMessage(e), "error"); }
  };
  const del = async (id: string) => { await mutate("DELETE", `/training/${id}`); load(); };

  const toggle = async (item: any) => {
    if (!detail) return;
    const done = !item.done;
    setDetail((d: any) => {
      const items = d.items.map((it: any) => it.item_id === item.item_id ? { ...it, done, trainer: done ? user?.name : "" } : it);
      const dn = items.filter((it: any) => it.done).length;
      return { ...d, items, done: dn, pct: Math.round((dn / d.total) * 100) };
    });
    try {
      await mutate("POST", `/training/${detail.trainee.id}/mark`, { item_id: item.item_id, category: item.category, text: item.text, done });
    } catch (e) { toast.show(errorMessage(e), "error"); }
  };
  const setStatus = async (status: string) => {
    if (!detail) return;
    await mutate("PATCH", `/training/${detail.trainee.id}`, { status });
    setDetail((d: any) => ({ ...d, trainee: { ...d.trainee, status } }));
    toast.show(status === "completed" ? "Marked graduated" : "Back in training", "success");
    load();
  };

  // ----- detail view -----
  if (detail) {
    const t = detail.trainee;
    const cats: string[] = [];
    const grouped: Record<string, any[]> = {};
    for (const it of detail.items) {
      if (!grouped[it.category]) { grouped[it.category] = []; cats.push(it.category); }
      grouped[it.category].push(it);
    }
    const graduated = t.status === "completed";
    return (
      <View style={styles.root}>
        <ScreenHeader title={t.name} subtitle={`${detail.done}/${detail.total} complete · ${detail.pct}%`} />
        <Pressable testID="training-back" onPress={() => setDetail(null)} style={styles.backBar}>
          <ChevronLeft size={18} color={colors.brand} /><Text style={styles.backText}>ALL TRAINEES</Text>
        </Pressable>
        <View style={styles.progWrap}>
          <View style={styles.progTrack}><View style={[styles.progFill, { width: `${detail.pct}%`, backgroundColor: graduated ? colors.cash : colors.brand }]} /></View>
        </View>
        <KeyboardAwareScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg, paddingBottom: 80 }} testID="training-detail">
          {cats.map((cat) => (
            <View key={cat} style={{ gap: spacing.sm }}>
              <View style={styles.groupHead}><GraduationCap size={15} color={colors.brand} /><Text style={styles.groupTitle}>{cat}</Text></View>
              {grouped[cat].map((it) => (
                <Pressable key={it.item_id} testID={`train-item-${it.item_id}`} onPress={() => toggle(it)} style={[styles.item, it.done && styles.itemDone]}>
                  <View style={[styles.check, it.done ? styles.checkOn : styles.checkOff]}>{it.done ? <Check size={15} color={colors.onBrand} /> : null}</View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.itemText, it.done && styles.itemTextDone]}>{it.text}</Text>
                    {it.done && it.trainer ? <Text style={styles.itemMeta}>✓ {it.trainer} · {it.date}</Text> : null}
                  </View>
                </Pressable>
              ))}
            </View>
          ))}
          <Pressable testID="training-status-btn" onPress={() => setStatus(graduated ? "in_training" : "completed")} style={[styles.gradBtn, graduated && { backgroundColor: colors.surface2, borderColor: colors.border, borderWidth: 1 }]}>
            <CircleCheck size={18} color={graduated ? colors.muted : colors.onBrand} />
            <Text style={[styles.gradText, graduated && { color: colors.muted }]}>{graduated ? "REOPEN TRAINING" : "MARK GRADUATED — CLEARED FOR SOLO"}</Text>
          </Pressable>
        </KeyboardAwareScrollView>
      </View>
    );
  }

  // ----- list view -----
  return (
    <View style={styles.root}>
      <ScreenHeader title="Driver Training" subtitle="One-on-one new driver checklist" />
      {adding ? (
        <View style={styles.addForm}>
          <TextInput style={styles.input} placeholder="New driver name" placeholderTextColor={colors.faint} value={name} onChangeText={setName} testID="trainee-name" />
          <TextInput style={styles.input} placeholder="Trainer" placeholderTextColor={colors.faint} value={trainer} onChangeText={setTrainer} testID="trainee-trainer" />
          <View style={{ flexDirection: "row", gap: spacing.sm }}>
            <Pressable testID="trainee-cancel" onPress={() => setAdding(false)} style={styles.cancelBtn}><Text style={styles.cancelText}>CANCEL</Text></Pressable>
            <Pressable testID="trainee-save" onPress={add} style={styles.saveBtn}><Text style={styles.saveText}>START TRAINING</Text></Pressable>
          </View>
        </View>
      ) : (
        <Pressable testID="trainee-add-btn" onPress={() => setAdding(true)} style={styles.addBar}>
          <Plus size={18} color={colors.onBrand} /><Text style={styles.addBarText}>NEW DRIVER</Text>
        </Pressable>
      )}
      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm, paddingBottom: 60 }} testID="training-list">
        {loading && <ActivityIndicator color={colors.brand} />}
        {!loading && trainees.length === 0 && <Text style={styles.empty}>No trainees yet. Add a new driver to start their checklist.</Text>}
        {trainees.map((t) => {
          const grad = t.status === "completed";
          return (
            <Pressable key={t.id} testID={`trainee-${t.name}`} onPress={() => openDetail(t.id)} style={styles.card}>
              <View style={[styles.avatar, grad && { borderColor: colors.cash }]}>
                {grad ? <CircleCheck size={20} color={colors.cash} /> : <User size={20} color={colors.brand} />}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{t.name}</Text>
                <Text style={styles.meta}>{grad ? "Graduated · cleared for solo" : `Started ${t.start_date}${t.trainer ? ` · ${t.trainer}` : ""}`}</Text>
                <View style={styles.progTrackSm}><View style={[styles.progFill, { width: `${t.pct}%`, backgroundColor: grad ? colors.cash : colors.brand }]} /></View>
              </View>
              <View style={{ alignItems: "flex-end", gap: 6 }}>
                <Text style={[styles.pct, grad && { color: colors.cash }]}>{t.pct}%</Text>
                {owner && <Pressable testID={`trainee-del-${t.name}`} onPress={() => del(t.id)} hitSlop={8}><Trash2 size={15} color={colors.faint} /></Pressable>}
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  addBar: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, backgroundColor: colors.brand, height: 52, marginHorizontal: spacing.lg },
  addBarText: { color: colors.onBrand, fontFamily: fonts.displayBold, fontSize: 14, letterSpacing: 1 },
  addForm: { paddingHorizontal: spacing.lg, gap: spacing.sm },
  input: { backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border, color: colors.onSurface, fontSize: 15, paddingHorizontal: spacing.md, height: 46 },
  cancelBtn: { flex: 1, borderWidth: 1, borderColor: colors.border, height: 48, alignItems: "center", justifyContent: "center" },
  cancelText: { color: colors.muted, fontFamily: fonts.displayBold, fontSize: 13 },
  saveBtn: { flex: 2, backgroundColor: colors.brand, height: 48, alignItems: "center", justifyContent: "center" },
  saveText: { color: colors.onBrand, fontFamily: fonts.displayBold, fontSize: 13, letterSpacing: 1 },
  empty: { color: colors.faint, textAlign: "center", marginTop: spacing.xl, lineHeight: 20 },
  card: { flexDirection: "row", alignItems: "center", gap: spacing.md, backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border, padding: spacing.md },
  avatar: { height: 44, width: 44, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  name: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 16 },
  meta: { color: colors.faint, fontSize: 11, marginTop: 2 },
  pct: { color: colors.onSurface, fontFamily: fonts.monoBold, fontSize: 15 },
  progTrackSm: { height: 6, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, marginTop: 6 },
  backBar: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  backText: { color: colors.brand, fontFamily: fonts.displayBold, fontSize: 12, letterSpacing: 0.5 },
  progWrap: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  progTrack: { height: 10, backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border },
  progFill: { height: "100%" },
  groupHead: { flexDirection: "row", alignItems: "center", gap: 6 },
  groupTitle: { color: colors.brand, fontFamily: fonts.displayBold, fontSize: 13, letterSpacing: 0.5, textTransform: "uppercase" },
  item: { flexDirection: "row", alignItems: "center", gap: spacing.md, backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border, padding: spacing.md },
  itemDone: { borderColor: colors.brand },
  check: { height: 26, width: 26, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  checkOn: { backgroundColor: colors.brand, borderColor: colors.brand },
  checkOff: { borderColor: colors.borderStrong },
  itemText: { color: colors.onSurface2, fontSize: 14, lineHeight: 19 },
  itemTextDone: { color: colors.muted },
  itemMeta: { color: colors.cash, fontFamily: fonts.mono, fontSize: 10, marginTop: 3 },
  gradBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, backgroundColor: colors.brand, height: 54, marginTop: spacing.sm },
  gradText: { color: colors.onBrand, fontFamily: fonts.displayBold, fontSize: 13, letterSpacing: 0.5 },
});
