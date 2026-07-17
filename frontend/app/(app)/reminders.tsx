import { useCallback, useEffect, useState } from "react";
import { View, Text, StyleSheet, Pressable, TextInput, ActivityIndicator } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { Plus, Trash2, Check, X, ListChecks } from "lucide-react-native";
import ScreenHeader from "@/src/components/ScreenHeader";
import { apiGet, mutate, errorMessage } from "@/src/lib/api";
import { useAuth } from "@/src/context/AuthContext";
import { useToast } from "@/src/context/ToastContext";
import { colors, fonts, spacing } from "@/src/theme";

export default function Reminders() {
  const { user } = useAuth();
  const owner = user?.role === "owner";
  const toast = useToast();
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [adding, setAdding] = useState(false);
  const [category, setCategory] = useState("");
  const [text, setText] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try { const r = await apiGet("/reminders"); setRows(r.data || []); }
    catch (e) { toast.show(errorMessage(e), "error"); }
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  const categories: string[] = [];
  const grouped: Record<string, any[]> = {};
  for (const r of rows) {
    if (!grouped[r.category]) { grouped[r.category] = []; categories.push(r.category); }
    grouped[r.category].push(r);
  }

  const add = async () => {
    if (!text.trim()) { toast.show("Enter reminder text", "error"); return; }
    try {
      await mutate("POST", "/reminders", { category: category.trim() || "General", text: text.trim() });
      toast.show("Reminder added", "success");
      setText(""); setCategory(""); setAdding(false); load();
    } catch (e) { toast.show(errorMessage(e), "error"); }
  };
  const toggle = async (r: any) => { await mutate("PATCH", `/reminders/${r.id}`, { active: !r.active }); load(); };
  const del = async (id: string) => { await mutate("DELETE", `/reminders/${id}`); load(); };

  return (
    <View style={styles.root}>
      <ScreenHeader title="Driver Reminders" subtitle="Daily / weekly checklist" />
      {owner && (
        adding ? (
          <View style={styles.addForm}>
            <TextInput style={styles.input} placeholder="Category (e.g. Safety)" placeholderTextColor={colors.faint} value={category} onChangeText={setCategory} testID="reminder-category" />
            <TextInput style={[styles.input, { height: 70, textAlignVertical: "top", paddingTop: spacing.sm }]} multiline placeholder="Reminder text" placeholderTextColor={colors.faint} value={text} onChangeText={setText} testID="reminder-text" />
            <View style={{ flexDirection: "row", gap: spacing.sm }}>
              <Pressable testID="reminder-cancel" onPress={() => setAdding(false)} style={styles.cancelBtn}><Text style={styles.cancelText}>CANCEL</Text></Pressable>
              <Pressable testID="reminder-save" onPress={add} style={styles.saveBtn}><Text style={styles.saveText}>ADD</Text></Pressable>
            </View>
          </View>
        ) : (
          <Pressable testID="reminder-add-btn" onPress={() => setAdding(true)} style={styles.addBar}>
            <Plus size={18} color={colors.onBrand} /><Text style={styles.addBarText}>ADD REMINDER</Text>
          </Pressable>
        )
      )}
      <KeyboardAwareScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg, paddingBottom: 60 }} testID="reminders-list">
        {loading && <ActivityIndicator color={colors.brand} />}
        {categories.map((cat) => (
          <View key={cat} style={styles.group}>
            <View style={styles.groupHead}><ListChecks size={15} color={colors.brand} /><Text style={styles.groupTitle}>{cat}</Text></View>
            {grouped[cat].map((r) => (
              <View key={r.id} style={[styles.item, !r.active && styles.itemOff]} testID={`reminder-${r.id}`}>
                {owner && (
                  <Pressable testID={`reminder-toggle-${r.id}`} onPress={() => toggle(r)} style={[styles.check, r.active ? styles.checkOn : styles.checkOff]}>
                    {r.active ? <Check size={14} color={colors.onBrand} /> : <X size={14} color={colors.faint} />}
                  </Pressable>
                )}
                <Text style={[styles.itemText, !r.active && styles.itemTextOff]}>{r.text}</Text>
                {owner && <Pressable testID={`reminder-del-${r.id}`} onPress={() => del(r.id)} style={styles.del}><Trash2 size={15} color={colors.faint} /></Pressable>}
              </View>
            ))}
          </View>
        ))}
      </KeyboardAwareScrollView>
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
  group: { gap: spacing.sm },
  groupHead: { flexDirection: "row", alignItems: "center", gap: 6 },
  groupTitle: { color: colors.brand, fontFamily: fonts.displayBold, fontSize: 13, letterSpacing: 0.5, textTransform: "uppercase" },
  item: { flexDirection: "row", alignItems: "center", gap: spacing.sm, backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border, padding: spacing.md },
  itemOff: { opacity: 0.5 },
  check: { height: 26, width: 26, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  checkOn: { backgroundColor: colors.brand, borderColor: colors.brand },
  checkOff: { borderColor: colors.border },
  itemText: { flex: 1, color: colors.onSurface2, fontSize: 13, lineHeight: 18 },
  itemTextOff: { textDecorationLine: "line-through" },
  del: { padding: 4 },
});
