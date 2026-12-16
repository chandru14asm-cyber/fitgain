import { Platform } from "react-native";
import { create } from "zustand";
import { Directory, Paths } from "expo-file-system";
import type { FitGainDB } from "@/core/db";
import { deleteExpoDatabase, openExpoDriver } from "@/core/driver.expo";
import type { Registry, UserKind, UserRecord } from "@/core/accounts";
import { createProfile, deleteProfile, openUserDb, startSession, switchProfile, type Session, type SessionIO } from "@/core/session";
import { ensureToday } from "@/core/mealLog";
import { ensureLastWeekReport } from "@/core/autoReport";
import { setTimeZone } from "@/core/time";
import { folderFor, setUserFolders } from "@/core/userFolders";
import { migrateOwnerPersonalization } from "@/core/personal/ownerMigration";

const io: SessionIO = { open: (f) => openExpoDriver(f), remove: (f) => deleteExpoDatabase(f) };

/** Who is signed in on this phone right now. Screens remount when `epoch` changes. */
interface SessionState { user: UserRecord | null; users: UserRecord[]; epoch: number; switching: boolean }
export const useSession = create<SessionState>(() => ({ user: null, users: [], epoch: 0, switching: false }));

/** Unmounts every screen before the database underneath them is closed. */
async function unmountScreens() {
  useSession.setState({ switching: true });
  await new Promise((r) => setTimeout(r, 60));
}

let session: Session | null = null;
let opening: Promise<Session> | null = null;

async function prepare(db: FitGainDB, user: UserRecord) {
  setUserFolders(user);
  const p = await db.profile.get("me");
  if (p?.timezone) setTimeZone(p.timezone);
  await migrateOwnerPersonalization(db).catch((e) => console.warn("owner goals", e));
  await ensureToday(db);
  await ensureLastWeekReport(db).catch((e) => console.warn("weekly report", e));
}

async function publish(s: Session) {
  const users = await s.registry.users();
  useSession.setState((st) => ({ user: s.user, users, epoch: st.epoch + 1, switching: false }));
}

/**
 * Open the user registry and the active profile's database (migrating it),
 * seed it on first run and prepare today. On the first start after the
 * multi-user upgrade, the existing data becomes the main profile in place.
 * Resolves with db null when no profile exists yet (fresh install).
 */
export function bootstrapSession(): Promise<Session> {
  if (!opening) {
    opening = (async () => {
      const s = await startSession(io);
      if (s.db && s.user) await prepare(s.db, s.user);
      session = s;
      await publish(s);
      return s;
    })();
    opening.catch(() => { opening = null; });
  }
  return opening;
}

/** For code that needs the active database (e.g. a notification action while the app was closed). */
export async function bootstrap(): Promise<FitGainDB> {
  const s = await bootstrapSession();
  if (!s.db) throw new Error("No profile has been set up yet.");
  return s.db;
}

export function currentRegistry(): Registry {
  if (!session) throw new Error("FitGain is still starting.");
  return session.registry;
}

/** Things that belong to the outgoing person and must not outlive the switch. */
async function leaveProfile(db: FitGainDB) {
  if (Platform.OS === "web") return;
  const { syncReminders, Notifications } = await import("./notifications");
  const { LEDGER } = await import("@/core/notifyHistory");
  const { endAllLiveActivities } = await import("./liveActivity");
  // copy already-delivered reminders into their history first, then clear their schedule
  await syncReminders(db).catch(() => {});
  await Notifications.cancelAllScheduledNotificationsAsync().catch(() => {});
  await Notifications.dismissAllNotificationsAsync().catch(() => {});
  await db.meta.delete(LEDGER).catch(() => {});
  await endAllLiveActivities().catch(() => {});
}

function resetMemory() {
  // in-memory stores that hold the previous person's data
  void import("@/state/timers").then((m) => m.useTimers.setState({ timers: [], loaded: false }));
}

export async function switchTo(userId: string) {
  const s = session ?? (await bootstrapSession());
  if (s.user?.id === userId) return;
  await unmountScreens();
  try {
    const next = await switchProfile(io, s, userId, leaveProfile);
    resetMemory();
    await prepare(next.db!, next.user!);
    session = next;
    await publish(next);
  } catch (e) {
    await publish(s); // the previous profile was reopened
    throw e;
  }
}

/** Creates a profile with an empty history and switches to it; onboarding starts next. */
export async function addProfile(name: string, kind: Exclude<UserKind, "owner">) {
  const s = session ?? (await bootstrapSession());
  const u = await createProfile(s.registry, name, kind);
  if (!s.db) {
    // fresh install: nothing to leave behind
    const db = await openUserDb(io, u);
    await s.registry.activate(u.id);
    session = { registry: s.registry, user: u, db };
    await prepare(db, u);
    await publish(session);
    return u;
  }
  await switchTo(u.id);
  return u;
}

export async function removeProfile(userId: string) {
  const s = session ?? (await bootstrapSession());
  const u = await s.registry.user(userId);
  if (!u) return;
  await deleteProfile(io, s.registry, userId);
  if (Platform.OS !== "web") {
    for (const base of ["photos", "foods"] as const) {
      // each profile's folders are its own (the main profile keeps the original folder names)
      const d = new Directory(Paths.document, folderFor(base, u));
      if (d.exists) d.delete();
    }
  }
  await publish(s);
}

export async function renameProfile(userId: string, name: string) {
  const s = session ?? (await bootstrapSession());
  await s.registry.rename(userId, name);
  const me = await s.registry.user(userId);
  if (s.user?.id === userId && me) s.user = me;
  useSession.setState({ user: s.user, users: await s.registry.users() });
}

export async function setOnboardingState(state: "not_started" | "in_progress" | "done", step = 0) {
  const s = session;
  if (!s?.user) return;
  await s.registry.setOnboarding(s.user.id, state, step);
  s.user = (await s.registry.user(s.user.id)) ?? s.user;
  useSession.setState({ user: s.user, users: await s.registry.users() });
}
