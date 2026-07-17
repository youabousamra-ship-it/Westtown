import { View, Text, StyleSheet, Pressable, ScrollView } from "react-native";
import { useRouter } from "expo-router";
import { LineChart, Clock, Users, Truck, Settings as Cog, ChevronRight, MessageSquareWarning, Receipt, Warehouse, ShieldCheck, ListChecks, Trophy, Fuel, GraduationCap, Contact, Sparkles } from "lucide-react-native";
import ScreenHeader from "@/src/components/ScreenHeader";
import { useAuth } from "@/src/context/AuthContext";
import { colors, fonts, spacing } from "@/src/theme";

export default function More() {
  const router = useRouter();
  const { user } = useAuth();
  const owner = user?.role === "owner";

  const items = [
    { key: "assistant", label: "AI Assistant", desc: "Ask about sales, drivers, profit", Icon: Sparkles, to: "/(app)/assistant", show: owner },
    { key: "analytics", label: "Analytics & P&L", desc: "Sales by day, week, month, year", Icon: LineChart, to: "/(app)/analytics", show: true },
    { key: "crm", label: "Customers & Accounts", desc: "Repeat customers, dealers, agencies", Icon: Contact, to: "/(app)/crm", show: true },
    { key: "timeclock", label: "Time Clock", desc: "Punch employees in / out, hours", Icon: Clock, to: "/(app)/timeclock", show: true },
    { key: "employees", label: "Employees & Drivers", desc: "Info, wages, weekly schedule", Icon: Users, to: "/(app)/employees", show: true },
    { key: "training", label: "Driver Training", desc: "New driver one-on-one checklist", Icon: GraduationCap, to: "/(app)/training", show: true },
    { key: "fleet", label: "Fleet & Trucks", desc: "VIN, alerts, maintenance, expenses", Icon: Truck, to: "/(app)/fleet", show: true },
    { key: "fuel", label: "Fuel", desc: "Diesel tank, fill-ups, MPG", Icon: Fuel, to: "/(app)/fuel", show: true },
    { key: "storage", label: "Storage Yard", desc: "Impound lot, fees, lien tracking", Icon: Warehouse, to: "/(app)/storage", show: true },
    { key: "safety", label: "Safety & Compliance", desc: "Daily truck inspections", Icon: ShieldCheck, to: "/(app)/safety", show: true },
    { key: "reminders", label: "Driver Reminders", desc: "Daily/weekly driver checklist", Icon: ListChecks, to: "/(app)/reminders", show: true },
    { key: "scorecard", label: "Driver Scorecard", desc: "AAA score, calls, complaints", Icon: Trophy, to: "/(app)/scorecard", show: true },
    { key: "complaints", label: "Complaints & Notes", desc: "Damage, customer & driver notes", Icon: MessageSquareWarning, to: "/(app)/complaints", show: true },
    { key: "expenses", label: "Expenses", desc: "Log every cost — feeds P&L", Icon: Receipt, to: "/(app)/expenses", show: owner },
    { key: "settings", label: "Company Settings", desc: "Name, logo, contact info", Icon: Cog, to: "/(app)/settings", show: owner },
  ].filter((i) => i.show);

  return (
    <View style={styles.root}>
      <ScreenHeader title="More" subtitle="Tools & management" />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm }}>
        {items.map((i) => (
          <Pressable key={i.key} testID={`more-${i.key}`} onPress={() => router.push(i.to as any)} style={styles.card}>
            <View style={styles.iconBox}>
              <i.Icon size={22} color={colors.brand} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>{i.label}</Text>
              <Text style={styles.desc}>{i.desc}</Text>
            </View>
            <ChevronRight size={20} color={colors.faint} />
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  card: { flexDirection: "row", alignItems: "center", gap: spacing.md, backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border, padding: spacing.md },
  iconBox: { height: 44, width: 44, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center" },
  label: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 16 },
  desc: { color: colors.faint, fontSize: 12, marginTop: 2 },
});
