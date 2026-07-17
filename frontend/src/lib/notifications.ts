import { Platform } from "react-native";
import * as Notifications from "expo-notifications";

export type Reminder = {
  id: string;
  title: string;
  body: string;
  hour: number;
  minute: number;
  channelId: string;
};

// Morning truck-check + AAA reminder, plus end-of-shift reminders.
export const DEFAULT_REMINDERS: Reminder[] = [
  {
    id: "morning-truck-checks",
    title: "Truck checks + AAA surveys ☀️",
    body: "Do the truck check (fluids, tires, lights, walk-around) and remind drivers to ask AAA members for a 5/5 survey — goal 90%.",
    hour: 7,
    minute: 0,
    channelId: "reminders",
  },
  { id: "eod-5pm", title: "End-of-shift reminder", body: "Turn in cash, submit paperwork, clean the cab, park & report any issues.", hour: 17, minute: 0, channelId: "reminders" },
  { id: "eod-7pm", title: "End-of-shift reminder", body: "Turn in cash, submit paperwork, clean the cab, park & report any issues.", hour: 19, minute: 0, channelId: "reminders" },
  { id: "eod-9pm", title: "End-of-shift reminder", body: "Turn in cash, submit paperwork, clean the cab, park & report any issues.", hour: 21, minute: 0, channelId: "reminders" },
  { id: "eod-1am", title: "End-of-shift reminder", body: "Turn in cash, submit paperwork, clean the cab, park & report any issues.", hour: 1, minute: 0, channelId: "reminders" },
];

// Show alerts even when the app is in the foreground.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export async function ensureNotificationPermission(): Promise<{ granted: boolean; canAskAgain: boolean }> {
  if (Platform.OS === "web") return { granted: false, canAskAgain: false };
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return { granted: true, canAskAgain: current.canAskAgain };
  if (!current.canAskAgain) return { granted: false, canAskAgain: false };
  const req = await Notifications.requestPermissionsAsync();
  return { granted: req.granted, canAskAgain: req.canAskAgain };
}

export async function getPermissionStatus(): Promise<{ granted: boolean; canAskAgain: boolean }> {
  if (Platform.OS === "web") return { granted: false, canAskAgain: false };
  const c = await Notifications.getPermissionsAsync();
  return { granted: c.granted, canAskAgain: c.canAskAgain };
}

async function setupChannel() {
  if (Platform.OS !== "android") return;
  await Notifications.setNotificationChannelAsync("reminders", {
    name: "Reminders",
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 250, 250],
  });
}

// Idempotent: cancels all and re-schedules the given reminders as daily triggers.
export async function scheduleDailyReminders(reminders: Reminder[] = DEFAULT_REMINDERS): Promise<boolean> {
  if (Platform.OS === "web") return false;
  const perm = await ensureNotificationPermission();
  if (!perm.granted) return false;
  await setupChannel();
  await Notifications.cancelAllScheduledNotificationsAsync();
  for (const r of reminders) {
    await Notifications.scheduleNotificationAsync({
      content: { title: r.title, body: r.body, sound: true, data: { reminderId: r.id } },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
        hour: r.hour,
        minute: r.minute,
        channelId: Platform.OS === "android" ? r.channelId : undefined,
      },
    });
  }
  return true;
}

export async function cancelAllReminders() {
  if (Platform.OS === "web") return;
  await Notifications.cancelAllScheduledNotificationsAsync();
}

export async function scheduledCount(): Promise<number> {
  if (Platform.OS === "web") return 0;
  const list = await Notifications.getAllScheduledNotificationsAsync();
  return list.length;
}
