/* =========================================================
   BUDGET STATE
   ---------------------------------------------------------
   Holds the budget that is open right now and saves it to
   localStorage every time it changes.

   When signed in (see AccountContext), the "user" budget is the
   account's budget instead: it is handed to the account state,
   which keeps a local copy and syncs it to the cloud.

   Any component can use it:
     const { budget, updateBudget } = useBudget();

   updateBudget lets you change the budget as if it were a normal
   object. Behind the scenes it works on a copy, so React notices
   the change and redraws the page:
     updateBudget((draft) => { draft.settings.currency = "EUR"; });
   ========================================================= */

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { STORAGE_KEYS } from "../config/defaults";
import { createFreshBudget } from "../lib/budget";
import { loadBudget, readStorage, saveBudget, writeStorage } from "../lib/storage";
import type { Budget, Category, Profile } from "../types";
import { useAccount } from "./AccountContext";

interface BudgetContextValue {
  /** 'example', 'user', or null when the welcome page is showing */
  profile: Profile | null;
  /** The open budget (null on the welcome page) */
  budget: Budget | null;
  updateBudget: (change: (draft: Budget) => void) => void;
  setBudget: (budget: Budget) => void;
  enterProfile: (profile: Profile) => void;
  showWelcome: () => void;
}

const BudgetContext = createContext<BudgetContextValue | null>(null);

/** Which budget was open last time (so a refresh reopens it) */
function readLastProfile(): Profile | null {
  const last = readStorage(STORAGE_KEYS.activeProfile);
  return last === "example" || last === "user" ? last : null;
}

export function BudgetProvider({ children }: { children: ReactNode }) {
  const account = useAccount();

  /** Signed in → the account's budget. Guest → the one in starryBudget.user */
  function loadUserBudget(): Budget {
    return (account.ready && account.getAccountBudget()) || loadBudget("user");
  }

  const [profile, setProfile] = useState<Profile | null>(readLastProfile);
  const [budget, setBudget] = useState<Budget | null>(() => {
    if (profile === "user") return loadUserBudget();
    return profile ? loadBudget(profile) : null;
  });

  // Save whenever the budget changes
  useEffect(() => {
    if (!profile || !budget) return;
    if (profile === "user" && account.ready) account.saveAccountBudget(budget); // signed in
    else saveBudget(profile, budget); // guest (exactly as before)
  }, [profile, budget]);

  // The account's budget was swapped (signed in, newer data from another
  // device, or signed out): show the new one if "user" is open
  const lastRevision = useRef(account.revision);
  useEffect(() => {
    if (account.revision === lastRevision.current) return;
    lastRevision.current = account.revision;
    if (profile !== "user") return;
    if (account.ready) setBudget(account.getAccountBudget());
    else showWelcome(); // signed out: back to the welcome page as a guest
  }, [account.revision]);

  function updateBudget(change: (draft: Budget) => void) {
    setBudget((current) => {
      if (!current) return current;
      const draft = structuredClone(current);
      change(draft);
      return draft;
    });
  }

  /** Opens a budget. The example always starts fresh, so it looks the same every visit. */
  function enterProfile(newProfile: Profile) {
    writeStorage(STORAGE_KEYS.activeProfile, newProfile);
    setProfile(newProfile);
    setBudget(newProfile === "example" ? createFreshBudget("example") : loadUserBudget());
    window.location.hash = "home";
    window.scrollTo({ top: 0 });
  }

  /** Closes the budget and shows the welcome page */
  function showWelcome() {
    writeStorage(STORAGE_KEYS.activeProfile, null);
    setProfile(null);
    setBudget(null);
    window.scrollTo({ top: 0 });
  }

  return (
    <BudgetContext.Provider
      value={{ profile, budget, updateBudget, setBudget, enterProfile, showWelcome }}
    >
      {children}
    </BudgetContext.Provider>
  );
}

/** Use this inside any component to read or change the budget */
export function useBudget() {
  const value = useContext(BudgetContext);
  if (!value) throw new Error("useBudget must be used inside <BudgetProvider>");
  return value;
}

/** Same as useBudget, but for components that only show up while a budget is open */
export function useOpenBudget() {
  const value = useBudget();
  if (!value.budget || !value.profile) throw new Error("No budget is open");
  return {
    ...value,
    budget: value.budget,
    profile: value.profile,
    getCategory: (name: string): Category | undefined =>
      value.budget!.categories.find((category) => category.name === name),
  };
}
