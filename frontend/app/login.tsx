import { useRef, useState } from "react";
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  Animated,
  ActivityIndicator,
  TextInput,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { Truck, Lock, Delete, MapPin, Phone } from "lucide-react-native";

import { useAuth } from "@/src/context/AuthContext";
import { colors, fonts, spacing } from "@/src/theme";

const HERO = "https://images.pexels.com/photos/24343234/pexels-photo-24343234.jpeg";

export default function Login() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { login, register } = useAuth();
  const [pin, setPin] = useState("");
  const [mode, setMode] = useState<"pin" | "register" | "pending">("pin");
  const [name, setName] = useState("");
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
    if (!name.trim()) return;
    setLoading(true);
    const res = await register(name.trim(), pin);
    setLoading(false);
    if (res.pending) setMode("pending");
    else if (res.ok) router.replace("/(app)");
    else setError(res.error || "Failed");
  };

  const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <Image source={{ uri: HERO }} style={styles.hero} contentFit="cover" />
      <View style={styles.heroTint} />

      <View style={[styles.content, { paddingBottom: insets.bottom + spacing.lg }]}>
        {/* Brand */}
        <View style={styles.brandRow}>
          <View style={styles.logo}>
            <Truck size={26} color={colors.onBrand} strokeWidth={2.5} />
          </View>
          <View>
            <Text style={styles.brandName}>WESTTOWN TOWING</Text>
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
          <View style={{ flex: 1, justifyContent: "center" }}>
            <Text style={styles.tagText}>NEW DISPATCHER</Text>
            <Text style={styles.title}>Set up your account</Text>
            <Text style={styles.body}>
              PIN <Text style={styles.mono}>{pin}</Text> isn&apos;t set up yet. Add your name to
              claim it.
            </Text>
            <TextInput
              testID="register-name-input"
              style={styles.input}
              placeholder="e.g. Jane"
              placeholderTextColor={colors.faint}
              value={name}
              onChangeText={setName}
              autoFocus
            />
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <Pressable testID="register-submit" style={styles.primaryBtn} onPress={submitRegister} disabled={loading}>
              {loading ? (
                <ActivityIndicator color={colors.onSurface} />
              ) : (
                <Text style={styles.primaryBtnText}>CREATE &amp; SIGN IN</Text>
              )}
            </Pressable>
            <Pressable
              testID="back-to-pin"
              onPress={() => {
                setMode("pin");
                setPin("");
                setError("");
              }}
            >
              <Text style={styles.link}>← Back to PIN</Text>
            </Pressable>
          </View>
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
              onPress={() => {
                setMode("pin");
                setPin("");
                setName("");
                setError("");
              }}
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
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  hero: { ...StyleSheet.absoluteFillObject, opacity: 0.18 },
  heroTint: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.55)" },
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
