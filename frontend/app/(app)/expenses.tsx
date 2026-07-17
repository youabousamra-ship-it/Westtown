import { useCallback, useEffect, useState } from "react";
import { View, Text, StyleSheet, Pressable, TextInput, ActivityIndicator, ScrollView } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { Plus, Trash2, Camera, X, ChevronLeft, ChevronRight } from "lucide-react-native";
import ScreenHeader from "@/src/components/ScreenHeader";
import { apiGet, mutate, errorMessage } from "@/src/lib/api";
import { useToast } from "@/src/context/ToastContext";
import { EXPENSE_GROUPS } from "@/src/lib/expenseCategories";
import { todayStr, addDays, prettyDate } from "@/src/lib/shifts";
import { colors, fonts, spacing } from "@/src/theme";
import { money } from "@/src/lib/format";

function monthBounds(anchor: string) {
  const [y, m] = anchor.split("-").map(Number);
  const from = `${y}-${String(m).padStart(2, "0")}-01`;
  const last = new Date(y, m, 0).getDate();
  return { from, to: `${y}-${String(m).padStart(2, "0")}-${last}` };
}

export default function Expenses() {
  const toast = useToast();
  const [anchor, setAnchor] = useState(todayStr());
  const [list, setList] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [category, setCategory] = useState("");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [date, setDate] = useState(todayStr());
  const [invoice, setInvoice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    const b = monthBounds(anchor);
    try { const r = await apiGet("/expenses", { date_from: b.from, date_to: b.to }); setList(r.data || []); }
    catch (e) { toast.show(errorMessage(e), "error"); }
    setLoading(false);
  }, [anchor]);
  useEffect(() => { load(); }, [load]);

  const total = list.reduce((s, x) => s + (Number(x.amount) || 0), 0);

  const pickInvoice = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], base64: true, quality: 0.4 });
    if (!res.canceled && res.assets[0]?.base64) setInvoice(`data:image/jpeg;base64,${res.assets[0].base64}`);
  };
  const add = async () => {
    if (!category) { toast.show("Pick a category", "error"); return; }
    if (!(parseFloat(amount) > 0)) { toast.show("Enter an amount", "error"); return; }
    try {
      await mutate("POST", "/expenses", { category, amount: parseFloat(amount), description, date, invoice_base64: invoice });
      toast.show("Expense logged", "success");
      setCategory(""); setAmount(""); setDescription(""); setInvoice(""); setDate(todayStr()); setShowForm(false); load();
    } catch (e) { toast.show(errorMessage(e), "error"); }
  };
  const del = async (id: string) => { await mutate("DELETE", `/expenses/${id}`); load(); };

  return (
    <View style={styles.root}>
      <ScreenHeader title="Expenses" subtitle="Feeds Profit & Loss" />
      <View style={styles.nav}>
        <Pressable testID="exp-prev-month" onPress={() => setAnchor(addDays(monthBounds(anchor).from, -1))} style={styles.navBtn}><ChevronLeft size={18} color={colors.onSurface} /></Pressable>
        <Text style={styles.navMonth}>{prettyDate(anchor).split(",").slice(1).join(",").trim() || anchor}</Text>
        <Pressable testID="exp-next-month" onPress={() => setAnchor(addDays(monthBounds(anchor).to, 1))} style={styles.navBtn}><ChevronRight size={18} color={colors.onSurface} /></Pressable>
      </View>
      <View style={styles.totalBar}>
        <Text style={styles.totalLabel}>MONTH TOTAL</Text>
        <Text style={styles.totalVal} testID="expenses-total">{money(total)}</Text>
      </View>
      <Pressable testID="expense-add-btn" onPress={() => setShowForm(!showForm)} style={styles.addBar}>
        {showForm ? <X size={18} color={colors.onBrand} /> : <Plus size={18} color={colors.onBrand} />}
        <Text style={styles.addBarText}>{showForm ? "CLOSE" : "LOG EXPENSE"}</Text>
      </Pressable>

      <KeyboardAwareScrollView bottomOffset={20} contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm, paddingBottom: 60 }} testID="expenses-list">
        {showForm && (
          <View style={styles.form}>
            <Text style={styles.label}>CATEGORY {category ? `· ${category}` : ""}</Text>
            <ScrollView style={{ maxHeight: 220 }} nestedScrollEnabled>
              {EXPENSE_GROUPS.map((g) => (
                <View key={g.group} style={{ marginBottom: spacing.sm }}>
                  <Text style={styles.groupTitle}>{g.group}</Text>
                  <View style={styles.chipWrap}>
                    {g.items.map((it) => (
                      <Pressable key={it} testID={`cat-${it}`} onPress={() => setCategory(it)} style={[styles.catChip, category === it && styles.catOn]}>
                        <Text style={[styles.catText, category === it && styles.catTextOn]}>{it}</Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              ))}
            </ScrollView>
            <View style={{ flexDirection: "row", gap: spacing.sm }}>
              <TextInput style={[styles.input, { flex: 1 }]} placeholder="Note (optional)" placeholderTextColor={colors.faint} value={description} onChangeText={setDescription} testID="expense-desc" />
              <TextInput style={[styles.input, { width: 100, fontFamily: fonts.monoBold }]} keyboardType="decimal-pad" placeholder="$0.00" placeholderTextColor={colors.faint} value={amount} onChangeText={setAmount} testID="expense-amount" />
            </View>
            <View style={{ flexDirection: "row", gap: spacing.sm }}>
              <View style={styles.dateStepper}>
                <Pressable onPress={() => setDate(addDays(date, -1))} style={styles.stepBtn}><ChevronLeft size={16} color={colors.onSurface} /></Pressable>
                <Text style={styles.dateText}>{prettyDate(date)}</Text>
                <Pressable onPress={() => setDate(addDays(date, 1))} style={styles.stepBtn}><ChevronRight size={16} color={colors.onSurface} /></Pressable>
              </View>
              <Pressable testID="expense-photo" onPress={pickInvoice} style={styles.photoBtn}><Camera size={16} color={colors.onSurface} /><Text style={styles.photoText}>{invoice ? "✓" : "INVOICE"}</Text></Pressable>
            </View>
            <Pressable testID="expense-save-btn" onPress={add} style={styles.saveBtn}><Text style={styles.saveText}>SAVE EXPENSE</Text></Pressable>
          </View>
        )}

        {loading && <ActivityIndicator color={colors.brand} />}
        {!loading && list.length === 0 && <Text style={styles.empty}>No expenses logged this month.</Text>}
        {list.map((x) => (
          <View key={x.id} style={styles.item} testID={`expense-${x.id}`}>
            {x.invoice_base64 ? <Image source={{ uri: x.invoice_base64 }} style={styles.thumb} contentFit="cover" /> : null}
            <View style={{ flex: 1 }}>
              <Text style={styles.itemCat}>{x.category}</Text>
              <Text style={styles.itemMeta}>{x.date}{x.description ? ` · ${x.description}` : ""}</Text>
            </View>
            <Text style={styles.itemAmt}>{money(x.amount)}</Text>
            <Pressable testID={`expense-del-${x.id}`} onPress={() => del(x.id)} style={{ padding: 6 }}><Trash2 size={16} color={colors.faint} /></Pressable>
          </View>
        ))}
      </KeyboardAwareScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  nav: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  navBtn: { height: 40, width: 44, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  navMonth: { color: colors.onSurface, fontFamily: fonts.mono, fontSize: 13 },
  totalBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  totalLabel: { color: colors.faint, fontFamily: fonts.displayBold, fontSize: 11, letterSpacing: 1 },
  totalVal: { color: colors.unmarked, fontFamily: fonts.monoBold, fontSize: 20 },
  addBar: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, backgroundColor: colors.brand, height: 50, marginHorizontal: spacing.lg },
  addBarText: { color: colors.onBrand, fontFamily: fonts.displayBold, fontSize: 14, letterSpacing: 1 },
  form: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface2, padding: spacing.md, gap: spacing.sm },
  label: { color: colors.brand, fontFamily: fonts.displayBold, fontSize: 11, letterSpacing: 1 },
  groupTitle: { color: colors.faint, fontFamily: fonts.displayBold, fontSize: 10, letterSpacing: 0.5, marginBottom: 4, marginTop: 4 },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 4 },
  catChip: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, paddingHorizontal: spacing.sm, paddingVertical: 6 },
  catOn: { backgroundColor: colors.brand, borderColor: colors.brand },
  catText: { color: colors.muted, fontFamily: fonts.display, fontSize: 12 },
  catTextOn: { color: colors.onBrand },
  input: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, color: colors.onSurface, fontSize: 15, paddingHorizontal: spacing.md, height: 46 },
  dateStepper: { flex: 1, flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, height: 46 },
  stepBtn: { width: 36, height: 46, alignItems: "center", justifyContent: "center" },
  dateText: { flex: 1, textAlign: "center", color: colors.onSurface, fontFamily: fonts.mono, fontSize: 11 },
  photoBtn: { flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1, borderColor: colors.border, paddingHorizontal: spacing.md, height: 46 },
  photoText: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 11 },
  saveBtn: { backgroundColor: colors.brand, height: 48, alignItems: "center", justifyContent: "center" },
  saveText: { color: colors.onBrand, fontFamily: fonts.displayBold, fontSize: 14, letterSpacing: 1 },
  empty: { color: colors.faint, textAlign: "center", marginTop: spacing.xl },
  item: { flexDirection: "row", alignItems: "center", gap: spacing.sm, backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border, padding: spacing.md },
  thumb: { width: 34, height: 34, borderWidth: 1, borderColor: colors.border },
  itemCat: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 14 },
  itemMeta: { color: colors.faint, fontFamily: fonts.mono, fontSize: 11, marginTop: 2 },
  itemAmt: { color: colors.onSurface, fontFamily: fonts.monoBold, fontSize: 14 },
});
