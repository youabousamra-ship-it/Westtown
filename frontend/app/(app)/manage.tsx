import { useCallback, useEffect, useState } from "react";
import { View, Text, StyleSheet, Pressable, TextInput, ScrollView, ActivityIndicator } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { X, Plus, Trash2, Pencil, Check } from "lucide-react-native";

import { apiGet, mutate, errorMessage } from "@/src/lib/api";
import { useLedger, NamedItem } from "@/src/context/LedgerContext";
import { useToast } from "@/src/context/ToastContext";
import { colors, fonts, spacing } from "@/src/theme";

type Tab = "providers" | "services" | "equipment" | "battery-groups";
const TABS: { key: Tab; label: string; priced: boolean }[] = [
  { key: "providers", label: "Sources", priced: false },
  { key: "services", label: "Services", priced: true },
  { key: "equipment", label: "Equipment", priced: true },
  { key: "battery-groups", label: "Batteries", priced: false },
];

export default function ManageModal() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const { providers, services, equipment, reloadRefs } = useLedger();

  const [tab, setTab] = useState<Tab>("providers");
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [busy, setBusy] = useState(false);
  const [batteries, setBatteries] = useState<NamedItem[]>([]);
  const [editId, setEditId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");

  const meta = TABS.find((t) => t.key === tab)!;

  const loadBatteries = useCallback(async () => {
    try {
      const r = await apiGet("/battery-groups");
      setBatteries(r.data || []);
    } catch {
      /* ignore */
    }
  }, []);
  useEffect(() => {
    loadBatteries();
  }, [loadBatteries]);

  const list: NamedItem[] =
    tab === "providers" ? providers : tab === "services" ? services : tab === "equipment" ? equipment : batteries;

  const refresh = async () => {
    if (tab === "battery-groups") await loadBatteries();
    else await reloadRefs();
  };

  const add = async () => {
    if (!name.trim()) return;
    setBusy(true);
    try {
      const body: any = { name: name.trim() };
      if (meta.priced) body.price = parseFloat(price) || 0;
      const r = await mutate("POST", `/${tab}`, body);
      toast.show(r.queued ? "Saved offline — will sync" : "Added", r.queued ? "info" : "success");
      setName("");
      setPrice("");
      await refresh();
    } catch (e) {
      toast.show(errorMessage(e), "error");
    }
    setBusy(false);
  };

  const remove = async (id: string) => {
    try {
      await mutate("DELETE", `/${tab}/${id}`);
      await refresh();
    } catch (e) {
      toast.show(errorMessage(e), "error");
    }
  };

  const startEdit = (x: NamedItem) => {
    setEditId(x.id);
    setEditName(x.name);
  };

  const saveEdit = async (x: NamedItem) => {
    if (!editName.trim()) return;
    try {
      const body: any = { name: editName.trim() };
      if (meta.priced && x.price != null) body.price = x.price;
      await mutate("PATCH", `/${tab}/${x.id}`, body);
      setEditId(null);
      setEditName("");
      await refresh();
      toast.show("Renamed", "success");
    } catch (e) {
      toast.show(errorMessage(e), "error");
    }
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top + spacing.sm }]}>
      <View style={styles.header}>
        <Text style={styles.title}>Manage Lists</Text>
        <Pressable testID="manage-close" onPress={() => router.back()} style={styles.closeBtn}>
          <X size={22} color={colors.onSurface} />
        </Pressable>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.segScroll} contentContainerStyle={styles.segmented}>
        {TABS.map((t) => {
          const on = tab === t.key;
          return (
            <Pressable
              key={t.key}
              testID={`manage-tab-${t.key}`}
              onPress={() => { setTab(t.key); setEditId(null); }}
              style={[styles.seg, on && styles.segActive]}
            >
              <Text style={[styles.segText, on && styles.segTextActive]}>{t.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <View style={styles.addRow}>
        <TextInput
          testID="manage-name-input"
          style={[styles.input, { flex: 1 }]}
          placeholder={`New ${meta.label.toLowerCase()}`}
          placeholderTextColor={colors.faint}
          value={name}
          onChangeText={setName}
        />
        {meta.priced && (
          <TextInput
            testID="manage-price-input"
            style={[styles.input, { width: 90, fontFamily: fonts.monoBold }]}
            keyboardType="decimal-pad"
            placeholder="$0"
            placeholderTextColor={colors.faint}
            value={price}
            onChangeText={setPrice}
          />
        )}
        <Pressable testID="manage-add-btn" onPress={add} disabled={busy} style={styles.addBtn}>
          {busy ? <ActivityIndicator color={colors.onBrand} /> : <Plus size={22} color={colors.onBrand} />}
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.xxl }}>
        {list.map((x) => (
          <View key={x.id} style={styles.item} testID={`manage-item-${x.name}`}>
            {editId === x.id ? (
              <>
                <TextInput
                  testID={`manage-edit-input-${x.name}`}
                  style={[styles.input, { flex: 1, height: 40 }]}
                  value={editName}
                  onChangeText={setEditName}
                  autoFocus
                />
                <Pressable testID={`manage-save-${x.name}`} onPress={() => saveEdit(x)} hitSlop={8} style={{ marginLeft: spacing.md }}>
                  <Check size={20} color={colors.brand} />
                </Pressable>
              </>
            ) : (
              <>
                <Text style={styles.itemName}>{x.name}</Text>
                <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
                  {meta.priced && x.price ? <Text style={styles.itemPrice}>${x.price}</Text> : null}
                  <Pressable testID={`manage-edit-${x.name}`} onPress={() => startEdit(x)} hitSlop={8}>
                    <Pencil size={16} color={colors.muted} />
                  </Pressable>
                  <Pressable testID={`manage-delete-${x.name}`} onPress={() => remove(x.id)} hitSlop={8}>
                    <Trash2 size={18} color={colors.faint} />
                  </Pressable>
                </View>
              </>
            )}
          </View>
        ))}
        {list.length === 0 && <Text style={styles.empty}>Nothing here yet.</Text>}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg },
  title: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 24 },
  closeBtn: { height: 40, width: 40, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.border },
  segScroll: { maxHeight: 78, marginVertical: spacing.lg },
  segmented: { paddingHorizontal: spacing.lg, gap: spacing.sm, alignItems: "center" },
  seg: { height: 46, paddingHorizontal: spacing.lg, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border },
  segActive: { backgroundColor: colors.brand, borderColor: colors.brand },
  segText: { color: colors.muted, fontFamily: fonts.displayBold, fontSize: 12, letterSpacing: 0.5 },
  segTextActive: { color: colors.onBrand },
  addRow: { flexDirection: "row", gap: spacing.sm, paddingHorizontal: spacing.lg },
  input: { backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border, color: colors.onSurface, fontSize: 15, paddingHorizontal: spacing.md, height: 50 },
  addBtn: { width: 50, height: 50, backgroundColor: colors.brand, alignItems: "center", justifyContent: "center" },
  item: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    minHeight: 52,
    paddingVertical: 6,
    marginBottom: spacing.sm,
  },
  itemName: { color: colors.onSurface, fontFamily: fonts.display, fontSize: 15, flex: 1 },
  itemPrice: { color: colors.brand, fontFamily: fonts.monoBold, fontSize: 14 },
  empty: { color: colors.faint, textAlign: "center", marginTop: spacing.xl },
});
