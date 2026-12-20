import { ref, computed } from "vue";
import { useSupabase } from "./useSupabase";
import { useErrorHandler } from "@/composables/useErrorHandler";
import { useIndexedDB } from "@/composables/useIndexedDB";
import { useExercises } from "./useExercises";
import type { WorkoutTemplate, WorkoutSession, WorkoutSessionXp, ExerciseTrackingType, ExerciseData, ExerciseVariant } from "@/types/workout";
import { isSetCounted, setDuration, setVolume, startingSetCount } from "./useSetMetrics";
import { finalDurationMinutes, minutesSince } from "./longSession";

/** A library exercise, plus the variant when the id points at one. */
type LibraryMatch = {
  exercise: ExerciseData;
  variant?: ExerciseVariant;
};

// ------- tiny logger ----------
const logSupabaseAccess = (operation: string, details?: any) => {
  void operation;
  void details; // keep signature, silence unused
};
let __syncSeq = 0;
const tick = (seq: number, msg: string) => {};

// ------- serializable helpers ----------
const createSerializableUser = (user: any) => {
  if (!user || typeof user !== "object") {
    console.warn("⚠️ Invalid user object provided to createSerializableUser");
    return null;
  }
  return {
    id: user.id || null,
    email: user.email || null,
    user_metadata: user.user_metadata || null,
    app_metadata: user.app_metadata || null,
    aud: user.aud || null,
    created_at: user.created_at || null,
    updated_at: user.updated_at || null,
  };
};

const ensureSerializable = (data: any): any => {
  if (data === null || data === undefined) return null;
  if (typeof data !== "object") return data;
  if (data instanceof Date) return data.toISOString();
  if (Array.isArray(data)) return data.map((x) => ensureSerializable(x));

  const clean: any = {};
  for (const key of Object.keys(data)) {
    try {
      const value = (data as any)[key];
      if (typeof value === "function") continue;
      if (key.startsWith("__v_")) continue;
      if (value === undefined) continue;
      if (value === null) {
        clean[key] = null;
        continue;
      }
      if (typeof value !== "object") {
        clean[key] = value;
        continue;
      }
      if (value instanceof Date) {
        clean[key] = value.toISOString();
        continue;
      }
      if (Array.isArray(value)) {
        clean[key] = value.map((x) => ensureSerializable(x));
        continue;
      }
      try {
        JSON.stringify(value);
        clean[key] = ensureSerializable(value);
      } catch {
        console.warn(`⚠️ Skipping non-serializable nested object: ${key}`);
      }
    } catch (e) {
      console.warn(`⚠️ Skipping problematic property: ${key}`, e);
    }
  }
  return clean;
};

// ------- hard timeout (doesn't rely on AbortSignal) ----------
class TimeoutError extends Error {
  constructor(public label: string, public ms: number) {
    super(`Timeout after ${ms}ms: ${label}`);
    this.name = "TimeoutError";
  }
}
const withHardTimeout = async <T>(factory: () => Promise<T>, ms: number, label = "request"): Promise<T> => {
  let id: any;
  const t = new Promise<never>((_, reject) => {
    id = setTimeout(() => reject(new TimeoutError(label, ms)), ms);
  });
  try {
    return (await Promise.race([factory(), t])) as T;
  } finally {
    clearTimeout(id);
  }
};

// ------- serialize syncs (NEW) ----------
let __syncInFlight: Promise<any> | null = null;
const runSyncOnce = <T>(fn: () => Promise<T>): Promise<T> => {
  if (__syncInFlight) return __syncInFlight as Promise<T>;
  __syncInFlight = (async () => {
    try {
      return await fn();
    } finally {
      __syncInFlight = null;
    }
  })();
  return __syncInFlight as Promise<T>;
};

// ------- singleton ----------
let supabaseDataInstance: ReturnType<typeof createSupabaseData> | null = null;
let isInitializing = false;
let authSub: any = null;

const MIN_SYNC_INTERVAL_MS = 30 * 60 * 1000; // 30 minutes (no more frequent background sync)
const SESSIONS_PAGE_SIZE = 300; // initial page size for sessions
const BACKFILL_BATCH_DELAY_MS = 250; // small delay between background pages
const createSupabaseData = () => {
  const { supabase } = useSupabase();
  const indexedDB = useIndexedDB();
  const exercisesStore = useExercises();

  /** Finds an exercise id in the library, whether it names an exercise or a variant. */
  const findInLibrary = (exerciseId: number | string): LibraryMatch | null => {
    const numId = Number(exerciseId);

    for (const exercise of exercisesStore.exercises.value) {
      if (exercise.id === numId) {
        return { exercise };
      }

      const variant = exercise.variants?.find((v) => v.id === numId);
      if (variant) {
        return { exercise, variant };
      }
    }

    return null;
  };

  /**
   * How an exercise is measured, looked up when a session is created so the
   * session can carry the answer with it. Defaults to strength for anything the
   * library doesn't know about.
   */
  const resolveTrackingType = (exerciseId: number | string): ExerciseTrackingType => {
    const match = findInLibrary(exerciseId);

    return match?.exercise.trackingType ?? "strength";
  };

  /**
   * The exercise's current name in the library, so a renamed exercise starts with
   * its new name. Falls back to the template's copy when the library doesn't know it.
   */
  const resolveExerciseName = (exerciseId: number | string, storedName: string): string => {
    const match = findInLibrary(exerciseId);
    if (!match) {
      return storedName;
    }

    return match.variant?.name ?? match.exercise.name;
  };

  // state
  const templates = ref<WorkoutTemplate[]>([]);
  const sessions = ref<WorkoutSession[]>([]);
  const isLoading = ref(false);
  const currentUser = ref<any>(null);
  const isAuthenticated = ref(false);
  const isInitialized = ref(false);
  const isOnline = ref(navigator.onLine);
  const lastSyncTime = ref<number | null>(null);
  const nextAllowedSync = ref<number>(0);

  // Startup signals. The app mounts once the initial session check is done, so a
  // protected page is never drawn as signed out first.
  const authResolved = ref(false);
  let resolveAuthReady: () => void = () => {};
  const authReadyPromise = new Promise<void>((resolve) => {
    resolveAuthReady = resolve;
  });
  const markAuthResolved = () => {
    if (authResolved.value) return;
    authResolved.value = true;
    resolveAuthReady();
  };
  /** Resolves once the initial session check has finished, signed in or not. Never rejects. */
  const whenAuthResolved = (): Promise<void> => authReadyPromise;
  /**
   * Wave 1 of startup: templates and sessions are painted from the local cache, or —
   * when there is no cache — the first load attempt has finished.
   */
  const localDataReady = ref(false);

  /**
   * True once every session is loaded, not just the first page. XP and records are judged
   * against the whole history, so nothing is scored before this.
   */
  const isSessionHistoryComplete = ref(false);

  // A first sync over more than one page marks the user here until the backfill has finished,
  // so an app closed halfway fetches the whole history again on the next start.
  const historyIncompleteKey = (userId: string) => `lift-session-history-incomplete:${userId}`;

  const markSessionHistory = (userId: string, isComplete: boolean) => {
    isSessionHistoryComplete.value = isComplete;

    try {
      if (isComplete) {
        localStorage.removeItem(historyIncompleteKey(userId));
      } else {
        localStorage.setItem(historyIncompleteKey(userId), "1");
      }
    } catch {
      // Without storage the history is fetched in full each start anyway
    }
  };

  const isSessionHistoryMarkedIncomplete = (userId: string): boolean => {
    try {
      return localStorage.getItem(historyIncompleteKey(userId)) === "1";
    } catch {
      return false;
    }
  };

  const pendingChangesCount = ref(0);
  const refreshPendingChangesCount = async () => {
    if (!indexedDB.isSupported.value || !currentUser.value) {
      pendingChangesCount.value = 0;
      return;
    }
    try {
      const pending = await indexedDB.getPendingChanges();
      pendingChangesCount.value = pending.length;
    } catch (e) {
      console.error("❌ Error getting pending changes count:", e);
      pendingChangesCount.value = 0;
    }
  };

  // network status
  const updateNetworkStatus = () => {
    const wasOffline = !isOnline.value;
    isOnline.value = navigator.onLine;

    if (wasOffline && isOnline.value && currentUser.value && indexedDB.isSupported.value) {
      // only push local pending changes; don't pull fresh data here
      setTimeout(async () => {
        if (isOnline.value && currentUser.value) {
          await syncPendingChanges();
          await refreshPendingChangesCount();
        }
      }, 800);
    }
  };

  // init cache
  const initIndexedDB = async () => {
    try {
      await indexedDB.initDB();
    } catch (e) {
      console.error("❌ Failed to initialize IndexedDB:", e);
      // app still works, but treat as no offline
      isOnline.value = navigator.onLine;
    }
  };

  // ---- UI refresh (cache-first, no network) ----
  const refreshOnResume = async () => {
    try {
      if (indexedDB.isSupported.value && currentUser.value) {
        const cached = await indexedDB.getUserData(currentUser.value.id);
        if (cached) {
          templates.value = cached.templates || [];
          sessions.value = (cached.sessions || []).map((s: any) => ({ ...s, date: new Date(s.date) }));
          lastSyncTime.value = cached.lastSync ?? null;
        }
      }
    } finally {
      refreshPendingChangesCount();
    }
  };

  // ---- loadData: cache first, sync only if explicitly forced OR throttled allows it ----
  const loadData = async (retryCount = 0, forceRefresh = false, showLoading = false) => {
    void retryCount; // unused now
    if (!currentUser.value) return;
    if (isLoading.value) return;

    const shouldShowLoading = showLoading && !!forceRefresh; // spinner only on explicit force
    if (shouldShowLoading) isLoading.value = true;

    try {
      // always paint from cache first
      let cachedData: any = null;
      if (indexedDB.isSupported.value) {
        try {
          cachedData = await indexedDB.getUserData(currentUser.value.id);
          if (cachedData) {
            const sanitizeSessionData = (arr: any[]) =>
              arr.map((item) => {
                if (item && typeof item === "object") {
                  if (item.date && typeof item.date === "string") item.date = new Date(item.date);
                  if (item.created_at && typeof item.created_at === "string") item.created_at = new Date(item.created_at);
                  if (item.updated_at && typeof item.updated_at === "string") item.updated_at = new Date(item.updated_at);
                  
                  // Ensure exercises/sets have numeric values
                  if (Array.isArray(item.exercises)) {
                    item.exercises.forEach((ex: any) => {
                      if (Array.isArray(ex.sets)) {
                        ex.sets.forEach((set: any) => {
                          set.weight = Number(set.weight) || 0;
                          set.reps = Number(set.reps) || 0;
                        });
                      }
                    });
                  }
                }
                return item;
              });
            templates.value = cachedData.templates || [];
            sessions.value = sanitizeSessionData(cachedData.sessions || []);
            lastSyncTime.value = cachedData.lastSync ?? null;
            localDataReady.value = true;

            // A cut-off backfill: no last sync, so the next sync fetches everything again
            const isMarkedIncomplete = isSessionHistoryMarkedIncomplete(currentUser.value.id);
            isSessionHistoryComplete.value = !isMarkedIncomplete;
            if (isMarkedIncomplete) {
              lastSyncTime.value = null;
            }
          }
        } catch (e) {
          console.warn("⚠️ Cache load failed:", e);
        }
      }

      // Queued saves are sent first; the pull below still waits while any are left.
      if (isOnline.value) {
        await syncPendingChanges();
      }

      // decide to sync: only on explicit force OR throttle window passed AND no pending local changes
      let hasPendingChanges = false;
      if (indexedDB.isSupported.value) {
        const pending = await indexedDB.getPendingChanges();
        hasPendingChanges = pending.length > 0;
        pendingChangesCount.value = pending.length;
      }

      const now = Date.now();
      const allowed = now >= nextAllowedSync.value;
      const shouldSync = isOnline.value && !hasPendingChanges && (forceRefresh || allowed);

      if (!shouldSync) {
        return;
      }

      // perform sync (serialized)
      try {
        await runSyncOnce(() => syncWithSupabase());

        nextAllowedSync.value = Date.now() + MIN_SYNC_INTERVAL_MS;
      } catch (err) {
        console.error("❌ Supabase sync failed:", err);
        if (cachedData) {
          templates.value = cachedData.templates || [];
          sessions.value = (cachedData.sessions || []).map((s: any) => ({ ...s, date: new Date(s.date) }));
        }
      }
    } finally {
      if (shouldShowLoading) isLoading.value = false;
      // No cache: wave 1 ends when the first load attempt is over, whatever the outcome.
      localDataReady.value = true;
      await refreshPendingChangesCount();
    }
  };

  // ---- Supabase sync (two queries, hard timeouts, no auth pre-flight) ----
  const syncWithSupabase = async () => {
    if (!currentUser.value || !isOnline.value) return;

    const seq = ++__syncSeq;
    tick(seq, "begin syncWithSupabase");
    try {
      // helper: format server rows → client shape
      const formatSessions = (rows: any[]): WorkoutSession[] =>
        (rows || []).map((s: any) => {
          const exercises =
            s.exercises?.map((ex: any) => ({
              ...ex,
              sets:
                ex.sets?.map((set: any) => ({
                  ...set,
                  weight: typeof set.weight === "string" ? parseFloat(set.weight) || 0 : set.weight || 0,
                  reps: typeof set.reps === "string" ? parseInt(set.reps) || 0 : set.reps || 0,
                })) || [],
            })) || [];

          const total = exercises.reduce((acc: number, ex: any) => {
            const vol = ex.sets.reduce((sum: number, set: any) => (isSetCounted(ex, set) ? sum + setVolume(ex, set) : sum), 0);
            return acc + vol;
          }, 0);

          return {
            id: s.id,
            templateId: s.template_id,
            templateName: s.template_name,
            date: new Date(s.date),
            duration: s.duration || 0,
            exercises,
            totalVolume: Math.round(total),
            isCompleted: s.is_completed || false,
            xp: s.xp ?? null,
          };
        });

      // helper: merge sessions by id and keep newest first by date
      const mergeSessions = (existing: WorkoutSession[], incoming: WorkoutSession[]): WorkoutSession[] => {
        const byId = new Map<string, WorkoutSession>();
        for (const s of existing) byId.set(s.id, s);
        for (const s of incoming) byId.set(s.id, s);
        const merged = Array.from(byId.values());
        merged.sort((a, b) => +new Date(b.date) - +new Date(a.date));
        return merged;
      };

      tick(seq, "queries:start");

      // Parallelize templates and sessions requests
      const isFirstSync = !lastSyncTime.value;

      const templatesPromise = withHardTimeout(async () => await supabase.from("workout_templates").select("*").eq("user_id", currentUser.value.id).order("created_at", { ascending: true }), 8000, "load templates");

      // If first sync: fetch first page and total count head request
      const sessionsFirstPagePromise = withHardTimeout(
        async () => {
          if (isFirstSync) {
            const firstPage = await supabase
              .from("workout_sessions")
              .select("*", { count: "exact" })
              .eq("user_id", currentUser.value.id)
              .order("date", { ascending: false })
              .range(0, Math.max(0, SESSIONS_PAGE_SIZE - 1));
            return firstPage;
          } else {
            const deltas = await supabase.from("workout_sessions").select("*").eq("user_id", currentUser.value.id).gt("updated_at", new Date(lastSyncTime.value!).toISOString()).order("updated_at", { ascending: true }).limit(SESSIONS_PAGE_SIZE);
            return deltas;
          }
        },
        8000,
        isFirstSync ? "load sessions (first page)" : "load sessions (delta)"
      );

      const [{ data: templatesData, error: templatesError }, { data: sessionsData, error: sessionsError, count }] = await Promise.all([templatesPromise, sessionsFirstPagePromise] as const);

      tick(seq, "queries:end");

      if (templatesError) throw templatesError;
      if (sessionsError) throw sessionsError;

      const formattedTemplates: WorkoutTemplate[] = (templatesData || []).map((t: any) => ({ id: t.id, name: t.name, color: t.color ?? null, exercises: t.exercises }));
      const firstBatchSessions: WorkoutSession[] = formatSessions(sessionsData || []);

      // state update
      tick(seq, "state:update");
      templates.value = formattedTemplates;
      sessions.value = isFirstSync ? firstBatchSessions : mergeSessions(sessions.value, firstBatchSessions);
      lastSyncTime.value = Date.now();

      // A first sync has the whole history unless there are more pages to backfill
      const hasMoreSessions = isFirstSync && typeof count === "number" && count > sessions.value.length;
      if (isFirstSync) {
        markSessionHistory(currentUser.value.id, !hasMoreSessions);
      }

      // cache write (throttled single write here)
      if (indexedDB.isSupported.value) {
        tick(seq, "cache:store:start");
        await withHardTimeout(
          () =>
            indexedDB.storeUserData(currentUser.value.id, {
              templates: ensureSerializable([...templates.value]),
              sessions: ensureSerializable([...sessions.value]),
              lastSync: Date.now(),
              user: createSerializableUser(currentUser.value),
            }),
          4000,
          "cache storeUserData"
        );
        tick(seq, "cache:store:end");
      }

      // Background backfill for older sessions (first sync only)
      if (hasMoreSessions && typeof count === "number") {
        const userId = currentUser.value.id;

        void (async () => {
          try {
            let from = sessions.value.length;
            const total = count;
            while (from < total) {
              const to = Math.min(from + SESSIONS_PAGE_SIZE - 1, total - 1);
              const { data: moreData, error: moreError } = await withHardTimeout(async () => await supabase.from("workout_sessions").select("*").eq("user_id", currentUser.value.id).order("date", { ascending: false }).range(from, to), 8000, `load sessions page ${from}-${to}`);
              if (moreError) break;
              const formattedMore = formatSessions(moreData || []);
              sessions.value = mergeSessions(sessions.value, formattedMore);

              // occasional cache write to persist progress
              if (indexedDB.isSupported.value) {
                try {
                  await indexedDB.storeUserData(currentUser.value.id, {
                    templates: ensureSerializable([...templates.value]),
                    sessions: ensureSerializable([...sessions.value]),
                    lastSync: Date.now(),
                    user: createSerializableUser(currentUser.value),
                  });
                } catch {}
              }

              from = to + 1;
              await new Promise((r) => setTimeout(r, BACKFILL_BATCH_DELAY_MS));
            }

            // A page that failed leaves the history marked incomplete
            const isStillSignedIn = currentUser.value?.id === userId;
            if (from >= total && isStillSignedIn) {
              markSessionHistory(userId, true);
            }
          } catch (e) {
            console.warn("⚠️ Background backfill failed:", e);
          }
        })();
      }

      tick(seq, "done ok");
    } catch (err: any) {
      tick(seq, `error: ${err?.name || ""} ${err?.message || err}`);
      throw err;
    } finally {
      tick(seq, "finally");
      await refreshPendingChangesCount();
    }
  };

  // ---- auth/init ----
  const initializeAuth = async (): Promise<void> => {
    if (isInitialized.value || isInitializing) return;
    isInitializing = true;
    isInitialized.value = true;

    try {
      // Settle auth and open IndexedDB together, before the user is published:
      // mounting waits on this, views read the cache as soon as a user is set
      // (WorkoutSession's refresh after a reload), and the exercise library
      // starts loading as soon as the user is known (see useHybridData).
      // initIndexedDB handles its own errors, so it never rejects here.
      const [
        {
          data: { session },
          error: sessionError,
        },
      ] = await Promise.all([supabase.auth.getSession(), initIndexedDB()]);
      if (sessionError) console.error("Error getting initial session:", sessionError);

      if (session?.user) {
        currentUser.value = session.user;
        isAuthenticated.value = true;
      }
      markAuthResolved();

      await new Promise((r) => setTimeout(r, 100));

      if (session?.user) {
        // Startup: paint from cache and (throttled) sync once
        try {
          await loadData(false as any, true);
        } catch (e) {
          // forceRefresh=true for first run only
          console.error("Error loading initial data:", e);
        }
      }

      authSub = supabase.auth.onAuthStateChange(async (event: any, session: any) => {
        if (event === "SIGNED_IN" && session?.user) {
          currentUser.value = session.user;
          isAuthenticated.value = true;
          await loadData(0, true);
          await refreshPendingChangesCount();
        } else if (event === "SIGNED_OUT") {
          currentUser.value = null;
          isAuthenticated.value = false;
          templates.value = [];
          sessions.value = [];
          localDataReady.value = false;
          isSessionHistoryComplete.value = false;
          pendingChangesCount.value = 0;
          if (indexedDB.isSupported.value) {
            try {
              await indexedDB.clearUserData(session?.user?.id || "");
            } catch (e) {
              console.warn("⚠️ Failed to clear cached data:", e);
            }
          }
        } else if (event === "TOKEN_REFRESHED" && session?.user) {
          currentUser.value = session.user;
          isAuthenticated.value = true;
          if (indexedDB.isSupported.value) {
            try {
              const cached = await indexedDB.getUserData(session.user.id);
              if (cached) {
                const serializableUser = createSerializableUser(session.user);
                if (serializableUser) {
                  await indexedDB.storeUserData(session.user.id, { ...cached, user: serializableUser });
                }
              }
            } catch (e) {
              console.warn("⚠️ Failed to update cached user data:", e);
            }
          }
          await refreshPendingChangesCount();
        }
      });

      // Visibility/focus: **no network** — just repaint from cache
      if (typeof document !== "undefined") {
        const handleVisibilityChange = () => {
          if (document.visibilityState === "visible") {
            refreshOnResume().catch((e) => console.warn("resume cache refresh failed:", e));

            // Only uses the network when something is queued, for example a save that timed out.
            if (isOnline.value) {
              void syncPendingChanges();
            }
          }
        };
        document.addEventListener("visibilitychange", handleVisibilityChange);
        if (typeof window !== "undefined") (window as any).__visibilityChangeHandler = handleVisibilityChange;
      }
      window.addEventListener("online", async () => {
        updateNetworkStatus();
        await refreshPendingChangesCount();
      });
      window.addEventListener("offline", async () => {
        updateNetworkStatus();
        await refreshPendingChangesCount();
      });

      window.addEventListener("focus", () => {
        // just cache repaint; no sync
        refreshOnResume().catch(() => {});
      });

      if (indexedDB.isSupported.value) {
        setInterval(() => {
          try {
            indexedDB.cleanupExpiredCache();
          } catch (e) {
            console.warn("⚠️ Cache cleanup failed:", e);
          }
        }, 10 * 60 * 1000);
      }
    } catch (e) {
      console.error("❌ Error initializing auth:", e);
      isInitialized.value = false;
    } finally {
      // Never leave the app unmounted, even when initialisation failed.
      markAuthResolved();
      isInitializing = false;
      await refreshPendingChangesCount();
    }
  };

  // ---- sign out / reset / cleanup ----
  const signOut = async () => {
    try {
      // Only this device: signing out on the PC mustn't sign out the phone and clear its unsent saves.
      const result = await supabase.auth.signOut({ scope: "local" });
      if (result.error) console.error("Error signing out:", result.error);
      currentUser.value = null;
      isAuthenticated.value = false;
      templates.value = [];
      sessions.value = [];
      localDataReady.value = false;
      isSessionHistoryComplete.value = false;
      isLoading.value = false;
      pendingChangesCount.value = 0;
    } catch (e) {
      console.error("Unexpected error during sign out:", e);
      currentUser.value = null;
      isAuthenticated.value = false;
      templates.value = [];
      sessions.value = [];
      localDataReady.value = false;
      isSessionHistoryComplete.value = false;
      isLoading.value = false;
      pendingChangesCount.value = 0;
    }
  };

  const resetState = () => {
    isLoading.value = false;
    isInitialized.value = false;
    currentUser.value = null;
    isAuthenticated.value = false;
    templates.value = [];
    sessions.value = [];
    localDataReady.value = false;
    isSessionHistoryComplete.value = false;
    pendingChangesCount.value = 0;
  };

  const cleanup = () => {
    if (typeof document !== "undefined" && typeof window !== "undefined") {
      const handler = (window as any).__visibilityChangeHandler;
      if (handler) document.removeEventListener("visibilitychange", handler);
      window.removeEventListener("online", updateNetworkStatus as any);
      window.removeEventListener("offline", updateNetworkStatus as any);
      try {
        authSub?.data?.subscription?.unsubscribe?.();
      } catch (e) {
        console.warn("⚠️ Failed to unsubscribe auth listener:", e);
      }
      authSub = null;
    }
  };

  // ---- offline-first save & pending sync ----
  const saveWithOfflineSupport = async (operation: string, data: any) => {
    try {
      if (currentUser.value) {
        if (operation === "template") {
          const i = templates.value.findIndex((t) => t.id === data.id);
          if (i >= 0) templates.value[i] = data;
          else templates.value.push(data);
        } else if (operation === "session") {
          const i = sessions.value.findIndex((s) => s.id === data.id);
          if (i >= 0) sessions.value[i] = data;
          else sessions.value.push(data);
        }

        if (indexedDB.isSupported.value) {
          try {
            const serializableUser = createSerializableUser(currentUser.value);
            if (!serializableUser) return;
            const rawTemplates = Array.isArray(templates.value) ? [...templates.value] : [];
            const rawSessions = Array.isArray(sessions.value) ? [...sessions.value] : [];
            await indexedDB.storeUserData(currentUser.value.id, {
              templates: ensureSerializable(rawTemplates),
              sessions: ensureSerializable(rawSessions),
              lastSync: Date.now(),
              user: serializableUser,
            });
          } catch (e) {
            console.warn("⚠️ Failed to cache data locally:", e);
          }
        }
      }

      // Every save goes through the queue and leaves it only when Supabase has it, so a weak
      // signal or a timeout delays the save instead of failing it.
      const isQueued = indexedDB.isSupported.value && (await queuePendingChange(operation, data));

      if (!isQueued) {
        // Nothing could be queued, so the save goes straight to Supabase.
        if (!isOnline.value) {
          await refreshPendingChangesCount();
          return { success: true, offline: true, cacheFailed: true };
        }

        const result = await performSupabaseOperation(operation, data);
        await refreshPendingChangesCount();
        return result;
      }

      if (isOnline.value) {
        // Not awaited: the change is safe in the queue, so the screen doesn't wait for the network.
        void syncPendingChanges();
      }

      return { success: true, queued: true };
    } catch (e) {
      console.error(`❌ Error in offline-first save (${operation}):`, e);
      throw e;
    }
  };

  // Queues the whole row. An older queued save of the same row is dropped, since this one includes it.
  const queuePendingChange = async (operation: string, data: any): Promise<boolean> => {
    try {
      const serializableData = ensureSerializable(data);
      if (!serializableData) {
        return false;
      }

      await indexedDB.removePendingChangesFor(operation, data.id);
      await indexedDB.storePendingChange(operation, serializableData);
      return true;
    } catch (e) {
      console.warn(`⚠️ Failed to queue ${operation} change:`, e);
      return false;
    } finally {
      await refreshPendingChangesCount();
    }
  };

  const performSupabaseOperation = async (operation: string, data: any) => {
    switch (operation) {
      case "template":
        return await writeTemplateRow(data.id, data);
      case "session":
        return await writeSessionRow(data.id, data);
      default:
        throw new Error(`Unknown operation: ${operation}`);
    }
  };

  let pendingSyncRun: Promise<void> | null = null;

  // Sends the queued changes. One run at a time: a caller that arrives during a run waits for it
  // and then starts a new one, so changes queued in the meantime are sent too.
  const syncPendingChanges = async () => {
    while (pendingSyncRun) {
      await pendingSyncRun;
    }

    pendingSyncRun = sendPendingChanges();

    try {
      await pendingSyncRun;
    } finally {
      pendingSyncRun = null;
    }
  };

  // Never rejects, so callers waiting on a run aren't broken by it.
  const sendPendingChanges = async () => {
    if (!isOnline.value || !currentUser.value || !indexedDB.isSupported.value) {
      return;
    }

    try {
      const pendingChanges = await indexedDB.getPendingChanges();

      for (const change of pendingChanges) {
        try {
          await performSupabaseOperation(change.type, change.data);

          if (change.id !== undefined) {
            await indexedDB.removePendingChange(change.id);
          }
        } catch (error) {
          // It stays queued and is sent again later. A queued change is never dropped.
          console.error(`❌ Failed to sync pending change: ${change.type}`, error);
        }
      }
    } catch (error) {
      console.error("❌ Error syncing pending changes:", error);
    } finally {
      await refreshPendingChangesCount();
    }
  };

  // ---- public mutation helpers ----
  const updateTemplateOffline = async (id: string, updates: Partial<WorkoutTemplate>) => {
    const updated = { ...templates.value.find((t) => t.id === id), ...updates };
    return await saveWithOfflineSupport("template", updated);
  };

  const updateWorkoutSessionOffline = async (id: string, updates: Partial<WorkoutSession>) => {
    const existing = sessions.value.find((s) => s.id === id);
    if (!existing) throw new Error(`Session with id ${id} not found`);
    const clean = {
      id: existing.id,
      templateId: existing.templateId,
      templateName: existing.templateName,
      date: existing.date,
      isCompleted: existing.isCompleted,
      duration: existing.duration,
      totalVolume: existing.totalVolume,
      // Saved XP stays as it is: an edit never changes what a session earned. Left out when
      // missing, so a copy without it can't clear it in Supabase; only a resume clears it.
      xp: existing.xp ?? undefined,
      exercises: existing.exercises.map((ex) => ({
        exerciseId: ex.exerciseId,
        name: ex.name,
        trackingType: ex.trackingType,
        effort: ex.effort,
        note: ex.note,
        sets: ex.sets.map((set) => ({
          id: set.id,
          reps: Number(set.reps) || 0,
          weight: Number(set.weight) || 0,
          weightUnit: set.weightUnit,
          withBodyweight: set.withBodyweight,
          bodyweight: set.bodyweight,
          duration: set.duration,
          distance: set.distance,
          distanceUnit: set.distanceUnit,
          timerStartedAt: set.timerStartedAt,
          isCompleted: Boolean(set.isCompleted),
        })),
      })),
    };
    const updated = { ...clean, ...updates };
    return await saveWithOfflineSupport("session", updated);
  };

  // ---- computed ----
  const completedSessions = computed(() => sessions.value.filter((s) => s.isCompleted));
  const totalVolume = computed(() => completedSessions.value.reduce((t, s) => t + (s.totalVolume || 0), 0));
  const averageWorkoutDuration = computed(() => {
    if (completedSessions.value.length === 0) return 0;
    const total = completedSessions.value.reduce((t, s) => t + s.duration, 0);
    return Math.round(total / completedSessions.value.length);
  });
  const recentSessions = computed(() =>
    completedSessions.value
      .slice()
      .sort((a, b) => +new Date(b.date) - +new Date(a.date))
      .slice(0, 3)
  );
  const workoutStats = computed(() => {
    const totalWorkouts = completedSessions.value.length;
    const totalVolumeSum = totalVolume.value;
    const avgDuration = averageWorkoutDuration.value;

    const counts: Record<string, number> = {};
    completedSessions.value.forEach((s) => s.exercises.forEach((e) => (counts[e.name] = (counts[e.name] || 0) + 1)));
    const mostUsedExercises = Object.entries(counts)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    const weeklyProgress: Array<{ week: string; volume: number }> = [];
    const now = new Date();
    for (let i = 7; i >= 0; i--) {
      const weekStart = new Date(now);
      weekStart.setDate(now.getDate() - i * 7);
      const weekEnd = new Date(weekStart);
      weekEnd.setDate(weekStart.getDate() + 6);
      const volume = completedSessions.value
        .filter((s) => {
          const d = new Date(s.date);
          return d >= weekStart && d <= weekEnd;
        })
        .reduce((tot, s) => tot + (s.totalVolume || 0), 0);
      // An ISO date from local time: no view reads this, so the data layer needs no units.
      const weekLabel = [
        weekStart.getFullYear(),
        String(weekStart.getMonth() + 1).padStart(2, "0"),
        String(weekStart.getDate()).padStart(2, "0"),
      ].join("-");

      weeklyProgress.push({ week: weekLabel, volume });
    }

    return { totalWorkouts, totalVolume: totalVolumeSum, averageWorkoutDuration: avgDuration, mostUsedExercises, weeklyProgress };
  });

  const getSessionById = computed(() => (id: string) => sessions.value.find((s) => s.id === id));

  // ---- CRUD with Supabase (unchanged logic) ----
  const { showError } = useErrorHandler();

  const addTemplate = async (template: WorkoutTemplate) => {
    if (!currentUser.value) {
      console.error("No user logged in");
      return;
    }
    logSupabaseAccess("Add template", template.name);

    try {
      const { data, error } = await supabase
        .from("workout_templates")
        .insert({
          user_id: currentUser.value.id,
          name: template.name,
          color: template.color ?? null,
          exercises: template.exercises,
        })
        .select()
        .single();

      // Thrown so the form can say saving failed and keep what was typed.
      if (error) throw error;

      templates.value.push({
        id: data.id,
        name: data.name,
        color: data.color ?? null,
        exercises: data.exercises,
      });
      // Update cache immediately so subsequent screens read fresh data
      if (indexedDB.isSupported.value && currentUser.value) {
        try {
          const serializableUser = createSerializableUser(currentUser.value);
          if (serializableUser) {
            await indexedDB.storeUserData(currentUser.value.id, {
              templates: ensureSerializable([...templates.value]),
              sessions: ensureSerializable([...sessions.value]),
              lastSync: Date.now(),
              user: serializableUser,
            });
          }
        } catch (e) {
          console.warn("⚠️ Failed to update cache after adding template:", e);
        }
      }
    } catch (e) {
      // The caller (TemplateForm) tells the user; rethrow so it doesn't navigate away as if saved.
      console.error("Error in addTemplate:", e);
      throw e;
    } finally {
      await refreshPendingChangesCount();
    }
  };

  // Writes a template to Supabase and leaves the local state alone: a queued change is already
  // there. Throws, so a queued change stays queued and is sent again later.
  const writeTemplateRow = async (id: string, updates: Partial<WorkoutTemplate>) => {
    logSupabaseAccess("Update template", id);
    const { error } = await supabase
      .from("workout_templates")
      .update({
        name: updates.name,
        // Left out when undefined (supabase-js drops it), so an older queued change can't clear a colour.
        color: updates.color,
        exercises: updates.exercises,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id);

    if (error) {
      console.error("Error updating template:", error);
      throw error;
    }
  };

  const updateTemplate = async (id: string, updates: Partial<WorkoutTemplate>) => {
    await writeTemplateRow(id, updates);

    const idx = templates.value.findIndex((t) => t.id === id);
    if (idx !== -1) templates.value[idx] = { ...templates.value[idx], ...updates };

    // Update cache immediately so subsequent screens read fresh data
    if (indexedDB.isSupported.value && currentUser.value) {
      try {
        const serializableUser = createSerializableUser(currentUser.value);
        if (serializableUser) {
          await indexedDB.storeUserData(currentUser.value.id, {
            templates: ensureSerializable([...templates.value]),
            sessions: ensureSerializable([...sessions.value]),
            lastSync: Date.now(),
            user: serializableUser,
          });
        }
      } catch (e) {
        console.warn("⚠️ Failed to update cache after updating template:", e);
      }
    }

    await refreshPendingChangesCount();
  };

  const deleteTemplate = async (id: string) => {
    logSupabaseAccess("Delete template", id);
    const { error } = await supabase.from("workout_templates").delete().eq("id", id);
    if (error) {
      console.error("Error deleting template:", error);
      return;
    }
    templates.value = templates.value.filter((t) => t.id !== id);
    // Update cache immediately so subsequent screens read fresh data
    if (indexedDB.isSupported.value && currentUser.value) {
      try {
        const serializableUser = createSerializableUser(currentUser.value);
        if (serializableUser) {
          await indexedDB.storeUserData(currentUser.value.id, {
            templates: ensureSerializable([...templates.value]),
            sessions: ensureSerializable([...sessions.value]),
            lastSync: Date.now(),
            user: serializableUser,
          });
        }
      } catch (e) {
        console.warn("⚠️ Failed to update cache after deleting template:", e);
      }
    }
    await refreshPendingChangesCount();
  };

  const startWorkoutSession = async (templateId: string): Promise<WorkoutSession | null> => {
    if (!currentUser.value) {
      console.error("No user logged in");
      return null;
    }
    logSupabaseAccess("Start session", templateId);

    const template = templates.value.find((t) => t.id === templateId);
    if (!template) {
      console.error("❌ Template not found:", templateId);
      return null;
    }

    // Queued saves go first, so a queued copy of an older session can't make it active again afterwards.
    await syncPendingChanges();

    try {
      const { error: updateError } = await supabase.from("workout_sessions").update({ is_completed: true, updated_at: new Date().toISOString() }).eq("user_id", currentUser.value.id).eq("is_completed", false);

      if (updateError) {
        console.error("Error marking sessions as completed:", updateError);
        return null;
      }

      sessions.value.forEach((s) => {
        if (!s.isCompleted) s.isCompleted = true;
      });

      const sessionSeed = Date.now();
      const session: WorkoutSession = {
        id: `session-${sessionSeed}`,
        templateId: template.id,
        templateName: template.name,
        date: new Date(),
        duration: 0,
        exercises: template.exercises.map((ex, exerciseIndex) => {
          // Stamped now so the session stays readable even if the exercise is
          // later retyped or deleted.
          const trackingType = resolveTrackingType(ex.exerciseId);
          // Cardio is one activity that grows rounds as you go; strength starts with
          // as many sets as were logged last time (3 if never done).
          const setCount = trackingType === "cardio" ? 1 : startingSetCount(sessions.value, ex.exerciseId);
          return {
            exerciseId: ex.exerciseId,
            name: resolveExerciseName(ex.exerciseId, ex.name),
            trackingType,
            sets: Array.from({ length: setCount }, (_, setIndex) => ({
              id: `set-${sessionSeed}-${exerciseIndex}-${setIndex}`,
              reps: 0,
              weight: 0,
              duration: undefined,
              distance: undefined,
              isCompleted: false,
            })),
          };
        }),
        isCompleted: false,
      };

      const { data, error } = await supabase
        .from("workout_sessions")
        .insert({
          user_id: currentUser.value.id,
          template_id: template.id,
          template_name: template.name,
          date: session.date.toISOString(),
          duration: session.duration,
          exercises: session.exercises,
          is_completed: session.isCompleted,
        })
        .select()
        .single();

      if (error) {
        console.error("Error creating workout session:", error);
        return null;
      }

      session.id = data.id;
      sessions.value.unshift(session);

      if (indexedDB.isSupported.value && currentUser.value) {
        try {
          const serializableUser = createSerializableUser(currentUser.value);
          if (serializableUser) {
            await indexedDB.storeUserData(currentUser.value.id, {
              templates: ensureSerializable([...templates.value]),
              sessions: ensureSerializable([...sessions.value]),
              lastSync: Date.now(),
              user: serializableUser,
            });
          }
        } catch (e) {
          console.warn("⚠️ Failed to update cache after starting session:", e);
        }
      }

      await refreshPendingChangesCount();
      return session;
    } catch (e) {
      console.error("Error in startWorkoutSession:", e);
      showError("Kunne ikke starte treningsøkt. Prøv igjen.");
      return null;
    }
  };

  // Writes a session to Supabase and leaves the local state alone: a queued change is already
  // there, and its copy has the date as text. Throws, so a queued change stays queued.
  const writeSessionRow = async (sessionId: string, updates: Partial<WorkoutSession>) => {
    logSupabaseAccess("Update session", sessionId);
    if (updates.exercises) {
      updates.exercises.forEach((ex: any) => {
        ex.sets.forEach((set: any) => {
          if (typeof set.weight === "string") set.weight = parseFloat(set.weight) || 0;
          if (typeof set.reps === "string") set.reps = parseInt(set.reps) || 0;
          set.weight = Number(set.weight) || 0;
          set.reps = Number(set.reps) || 0;
        });
      });
    }

    const updateData: any = {
      template_name: updates.templateName,
      exercises: updates.exercises,
      is_completed: updates.isCompleted,
      updated_at: new Date().toISOString(),
    };
    if (updates.duration !== undefined) updateData.duration = Math.round(Number(updates.duration) || 0);
    if (updates.totalVolume !== undefined) updateData.total_volume = Math.round(Number(updates.totalVolume) || 0);

    // Only when given: a change queued by an older version has no xp and must not clear it
    if (updates.xp !== undefined) {
      updateData.xp = updates.xp;
    }

    const { error } = await supabase.from("workout_sessions").update(updateData).eq("id", sessionId);
    if (error) {
      console.error("❌ Error updating session in database:", error);
      throw error;
    }
  };

  const updateWorkoutSession = async (sessionId: string, updates: Partial<WorkoutSession>) => {
    try {
      await writeSessionRow(sessionId, updates);

      const idx = sessions.value.findIndex((s) => s.id === sessionId);
      if (idx !== -1) {
        if (updates.exercises) sessions.value[idx].exercises = updates.exercises;
        Object.assign(sessions.value[idx], updates);
      } else {
        console.warn("⚠️ Session not found in local state for update");
      }
    } catch (e) {
      console.error("❌ Error in updateWorkoutSession:", e);
      throw e;
    } finally {
      await refreshPendingChangesCount();
    }
  };

  /**
   * `durationMinutes` replaces the wall clock, for a session left running (see longSession.ts).
   * `scoreCompletedSession` gives the XP saved with it; without one, or when it returns null,
   * the session is scored later (useSessionXpSaver).
   */
  const completeWorkoutSession = async (
    sessionId: string,
    durationMinutes?: number,
    scoreCompletedSession?: (completed: WorkoutSession) => WorkoutSessionXp | null,
  ) => {
    logSupabaseAccess("Complete session", sessionId);
    try {
      const session = sessions.value.find((s) => s.id === sessionId);
      if (!session) throw new Error("Session not found");

      const totalVolume = Math.round(
        session.exercises.reduce((exTotal, ex) => {
          const vol = ex.sets.reduce((setTot, set) => (isSetCounted(ex, set) ? setTot + setVolume(ex, set) : setTot), 0);
          return exTotal + vol;
        }, 0)
      );

      // The duration the user gave, or else the wall clock from the start
      // unless the logged activity time says more.
      const wallClockMinutes = minutesSince(session.date, Date.now());
      const activeSeconds = session.exercises.reduce(
        (sum, ex) => sum + ex.sets.reduce((s, set) => (isSetCounted(ex, set) ? s + setDuration(ex, set) : s), 0),
        0
      );
      const duration = finalDurationMinutes(wallClockMinutes, activeSeconds, durationMinutes);

      // XP goes in the same save: two saves of one row could reach the queue in the wrong order
      const completed: WorkoutSession = {
        ...session,
        isCompleted: true,
        totalVolume,
        duration,
        xp: null,
      };
      const xp = scoreCompletedSession?.(completed) ?? null;

      // Through the queue like other saves: it updates the local state and the cache, and reaches
      // Supabase when there's a connection, so finishing also works offline.
      await updateWorkoutSessionOffline(sessionId, {
        isCompleted: true,
        totalVolume,
        duration,
        xp: xp ?? undefined,
      });
    } catch (e) {
      console.error("❌ Error in completeWorkoutSession:", e);
      throw e;
    } finally {
      await refreshPendingChangesCount();
    }
  };

  const markSessionAsActive = async (sessionId: string) => {
    if (!currentUser.value) {
      console.error("No user logged in");
      return;
    }
    logSupabaseAccess("Mark session active", sessionId);

    // Queued saves go first, so a queued copy of this session can't mark it completed again afterwards.
    await syncPendingChanges();

    try {
      const { error: updateError } = await supabase.from("workout_sessions").update({ is_completed: true, updated_at: new Date().toISOString() }).eq("user_id", currentUser.value.id).neq("id", sessionId).eq("is_completed", false);
      if (updateError) {
        console.error("Error marking other sessions as completed:", updateError);
        return;
      }
      sessions.value.forEach((s) => {
        if (s.id !== sessionId && !s.isCompleted) s.isCompleted = true;
      });
      // A resumed session earns its XP again when it's completed
      await updateWorkoutSession(sessionId, { isCompleted: false, xp: null });
    } catch (e) {
      console.error("Error in markSessionAsActive:", e);
      const { showError } = useErrorHandler();
      showError("Kunne ikke aktivere treningsøkt. Prøv igjen.");
    } finally {
      await refreshPendingChangesCount();
    }
  };

  const deleteWorkoutSession = async (sessionId: string) => {
    logSupabaseAccess("Delete session", sessionId);
    try {
      const { error } = await supabase.from("workout_sessions").delete().eq("id", sessionId);
      if (error) {
        console.error("Error deleting session:", error);
        throw error;
      }
      sessions.value = sessions.value.filter((s) => s.id !== sessionId);

      if (indexedDB.isSupported.value && currentUser.value) {
        try {
          const serializableUser = createSerializableUser(currentUser.value);
          if (serializableUser) {
            await indexedDB.storeUserData(currentUser.value.id, {
              templates: ensureSerializable([...templates.value]),
              sessions: ensureSerializable([...sessions.value]),
              lastSync: Date.now(),
              user: serializableUser,
            });
          }
        } catch (e) {
          console.warn("⚠️ Failed to update cache after deletion:", e);
        }
      }
    } catch (e) {
      console.error("❌ Error deleting session:", e);
      throw e;
    } finally {
      await refreshPendingChangesCount();
    }
  };

  const abandonWorkoutSession = async (sessionId: string) => {
    logSupabaseAccess("Abandon session", sessionId);
    try {
      const { error } = await supabase.from("workout_sessions").delete().eq("id", sessionId);
      if (error) {
        console.error("Error abandoning session:", error);
        throw error;
      }
      sessions.value = sessions.value.filter((s) => s.id !== sessionId);

      if (indexedDB.isSupported.value && currentUser.value) {
        try {
          const serializableUser = createSerializableUser(currentUser.value);
          if (serializableUser) {
            await indexedDB.storeUserData(currentUser.value.id, {
              templates: ensureSerializable([...templates.value]),
              sessions: ensureSerializable([...sessions.value]),
              lastSync: Date.now(),
              user: serializableUser,
            });
          }
        } catch (e) {
          console.warn("⚠️ Failed to update cache after abandonment:", e);
        }
      }
    } catch (e) {
      console.error("❌ Error abandoning session:", e);
      throw e;
    } finally {
      await refreshPendingChangesCount();
    }
  };

  // ---- manual syncs ----
  const forceSyncPendingChanges = async () => {
    if (!isOnline.value || !currentUser.value || !indexedDB.isSupported.value) {
      return;
    }
    try {
      await syncPendingChanges();
    } catch (e) {
      console.error("❌ Force sync of pending changes failed:", e);
      throw e;
    } finally {
      await refreshPendingChangesCount();
    }
  };

  const forceSyncData = async () => {
    if (!currentUser.value || !isOnline.value) {
      return;
    }
    try {
      await runSyncOnce(() => syncWithSupabase()); // <<< serialize
      nextAllowedSync.value = Date.now() + MIN_SYNC_INTERVAL_MS; // respect throttle post-force
    } catch (e) {
      console.error("❌ Force sync failed:", e);
      throw e;
    } finally {
      await refreshPendingChangesCount();
    }
  };

  return {
    // state
    templates,
    sessions,
    isLoading,
    currentUser,
    isAuthenticated,
    isInitialized,
    isOnline,
    lastSyncTime,
    authResolved,
    whenAuthResolved,
    localDataReady,
    isSessionHistoryComplete,

    // computed
    completedSessions,
    totalVolume,
    averageWorkoutDuration,
    recentSessions,
    workoutStats,
    getSessionById,

    pendingChangesCount,

    // actions
    loadData,
    addTemplate,
    updateTemplate,
    deleteTemplate,
    startWorkoutSession,
    updateWorkoutSession,
    completeWorkoutSession,
    markSessionAsActive,
    deleteWorkoutSession,
    abandonWorkoutSession,
    signOut,
    initializeAuth,
    resetState,
    cleanup,
    refreshOnResume,

    // offline-first helpers
    updateTemplateOffline,
    updateWorkoutSessionOffline,
    syncPendingChanges,
    forceSyncData,
    forceSyncPendingChanges,

    refreshPendingChangesCount,
  };
};

export function useSupabaseData() {
  if (!supabaseDataInstance) {
    supabaseDataInstance = createSupabaseData();
  }
  return supabaseDataInstance;
}
