/**
 * The filter on Historikk: muscle groups, the search text and the sort order.
 * It's kept on the phone (localStorage, per user), so it still applies after a
 * look at a session and the next time the app opens, until the user changes it.
 * Same pattern as exerciseFilter.ts.
 */

/** Newest first: what History shows when nothing else is chosen. */
export const DEFAULT_HISTORY_SORT = "date";

const groupsKey = (userId: string) => `lift-history-groups:${userId}`;
const searchKey = (userId: string) => `lift-history-search:${userId}`;
const sortKey = (userId: string) => `lift-history-sort:${userId}`;

/** The saved groups that still exist (`known`); empty when there are none or storage can't be read. */
export const loadHistoryGroups = (userId: string, known: string[]): string[] => {
  try {
    const parsed = JSON.parse(localStorage.getItem(groupsKey(userId)) ?? "[]");
    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed.filter((name): name is string => typeof name === "string" && known.includes(name));
  } catch {
    return [];
  }
};

/** No groups removes the key, so nothing is left behind. */
export const saveHistoryGroups = (userId: string, groups: string[]): void => {
  try {
    if (groups.length > 0) {
      localStorage.setItem(groupsKey(userId), JSON.stringify(groups));
    } else {
      localStorage.removeItem(groupsKey(userId));
    }
  } catch {
    // Without storage the choice just isn't remembered.
  }
};

/** The search text as it was typed; empty when there's none or storage can't be read. */
export const loadHistorySearch = (userId: string): string => {
  try {
    return localStorage.getItem(searchKey(userId)) ?? "";
  } catch {
    return "";
  }
};

/** An empty search removes the key, so nothing is left behind. */
export const saveHistorySearch = (userId: string, search: string): void => {
  try {
    if (search) {
      localStorage.setItem(searchKey(userId), search);
    } else {
      localStorage.removeItem(searchKey(userId));
    }
  } catch {
    // Without storage the search just isn't remembered.
  }
};

/** The saved sort if it is still one of `known`; the default otherwise. */
export const loadHistorySort = (userId: string, known: string[]): string => {
  try {
    const saved = localStorage.getItem(sortKey(userId));
    if (saved && known.includes(saved)) {
      return saved;
    }

    return DEFAULT_HISTORY_SORT;
  } catch {
    return DEFAULT_HISTORY_SORT;
  }
};

/** The default sort removes the key, so nothing is left behind. */
export const saveHistorySort = (userId: string, sort: string): void => {
  try {
    if (sort !== DEFAULT_HISTORY_SORT) {
      localStorage.setItem(sortKey(userId), sort);
    } else {
      localStorage.removeItem(sortKey(userId));
    }
  } catch {
    // Without storage the sort just isn't remembered.
  }
};
