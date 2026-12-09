/* Saving & loading in the browser (localStorage).
   Uses the SAME keys and format as the original app, so budgets
   saved by the old version still load. */

import { STORAGE_KEYS } from "../config/defaults";
import type { Budget, Profile } from "../types";
import { createFreshBudget } from "./budget";

/* Small safe wrappers: storage can be blocked (e.g. private windows),
   so every read/write is wrapped in try/catch and the app still works. */
export function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStorage(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch (error) {
    console.warn("Could not save data.", error);
  }
}

/** Loads the saved budget for a profile, or a fresh one if nothing is saved */
export function loadBudget(profile: Profile): Budget {
  try {
    const saved = JSON.parse(readStorage(STORAGE_KEYS[profile]) as string);
    const budget = withDefaults(saved, profile);
    if (budget) return budget;
  } catch (error) {
    console.warn("Saved data could not be read, starting fresh.", error);
  }
  return createFreshBudget(profile);
}

/** Checks that saved data looks like a budget and fills in any missing
    settings (so newly added settings still get a default value).
    Returns null if it isn't a budget. Also used for cloud data. */
export function withDefaults(saved: unknown, profile: Profile = "user"): Budget | null {
  const data = saved as Budget | null;
  if (!data || !Array.isArray(data.transactions)) return null;
  const defaults = createFreshBudget(profile);
  return {
    ...defaults,
    ...data,
    settings: { ...defaults.settings, ...data.settings },
  };
}

/** true if the guest's own budget has anything in it worth keeping */
export function hasGuestData(): boolean {
  if (!readStorage(STORAGE_KEYS.user)) return false;
  const budget = loadBudget("user");
  return (
    budget.settings.userName !== "" ||
    budget.transactions.length > 0 ||
    budget.accounts.length > 0 ||
    budget.assets.length > 0 ||
    budget.incomeHistory.length > 0
  );
}

export function saveBudget(profile: Profile, budget: Budget): void {
  writeStorage(STORAGE_KEYS[profile], JSON.stringify(budget));
}
