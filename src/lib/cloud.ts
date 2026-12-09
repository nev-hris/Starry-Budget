/* =========================================================
   CLOUD SAVING (only when signed in)
   ---------------------------------------------------------
   Each user has ONE row in the "budgets" table:
     user_id | data (the whole budget as JSON) | version | updated_at
   "version" goes up by 1 on every save. A save only works if the
   version is still the one we last saw; otherwise another device
   saved in between, and we ask the user instead of overwriting it.

   This browser also keeps a local copy of the account's budget
   (starryBudget.account), so the app opens instantly and keeps
   working offline.
   ========================================================= */

import { STORAGE_KEYS } from "../config/defaults";
import type { Budget } from "../types";
import { readStorage, withDefaults, writeStorage } from "./storage";
import { supabase } from "./supabase";

/** What is saved in starryBudget.account */
export interface AccountCopy {
  userId: string;
  /** The cloud version this copy is based on (0 = not in the cloud yet) */
  version: number;
  /** true = has changes that haven't reached the cloud yet */
  unsynced: boolean;
  /** Same shape as a guest budget in starryBudget.user */
  budget: Budget;
}

/** A budget as it is in the cloud */
export interface CloudBudget {
  budget: Budget;
  version: number;
}

/** Thrown when another device saved first (the versions don't match) */
export class SyncConflictError extends Error {}

/* ---------- The local copy ---------- */

export function readAccountCopy(): AccountCopy | null {
  try {
    const copy = JSON.parse(readStorage(STORAGE_KEYS.account) as string);
    const budget = withDefaults(copy?.budget);
    if (copy && typeof copy.userId === "string" && budget) return { ...copy, budget };
  } catch {
    // Nothing saved (or unreadable): no local copy
  }
  return null;
}

/** Saves the local copy (null = delete it) */
export function writeAccountCopy(copy: AccountCopy | null): void {
  writeStorage(STORAGE_KEYS.account, copy ? JSON.stringify(copy) : null);
}

/* ---------- The cloud ---------- */

/** Loads the user's budget from the cloud (null if they don't have one yet).
    Throws if it can't (e.g. offline). */
export async function loadCloudBudget(userId: string): Promise<CloudBudget | null> {
  const { data, error } = await supabase!
    .from("budgets")
    .select("data, version")
    .eq("user_id", userId)
    .maybeSingle(); // 0 or 1 row
  if (error) throw error;
  if (!data) return null;
  const budget = withDefaults(data.data);
  return budget ? { budget, version: data.version } : null;
}

/** Saves the budget to the cloud and returns the new version.
    knownVersion = the version we last saw (0 = there is no row yet). */
export async function saveCloudBudget(
  userId: string,
  budget: Budget,
  knownVersion: number,
): Promise<number> {
  const updatedAt = new Date().toISOString();

  // No row yet: create it
  if (knownVersion === 0) {
    const { error } = await supabase!
      .from("budgets")
      .insert({ user_id: userId, data: budget, version: 1, updated_at: updatedAt });
    // 23505 = "already exists": another device created it first
    if (error?.code === "23505") throw new SyncConflictError();
    if (error) throw error;
    return 1;
  }

  // Update, but ONLY if nobody saved since we last looked
  const newVersion = knownVersion + 1;
  const { data, error } = await supabase!
    .from("budgets")
    .update({ data: budget, version: newVersion, updated_at: updatedAt })
    .eq("user_id", userId)
    .eq("version", knownVersion)
    .select("version");
  if (error) throw error;
  if (data.length === 0) throw new SyncConflictError(); // the version had changed
  return newVersion;
}
