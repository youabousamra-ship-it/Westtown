import { useCallback, useState } from "react";
import { View, Text, StyleSheet, Pressable, TextInput, ScrollView, ActivityIndicator, Alert } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter, useFocusEffect } from "expo-router";
import { X, Pencil, Trash2, Check, GitMerge, User } from "lucide-react-native";

import { apiGet, mutate, errorMessage } from "@/src/lib/api";
import { useToast } from "@/src/context/ToastContext";
import { colors, fonts, spacing } from "@/src/theme";

export default function Drivers() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const [names, setNames] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [editName, setEditName] = useState<string | null>(null);
  const [editVal, setEditVal] = useState("");
  const [mergeFrom, setMergeFrom] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await apiGet("/driver-names");
      setNames(r.data || []);
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const saveRename = async (from: string) => {
    if (!editVal.trim() || editVal.trim() === from) { setEditName(null); return; }
    try {
      await mutate("POST", "/drivers/rename", { from_name: from, to_name: editVal.trim() });
      toast.show("Driver renamed", "success");
      setEditName(null);
      load();
    } catch (e) {
      toast.show(errorMessage(e), "error");
    }
  };

  const doMerge = async (to: string) => {
    if (!mergeFrom) return;
    try {
      await mutate("POST", "/drivers/merge", { from_name: mergeFrom, to_name: to });
      toast.show(`Merged ${mergeFrom} → ${to}`, "success");
      setMergeFrom(null);
      load();
    } catch (e) {
      toast.show(errorMessage(e), "error");
    }
  };

  const remove = (name: string) => {
    Alert.alert("Delete driver?", `Remove ${name} from the driver list. This only works if they have no active calls.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            await mutate("DELETE", `/drivers/${encodeURIComponent(name)}`);
            toast.show("Driver deleted", "success");
            load();
          } catch (e) {
            toast.show(errorMessage(e), "error");
          }
        },
      },
    ]);
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top + spacing.sm }]}>
      <View style={styles.header}>
        <Text style={styles.title}>Drivers</Text>
        <Pressable testID="drivers-close" onPress={() => router.back()} style={styles.closeBtn}>
          <X size={22} color={colors.onSurface} />
        </Pressable>
      </View>
      <Text style={styles.sub}>Rename, merge duplicates, or delete drivers.</Text>

      {mergeFrom && (
        <View style={styles.mergeBar} testID="merge-bar">
          <GitMerge size={16} color={colors.onBrand} />
          <Text style={styles.mergeText}>Merge “{mergeFrom}” into… pick a driver below</Text>
          <Pressable testID="merge-cancel" onPress={() => setMergeFrom(null)} hitSlop={8}>
            <X size={16} color={colors.onBrand} />
          </Pressable>
        </View>
      )}

      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.xxl, gap: spacing.sm }}>
        {loading && <ActivityIndicator color={colors.brand} />}
        {names.map((n) => (
          <View key={n} style={styles.item} testID={`driver-${n}`}>
            {editName === n ? (
              <>
                <TextInput
                  testID={`driver-edit-input-${n}`}
                  style={[styles.input, { flex: 1, height: 40 }]}
                  value={editVal}
                  onChangeText={setEditVal}
                  autoFocus
                />
                <Pressable testID={`driver-save-${n}`} onPress={() => saveRename(n)} hitSlop={8} style={{ marginLeft: spacing.md }}>
                  <Check size={20} color={colors.brand} />
                </Pressable>
              </>
            ) : mergeFrom && mergeFrom !== n ? (
              <Pressable testID={`merge-target-${n}`} onPress={() => doMerge(n)} style={styles.mergeTargetRow}>
                <User size={16} color={colors.brand} />
                <Text style={styles.mergeTargetText}>Merge into {n}</Text>
              </Pressable>
            ) : (
              <>
                <View style={styles.nameWrap}>
                  <User size={16} color={colors.muted} />
                  <Text style={styles.itemName}>{n}</Text>
                </View>
                {mergeFrom !== n && (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.lg }}>
                    <Pressable testID={`driver-merge-${n}`} onPress={() => setMergeFrom(n)} hitSlop={8}>
                      <GitMerge size={17} color={colors.muted} />
                    </Pressable>
                    <Pressable testID={`driver-edit-${n}`} onPress={() => { setEditName(n); setEditVal(n); }} hitSlop={8}>
                      <Pencil size={16} color={colors.muted} />
                    </Pressable>
                    <Pressable testID={`driver-delete-${n}`} onPress={() => remove(n)} hitSlop={8}>
                      <Trash2 size={18} color={colors.faint} />
                    </Pressable>
                  </View>
                )}
              </>
            )}
          </View>
        ))}
        {!loading && names.length === 0 && <Text style={styles.empty}>No drivers yet.</Text>}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg },
  title: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 24 },
  closeBtn: { height: 40, width: 40, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.border },
  sub: { color: colors.faint, fontSize: 13, paddingHorizontal: spacing.lg, marginTop: 4 },
  mergeBar: { flexDirection: "row", alignItems: "center", gap: spacing.sm, backgroundColor: colors.brand, marginHorizontal: spacing.lg, marginTop: spacing.md, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  mergeText: { flex: 1, color: colors.onBrand, fontFamily: fonts.displayBold, fontSize: 12 },
  item: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border, paddingHorizontal: spacing.md, minHeight: 52, paddingVertical: 6 },
  nameWrap: { flexDirection: "row", alignItems: "center", gap: spacing.sm, flex: 1 },
  itemName: { color: colors.onSurface, fontFamily: fonts.display, fontSize: 15 },
  input: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, color: colors.onSurface, fontSize: 15, paddingHorizontal: spacing.md },
  mergeTargetRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, flex: 1 },
  mergeTargetText: { color: colors.brand, fontFamily: fonts.displayBold, fontSize: 14 },
  empty: { color: colors.faint, textAlign: "center", marginTop: spacing.xl },
});
