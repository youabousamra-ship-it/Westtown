import { useCallback, useEffect, useState } from "react";
import { View, Text, StyleSheet, Pressable, TextInput, ActivityIndicator } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useRouter } from "expo-router";
import { Users, Contact, ShieldCheck, User, ChevronRight, Plus, Trash2, Check } from "lucide-react-native";

import { apiGet, mutate, errorMessage } from "@/src/lib/api";
import { useAuth } from "@/src/context/AuthContext";
import { useToast } from "@/src/context/ToastContext";
import { colors, fonts, spacing } from "@/src/theme";
import { money } from "@/src/lib/format";

type Emp = { id: string; name: string; phone?: string; role: string; status: string; balance: number; calls: number };
type Staff = { id: string; name: string; phone?: string; role: string; status: string };

export default function Team() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const { user } = useAuth();
  const [tab, setTab] = useState<"employees" | "staff">("employees");
  const [emps, setEmps] = useState<Emp[]>([]);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [loading, setLoading] = useState(false);

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [pin, setPin] = useState("");
  const [role, setRole] = useState<"dispatcher" | "owner">("dispatcher");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      if (tab === "employees") {
        const r = await apiGet<Emp[]>("/employees");
        setEmps(r.data || []);
      } else {
        const r = await apiGet<Staff[]>("/staff");
        setStaff(r.data || []);
      }
    } catch (e) {
      toast.show(errorMessage(e), "error");
    }
    setLoading(false);
  }, [tab]);

  useEffect(() => {
    load();
  }, [load]);

  const onPhone = (val: string) => {
    setPhone(val);
    const digits = val.replace(/\D/g, "");
    setPin(digits.length >= 4 ? digits.slice(-4) : "");
  };

  const addStaff = async () => {
    if (!name.trim() || pin.length !== 4) {
      toast.show("Name and a 4-digit PIN required", "error");
      return;
    }
    try {
      const r = await mutate("POST", "/staff", { name: name.trim(), phone: phone.trim(), pin, role });
      toast.show(r.queued ? "Saved offline — will sync" : `${name.trim()} added`, r.queued ? "info" : "success");
      setName("");
      setPhone("");
      setPin("");
      setRole("dispatcher");
      if (!r.queued) load();
    } catch (e) {
      toast.show(errorMessage(e), "error");
    }
  };

  const approve = async (id: string) => {
    try {
      await mutate("PATCH", `/staff/${id}`, { status: "active" });
      toast.show("Approved", "success");
      load();
    } catch (e) {
      toast.show(errorMessage(e), "error");
    }
  };
  const remove = async (id: string) => {
    try {
      await mutate("DELETE", `/staff/${id}`);
      load();
    } catch (e) {
      toast.show(errorMessage(e), "error");
    }
  };

  const pending = staff.filter((s) => s.status === "pending");

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.topbar}>
        <Text style={styles.h1}>Team</Text>
      </View>
      <View style={styles.segmented}>
        <Pressable testID="team-tab-employees" onPress={() => setTab("employees")} style={[styles.seg, tab === "employees" && styles.segActive]}>
          <Contact size={16} color={tab === "employees" ? colors.onBrand : colors.muted} />
          <Text style={[styles.segText, tab === "employees" && styles.segTextActive]}>EMPLOYEES</Text>
        </Pressable>
        <Pressable testID="team-tab-staff" onPress={() => setTab("staff")} style={[styles.seg, tab === "staff" && styles.segActive]}>
          <Users size={16} color={tab === "staff" ? colors.onBrand : colors.muted} />
          <Text style={[styles.segText, tab === "staff" && styles.segTextActive]}>STAFF &amp; PINS</Text>
        </Pressable>
      </View>

      <KeyboardAwareScrollView bottomOffset={20} contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.xxl }}>
        {loading && <ActivityIndicator color={colors.brand} style={{ marginTop: spacing.xl }} />}

        {!loading && tab === "employees" && (
          <View testID="directory-list">
            {emps.length === 0 && <Text style={styles.empty}>No employees yet.</Text>}
            {emps.map((e) => (
              <Pressable
                key={e.id}
                testID={`directory-row-${e.name}`}
                onPress={() => router.push(`/(app)/employee/${encodeURIComponent(e.name)}`)}
                style={styles.empRow}
              >
                {e.role === "owner" ? <ShieldCheck size={18} color={colors.brand} /> : <User size={18} color={colors.faint} />}
                <View style={{ flex: 1 }}>
                  <Text style={styles.empName}>
                    {e.name}
                    {e.status === "pending" ? "  (pending)" : ""}
                  </Text>
                  <Text style={styles.empMeta}>{e.phone || "no phone"}</Text>
                </View>
                <View style={{ alignItems: "flex-end", marginRight: spacing.sm }}>
                  <Text style={[styles.empBal, { color: e.balance > 0 ? colors.orange : colors.faint }]}>
                    {e.balance > 0 ? `owes ${money(e.balance)}` : "—"}
                  </Text>
                  <Text style={styles.empCalls}>{e.calls} calls</Text>
                </View>
                <ChevronRight size={18} color={colors.faint} />
              </Pressable>
            ))}
          </View>
        )}

        {!loading && tab === "staff" && (
          <View>
            <View style={styles.form}>
              <Text style={styles.formTitle}>ADD EMPLOYEE</Text>
              <View style={{ flexDirection: "row", gap: spacing.sm }}>
                <TextInput testID="staff-name-input" style={[styles.input, { flex: 1 }]} placeholder="Name" placeholderTextColor={colors.faint} value={name} onChangeText={setName} />
                <TextInput testID="staff-phone-input" style={[styles.input, { flex: 1, fontFamily: fonts.mono }]} keyboardType="phone-pad" placeholder="Cell phone" placeholderTextColor={colors.faint} value={phone} onChangeText={onPhone} />
              </View>
              <View style={{ flexDirection: "row", gap: spacing.sm, marginTop: spacing.sm }}>
                <TextInput testID="staff-pin-input" style={[styles.input, { width: 80, fontFamily: fonts.monoBold }]} keyboardType="number-pad" maxLength={4} placeholder="PIN" placeholderTextColor={colors.faint} value={pin} onChangeText={(v) => setPin(v.replace(/\D/g, "").slice(0, 4))} />
                <Pressable testID="staff-role-toggle" onPress={() => setRole(role === "owner" ? "dispatcher" : "owner")} style={[styles.input, styles.roleBtn]}>
                  <Text style={styles.roleText}>{role === "owner" ? "OWNER" : "DISPATCHER"}</Text>
                </Pressable>
                <Pressable testID="add-staff-btn" onPress={addStaff} style={styles.addBtn}>
                  <Plus size={22} color={colors.onBrand} />
                </Pressable>
              </View>
              <Text style={styles.hint}>PIN auto-fills from last 4 of the cell phone.</Text>
            </View>

            {pending.length > 0 && (
              <View style={styles.pendingBox} testID="pending-approvals">
                <Text style={styles.pendingTitle}>{pending.length} PENDING APPROVAL{pending.length > 1 ? "S" : ""}</Text>
                {pending.map((s) => (
                  <View key={s.id} style={styles.pendingRow}>
                    <Text style={styles.empName}>{s.name}</Text>
                    <View style={{ flexDirection: "row", gap: spacing.sm }}>
                      <Pressable testID={`approve-staff-${s.id}`} onPress={() => approve(s.id)} style={styles.approveBtn}>
                        <Check size={14} color={colors.onSurface} />
                        <Text style={styles.approveText}>APPROVE</Text>
                      </Pressable>
                      <Pressable testID={`reject-staff-${s.id}`} onPress={() => remove(s.id)} style={styles.iconBtn}>
                        <Trash2 size={18} color={colors.faint} />
                      </Pressable>
                    </View>
                  </View>
                ))}
              </View>
            )}

            {staff.map((s) => (
              <View key={s.id} style={styles.staffRow}>
                {s.role === "owner" ? <ShieldCheck size={16} color={colors.brand} /> : <User size={16} color={colors.faint} />}
                <Text style={[styles.empName, { flex: 1 }]}>
                  {s.name} <Text style={styles.staffRole}>{s.role.toUpperCase()}</Text>
                  {s.status === "pending" ? "  · pending" : ""}
                </Text>
                {s.id !== user?.id && (
                  <Pressable testID={`delete-staff-${s.id}`} onPress={() => remove(s.id)} style={styles.iconBtn}>
                    <Trash2 size={18} color={colors.faint} />
                  </Pressable>
                )}
              </View>
            ))}
          </View>
        )}
      </KeyboardAwareScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  topbar: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  h1: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 22 },
  segmented: { flexDirection: "row", borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.border },
  seg: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, height: 48, backgroundColor: colors.surface },
  segActive: { backgroundColor: colors.brand },
  segText: { color: colors.muted, fontFamily: fonts.displayBold, fontSize: 12, letterSpacing: 0.5 },
  segTextActive: { color: colors.onBrand },
  empty: { color: colors.faint, textAlign: "center", marginTop: spacing.xl },
  empRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border, padding: spacing.md, marginBottom: spacing.sm },
  empName: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 15 },
  empMeta: { color: colors.faint, fontFamily: fonts.mono, fontSize: 11, marginTop: 2 },
  empBal: { fontFamily: fonts.monoBold, fontSize: 13 },
  empCalls: { color: colors.faint, fontSize: 10 },
  form: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface2, padding: spacing.md, marginBottom: spacing.lg },
  formTitle: { color: colors.faint, fontFamily: fonts.displayBold, fontSize: 10, letterSpacing: 1, marginBottom: spacing.sm },
  input: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, color: colors.onSurface, fontSize: 15, paddingHorizontal: spacing.md, height: 48 },
  roleBtn: { flex: 1, alignItems: "center", justifyContent: "center" },
  roleText: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 12, letterSpacing: 0.5 },
  addBtn: { width: 48, height: 48, backgroundColor: colors.brand, alignItems: "center", justifyContent: "center" },
  hint: { color: colors.faint, fontSize: 11, marginTop: spacing.sm },
  pendingBox: { borderWidth: 1, borderColor: colors.brand, backgroundColor: colors.batteryBg, padding: spacing.md, marginBottom: spacing.lg },
  pendingTitle: { color: colors.brand, fontFamily: fonts.displayBold, fontSize: 11, letterSpacing: 1, marginBottom: spacing.sm },
  pendingRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, paddingHorizontal: spacing.md, height: 48, marginBottom: spacing.sm },
  approveBtn: { flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: colors.cash, paddingHorizontal: spacing.md, height: 36 },
  approveText: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 11 },
  iconBtn: { height: 36, width: 36, alignItems: "center", justifyContent: "center" },
  staffRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.divider, paddingVertical: spacing.md },
  staffRole: { color: colors.faint, fontFamily: fonts.displayBold, fontSize: 10 },
});
