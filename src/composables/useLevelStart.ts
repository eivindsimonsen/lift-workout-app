import { computed, ref, watch } from "vue";
import { useSupabase } from "./useSupabase";
import { useSupabaseData } from "./useSupabaseData";
import { weekKeyOf } from "./goalStreak";

/**
 * The user's level start: the Monday of the week levels were first opened.
 * XP and achievements count from there. Saved once in `user_metadata`
 * (`levelStart`) and mirrored on the phone. The mirror only ever holds a start
 * Supabase gave, or one this phone created after Supabase said there was none.
 */

const STORAGE_KEY = "lift-level-start";

type StoredLevelStart = {
  userId: string;
  levelStart: string;
};

const WEEK_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** A week key, or null when anything is off. */
const parseLevelStart = (value: unknown): string | null => {
  if (typeof value !== "string" || !WEEK_KEY_PATTERN.test(value)) {
    return null;
  }

  return value;
};

// Entries from before the start-over rule kept the start under `record`, so they read as none
const readFromStorage = (userId: string): string | null => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return null;
    }

    const parsed = JSON.parse(raw) as Partial<StoredLevelStart>;
    if (parsed.userId !== userId) {
      return null;
    }

    return parseLevelStart(parsed.levelStart);
  } catch {
    return null;
  }
};

const writeToStorage = (stored: StoredLevelStart) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
  } catch (e) {
    console.warn("⚠️ Couldn't save the level start locally:", e);
  }
};

// ---------------------------------------------------------------------------
// Singleton state — shared across all component instances
// ---------------------------------------------------------------------------

const _levelStart = ref<string | null>(null);

// True once Supabase has answered since sign-in or app start. A failed check (offline) doesn't count.
const _isConfirmed = ref(false);

let _userId: string | null = null;
let _checkingUserId: string | null = null;
let _watchersStarted = false;

export const useLevelStart = () => {
  const { supabase } = useSupabase();
  const userData = useSupabaseData();

  const remember = () => {
    if (!_userId || !_levelStart.value) {
      return;
    }

    writeToStorage({
      userId: _userId,
      levelStart: _levelStart.value,
    });
  };

  /**
   * Makes the phone agree with Supabase. A start saved there always wins, so a
   * reset in the database sticks; the phone's copy only fills in a save that failed.
   */
  const syncWithSupabase = async () => {
    const userId = _userId;
    if (!userId || _checkingUserId === userId) {
      return;
    }

    _checkingUserId = userId;

    try {
      // Fresh from the server: the signed-in user's metadata can be up to an hour old
      const { data, error } = await supabase.auth.getUser();
      if (error) {
        throw error;
      }

      // Signed out or switched user meanwhile
      if (_userId !== userId) {
        return;
      }

      const remote = parseLevelStart(data.user?.user_metadata?.levelStart);
      if (remote) {
        _levelStart.value = remote;
        remember();
        _isConfirmed.value = true;
        return;
      }

      // Supabase has none, so the phone's start (or a new one) is the start
      _isConfirmed.value = true;

      const levelStart = _levelStart.value;
      if (!levelStart) {
        return;
      }

      const { data: saved, error: saveError } = await supabase.auth.updateUser({
        data: {
          levelStart,
        },
      });
      if (saveError) {
        throw saveError;
      }

      // Keep the in-memory user in sync, as saveGoals does
      if (saved?.user && _userId === userId) {
        userData.currentUser.value = saved.user;
      }
    } catch (e) {
      // Tried again when the app comes back into view or online
      console.warn("⚠️ Couldn't check the level start against Supabase:", e);
    } finally {
      if (_checkingUserId === userId) {
        _checkingUserId = null;
      }
    }
  };

  /** Reads the start for a newly signed-in user, then checks it against Supabase. */
  const hydrate = (userId: string | undefined) => {
    _userId = userId ?? null;
    _levelStart.value = null;
    _isConfirmed.value = false;

    if (!userId) {
      return;
    }

    // The start from the last check, until this one is back
    _levelStart.value = readFromStorage(userId);

    void syncWithSupabase();
  };

  const syncWhenVisible = () => {
    if (document.visibilityState !== "visible") {
      return;
    }

    void syncWithSupabase();
  };

  /** The first time levels open: this week's Monday. */
  const createLevelStart = () => {
    if (_levelStart.value || !_userId) {
      return;
    }

    _levelStart.value = weekKeyOf(new Date());
    remember();

    void syncWithSupabase();
  };

  if (!_watchersStarted) {
    _watchersStarted = true;

    watch(() => userData.currentUser.value?.id as string | undefined, hydrate, { immediate: true });

    // An app left open for days still picks up a start changed in the database
    document.addEventListener("visibilitychange", syncWhenVisible);
    window.addEventListener("online", syncWhenVisible);

    // Only after Supabase said there is none, so a start saved on another device is never doubled
    const isReadyToCreate = computed(() => {
      return Boolean(userData.currentUser.value?.id) && _isConfirmed.value && _levelStart.value === null;
    });

    watch(
      isReadyToCreate,
      (isReady) => {
        if (isReady) {
          createLevelStart();
        }
      },
      { immediate: true },
    );
  }

  return {
    levelStart: computed(() => _levelStart.value),
    isLevelStartConfirmed: computed(() => _isConfirmed.value),
  };
};
