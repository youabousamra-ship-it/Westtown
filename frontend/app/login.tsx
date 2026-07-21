import { useRef, useState } from "react";
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  Animated,
  ActivityIndicator,
  TextInput,
  ScrollView,
  Modal,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { Truck, Lock, Delete, MapPin, Phone, Check, ShieldCheck, X } from "lucide-react-native";

import { useAuth } from "@/src/context/AuthContext";
import { CONFIDENTIALITY_AGREEMENT } from "@/src/legal";
import { colors, fonts, spacing } from "@/src/theme";

const HERO = require("../assets/images/login-truck.jpg");

export default function Login() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { login, register } = useAuth();
  const [pin, setPin] = useState("");
  const [mode, setMode] = useState<"pin" | "register" | "pending">("pin");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [regPhone, setRegPhone] = useState("");
  const [address, setAddress] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [agreementOpen, setAgreementOpen] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const shake = useRef(new Animated.Value(0)).current;

  const doShake = () => {
    Animated.sequence([
      Animated.timing(shake, { toValue: 10, duration: 50, useNativeDriver: true }),
      Animated.timing(shake, { toValue: -10, duration: 50, useNativeDriver: true }),
      Animated.timing(shake, { toValue: 6, duration: 50, useNativeDriver: true }),
      Animated.timing(shake, { toValue: 0, duration: 50, useNativeDriver: true }),
    ]).start();
  };

  const press = (d: string) => {
    setError("");
    if (pin.length < 4) {
      const next = pin + d;
      setPin(next);
      if (next.length === 4) submitPin(next);
    }
  };
  const back = () => setPin((p) => p.slice(0, -1));

  const submitPin = async (value: string) => {
    if (value.length !== 4) return;
    setLoading(true);
    const res = await login(value);
    setLoading(false);
    if (res.ok) {
      router.replace("/(app)");
    } else if (res.notFound) {
      setMode("register");
    } else {
      setError(res.error || "Invalid PIN");
      setPin("");
      doShake();
    }
  };

  const submitRegister = async () => {
    if (!firstName.trim() || !lastName.trim() || !email.trim() || !regPhone.trim() || !address.trim()) {
      setError("Please fill in all fields.");
      return;
    }
    if (!agreed) {
      setError("You must accept the confidentiality agreement.");
      return;
    }
    setLoading(true);
    const res = await register({
      first_name: firstName.trim(),
      last_name: lastName.trim(),
      email: email.trim(),
      phone: regPhone.trim(),
      address: address.trim(),
      agreed,
      pin,
    });
    setLoading(false);
    if (res.pending) setMode("pending");
    else if (res.ok) router.replace("/(app)");
    else setError(res.error || "Failed");
  };

  const resetRegister = () => {
    setMode("pin");
    setPin("");
    setFirstName("");
    setLastName("");
    setEmail("");
    setRegPhone("");
    setAddress("");
    setAgreed(false);
    setError("");
  };

  const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <Image source={HERO} style={styles.hero} contentFit="cover" />
      <View style={styles.heroTint} />

      <View style={[styles.content, { paddingBottom: insets.bottom + spacing.lg }]}>
        {/* Brand */}
        <View style={styles.brandRow}>
          <View style={styles.logo}>
            <Truck size={26} color={colors.onBrand} strokeWidth={2.5} />
          </View>
          <View>
            <Text style={styles.brandName}>WEST TOWN TOWING</Text>
            <Text style={styles.brandSub}>CASH SHEET</Text>
          </View>
        </View>

        {mode === "pin" && (
          <>
            <View style={{ flex: 1, justifyContent: "center" }}>
              <View style={styles.tagRow}>
                <Lock size={14} color={colors.muted} />
                <Text style={styles.tagText}>DISPATCHER ACCESS</Text>
              </View>
              <Text style={styles.title}>Enter your PIN</Text>

              <Animated.View style={[styles.dots, { transform: [{ translateX: shake }] }]} testID="pin-display">
                {[0, 1, 2, 3].map((i) => (
                  <View
                    key={i}
                    style={[styles.dot, pin.length > i && styles.dotFilled]}
                  />
                ))}
              </Animated.View>

              {error ? (
                <Text style={styles.error} testID="login-error">
                  {error}
                </Text>
              ) : null}
            </View>

            <View style={styles.keypad}>
              {KEYS.map((k) => (
                <Pressable
                  key={k}
                  testID={`pin-key-${k}`}
                  onPress={() => press(k)}
                  style={({ pressed }) => [styles.key, pressed && styles.keyPressed]}
                >
                  <Text style={styles.keyText}>{k}</Text>
                </Pressable>
              ))}
              <Pressable testID="pin-key-back" onPress={back} style={styles.key}>
                <Delete size={26} color={colors.muted} />
              </Pressable>
              <Pressable
                testID="pin-key-0"
                onPress={() => press("0")}
                style={({ pressed }) => [styles.key, pressed && styles.keyPressed]}
              >
                <Text style={styles.keyText}>0</Text>
              </Pressable>
              <View style={[styles.key, styles.keyGhost]}>
                {loading ? <ActivityIndicator color={colors.brand} /> : null}
              </View>
            </View>
            <Text style={styles.hint}>
              New here? Punch in a fresh 4-digit PIN — we&apos;ll set up your name.
            </Text>
          </>
        )}

        {mode === "register" && (
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={{ paddingVertical: spacing.lg }}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <Text style={styles.tagText}>NEW DISPATCHER</Text>
            <Text style={styles.title}>Set up your account</Text>
            <Text style={styles.body}>
              PIN <Text style={styles.mono}>{pin}</Text> isn&apos;t set up yet. Enter your details to
              request access. An owner must approve you.
            </Text>

            <View style={styles.fieldRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>FIRST NAME</Text>
                <TextInput
                  testID="register-first-input"
                  style={styles.input}
                  placeholder="Jane"
                  placeholderTextColor={colors.faint}
                  value={firstName}
                  onChangeText={setFirstName}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>LAST NAME</Text>
                <TextInput
                  testID="register-last-input"
                  style={styles.input}
                  placeholder="Doe"
                  placeholderTextColor={colors.faint}
                  value={lastName}
                  onChangeText={setLastName}
                />
              </View>
            </View>

            <Text style={styles.fieldLabel}>EMAIL</Text>
            <TextInput
              testID="register-email-input"
              style={styles.input}
              placeholder="jane@example.com"
              placeholderTextColor={colors.faint}
              autoCapitalize="none"
              keyboardType="email-address"
              value={email}
              onChangeText={setEmail}
            />

            <Text style={styles.fieldLabel}>PHONE</Text>
            <TextInput
              testID="register-phone-input"
              style={styles.input}
              placeholder="810-555-1234"
              placeholderTextColor={colors.faint}
              keyboardType="phone-pad"
              value={regPhone}
              onChangeText={setRegPhone}
            />

            <Text style={styles.fieldLabel}>HOME ADDRESS</Text>
            <TextInput
              testID="register-address-input"
              style={styles.input}
              placeholder="123 Main St, Flint, MI"
              placeholderTextColor={colors.faint}
              value={address}
              onChangeText={setAddress}
            />

            <Pressable testID="view-agreement" onPress={() => setAgreementOpen(true)} style={styles.agreementLinkRow}>
              <ShieldCheck size={16} color={colors.brand} />
              <Text style={styles.agreementLink}>Read Confidentiality &amp; Acceptable Use Agreement</Text>
            </Pressable>

            <Pressable testID="register-agree-checkbox" onPress={() => setAgreed((v) => !v)} style={styles.checkRow}>
              <View style={[styles.box, agreed && styles.boxOn]}>{agreed && <Check size={15} color={colors.onBrand} />}</View>
              <Text style={styles.checkText}>
                I have read and agree to keep all company and customer information confidential. I will not
                screenshot, photograph, or share this data with anyone unauthorized.
              </Text>
            </Pressable>

            {error ? <Text style={styles.error}>{error}</Text> : null}
            <Pressable
              testID="register-submit"
              style={[styles.primaryBtn, (!agreed) && styles.btnDisabled]}
              onPress={submitRegister}
              disabled={loading || !agreed}
            >
              {loading ? (
                <ActivityIndicator color={colors.onBrand} />
              ) : (
                <Text style={styles.primaryBtnText}>CREATE ACCOUNT</Text>
              )}
            </Pressable>
            <Pressable testID="back-to-pin" onPress={resetRegister}>
              <Text style={styles.link}>← Back to PIN</Text>
            </Pressable>
          </ScrollView>
        )}

        {mode === "pending" && (
          <View style={{ flex: 1, justifyContent: "center" }} testID="pending-screen">
            <View style={styles.pendingIcon}>
              <Lock size={28} color={colors.brand} />
            </View>
            <Text style={styles.title}>Waiting for approval</Text>
            <Text style={styles.body}>
              Your account (PIN <Text style={styles.mono}>{pin}</Text>) was created. An owner must
              approve you before you can sign in.
            </Text>
            <Pressable
              testID="pending-back-to-pin"
              onPress={resetRegister}
            >
              <Text style={styles.link}>← Back to PIN</Text>
            </Pressable>
          </View>
        )}

        {mode === "pin" && (
          <View style={styles.footer}>
            <View style={styles.footRow}>
              <MapPin size={12} color={colors.brand} />
              <Text style={styles.footText}>3830 Corunna Rd, Flint, MI 48532</Text>
            </View>
            <View style={styles.footRow}>
              <Phone size={12} color={colors.brand} />
              <Text style={styles.footText}>810-237-1100</Text>
            </View>
          </View>
        )}
      </View>

      <Modal visible={agreementOpen} animationType="slide" onRequestClose={() => setAgreementOpen(false)}>
        <View style={[styles.root, { paddingTop: insets.top + spacing.md }]}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Confidentiality Agreement</Text>
            <Pressable testID="agreement-close" onPress={() => setAgreementOpen(false)} style={styles.closeBtn}>
              <X size={22} color={colors.onSurface} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.xl }}>
            <Text style={styles.agreementBody}>{CONFIDENTIALITY_AGREEMENT}</Text>
          </ScrollView>
          <View style={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.md }}>
            <Pressable
              testID="agreement-accept"
              style={styles.primaryBtn}
              onPress={() => {
                setAgreed(true);
                setAgreementOpen(false);
                setError("");
              }}
            >
              <Text style={styles.primaryBtnText}>I AGREE</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  hero: { ...StyleSheet.absoluteFillObject, opacity: 0.45 },
  heroTint: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.6)" },
  content: { flex: 1, paddingHorizontal: spacing.xl, paddingTop: spacing.lg },
  brandRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  logo: {
    height: 44,
    width: 44,
    backgroundColor: colors.brand,
    alignItems: "center",
    justifyContent: "center",
  },
  brandName: { color: colors.onSurface, fontFamily: fonts.displayBlack, fontSize: 18, letterSpacing: 0.5 },
  brandSub: { color: colors.brand, fontFamily: fonts.mono, fontSize: 10, letterSpacing: 3 },
  tagRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginBottom: spacing.xs },
  tagText: { color: colors.muted, fontFamily: fonts.displayBold, fontSize: 11, letterSpacing: 1.5 },
  title: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 28, marginBottom: spacing.lg },
  body: { color: colors.onSurface2, fontSize: 14, lineHeight: 21, marginBottom: spacing.lg },
  mono: { fontFamily: fonts.monoBold, color: colors.brand },
  dots: { flexDirection: "row", justifyContent: "center", gap: spacing.md, marginVertical: spacing.md },
  dot: { height: 16, width: 16, borderWidth: 2, borderColor: colors.borderStrong },
  dotFilled: { backgroundColor: colors.brand, borderColor: colors.brand },
  error: {
    color: colors.onSurface,
    backgroundColor: colors.unmarkedBg,
    borderWidth: 1,
    borderColor: colors.unmarked,
    textAlign: "center",
    paddingVertical: spacing.sm,
    marginTop: spacing.sm,
    fontFamily: fonts.displayBold,
  },
  keypad: { flexDirection: "row", flexWrap: "wrap", gap: spacing.md, justifyContent: "space-between" },
  key: {
    height: 68,
    width: "31%",
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  keyGhost: { backgroundColor: "transparent", borderColor: "transparent" },
  keyPressed: { backgroundColor: colors.brand },
  keyText: { color: colors.onSurface, fontFamily: fonts.monoBold, fontSize: 26 },
  hint: { color: colors.faint, fontSize: 12, textAlign: "center", marginTop: spacing.md },
  input: {
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.onSurface,
    paddingHorizontal: spacing.md,
    height: 52,
    fontSize: 16,
    marginBottom: spacing.md,
  },
  primaryBtn: {
    backgroundColor: colors.brand,
    height: 56,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.lg,
  },
  primaryBtnText: { color: colors.onBrand, fontFamily: fonts.displayBold, fontSize: 15, letterSpacing: 1 },
  btnDisabled: { opacity: 0.4 },
  fieldRow: { flexDirection: "row", gap: spacing.md },
  fieldLabel: { color: colors.muted, fontFamily: fonts.displayBold, fontSize: 10, letterSpacing: 1, marginBottom: 4 },
  agreementLinkRow: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: spacing.md },
  agreementLink: { color: colors.brand, fontFamily: fonts.displayBold, fontSize: 13, textDecorationLine: "underline" },
  checkRow: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm, marginBottom: spacing.md },
  box: { height: 24, width: 24, borderWidth: 2, borderColor: colors.borderStrong, alignItems: "center", justifyContent: "center", marginTop: 1 },
  boxOn: { backgroundColor: colors.brand, borderColor: colors.brand },
  checkText: { flex: 1, color: colors.onSurface2, fontSize: 12, lineHeight: 18 },
  modalHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingBottom: spacing.md, borderBottomWidth: 1, borderColor: colors.border },
  modalTitle: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 20 },
  closeBtn: { height: 40, width: 40, alignItems: "center", justifyContent: "center" },
  agreementBody: { color: colors.onSurface2, fontSize: 14, lineHeight: 22 },
  link: { color: colors.muted, fontSize: 14, textAlign: "center" },
  pendingIcon: {
    height: 56,
    width: 56,
    backgroundColor: colors.batteryBg,
    borderWidth: 1,
    borderColor: colors.brand,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.lg,
  },
  footer: { marginTop: spacing.lg, gap: spacing.xs },
  footRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  footText: { color: colors.muted, fontFamily: fonts.mono, fontSize: 12 },
});
