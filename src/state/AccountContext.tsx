/* =========================================================
   ACCOUNT STATE (optional accounts + cloud sync)
   ---------------------------------------------------------
   Knows who is signed in and keeps their budget in sync:

   - Guest (not signed in): does nothing. The app works exactly
     as before with starryBudget.user.
   - Signed in: the "user" budget is the ACCOUNT's budget. It lives
     in starryBudget.account (a local copy, so the app is fast and
     works offline) and is saved to the cloud a moment after each
     change (see SYNC_DELAY_MS).
   - First sign-in on a browser that has guest data: asks what to
     do (SyncChoiceDialog), so nothing is overwritten silently.
   - Save fails (offline): marks the copy "unsynced", shows "Not
     synced" and tries again later.
   - Sign out: removes the account's copy from this browser.

   Any component can use it:  const account = useAccount();

   Tip: the async functions below only read the "...Ref" values
   (refs always hold the latest value), never state, so they still
   work when they finish later than the render that started them.
   ========================================================= */

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import AccountDialog from "../components/AccountDialog";
import SyncChoiceDialog from "../components/SyncChoiceDialog";
import { STORAGE_KEYS, SYNC_DELAY_MS, SYNC_RETRY_MS } from "../config/defaults";
import { createFreshBudget } from "../lib/budget";
import {
  loadCloudBudget,
  readAccountCopy,
  saveCloudBudget,
  SyncConflictError,
  writeAccountCopy,
  type AccountCopy,
  type CloudBudget,
} from "../lib/cloud";
import { hasGuestData, loadBudget, writeStorage } from "../lib/storage";
import { accountsEnabled, emailLinkError, emailLinkType, supabase } from "../lib/supabase";
import type { Budget } from "../types";

/** What the little cloud shows */
export type SyncStatus =
  | "off" // guest, nothing to sync
  | "synced" // all changes are in the cloud
  | "saving" // a save is waiting or on its way
  | "offline" // a save failed; will retry
  | "conflict"; // waiting for the user to pick a version

/** The question asked by SyncChoiceDialog */
export type SyncChoice =
  | { kind: "upload"; guest: Budget } // guest data here, empty account
  | { kind: "pick"; guest: Budget; cloud: CloudBudget } // both have data
  | { kind: "conflict"; cloud: CloudBudget }; // another device saved meanwhile

/** The possible answers */
export type ChoiceAnswer = "useThisBrowser" | "useCloud" | "startEmpty";

/** Which screen of the account pop-up is open */
export type AccountView = "signIn" | "signUp" | "forgot" | "newPassword" | "account";

interface AccountContextValue {
  /** false when the Supabase keys are missing: hide all account features */
  enabled: boolean;
  /** true when someone is signed in (or was, and Supabase is still checking) */
  signedIn: boolean;
  /** The signed-in user's email (null = guest) */
  email: string | null;
  /** true once the account's budget is ready in this browser */
  ready: boolean;
  status: SyncStatus;
  /** Goes up whenever the account's budget is swapped from outside
      (sign in, newer data from another device, sign out) */
  revision: number;
  /** The account's budget (when ready) */
  getAccountBudget: () => Budget | null;
  /** Called by BudgetContext after every change while signed in */
  saveAccountBudget: (budget: Budget) => void;
  syncNow: () => void;
  signOut: () => Promise<boolean>;
  /** The account pop-up */
  dialog: { view: AccountView; message?: string } | null;
  openAccount: (view?: AccountView, message?: string) => void;
  closeAccount: () => void;
}

const AccountContext = createContext<AccountContextValue | null>(null);

export function AccountProvider({ children }: { children: ReactNode }) {
  // Start from the local copy, so a signed-in user sees their budget
  // straight away (Supabase confirms the login a moment later)
  const [firstCopy] = useState(() => (accountsEnabled ? readAccountCopy() : null));
  const copyRef = useRef<AccountCopy | null>(firstCopy);

  const [userId, setUserId] = useState<string | null>(firstCopy?.userId ?? null);
  const [email, setEmail] = useState<string | null>(null);
  const [authChecked, setAuthChecked] = useState(false); // Supabase has told us who is signed in
  const [ready, setReady] = useState(firstCopy !== null);
  const [revision, setRevision] = useState(0);
  const [status, setStatusState] = useState<SyncStatus>(
    firstCopy ? (firstCopy.unsynced ? "saving" : "synced") : "off",
  );
  const [choice, setChoiceState] = useState<SyncChoice | null>(null);
  const [dialog, setDialog] = useState<AccountContextValue["dialog"]>(null);

  // Latest values for the async functions (see the tip at the top)
  const userIdRef = useRef(userId);
  const statusRef = useRef(status);
  const choiceRef = useRef(choice);
  const saveTimer = useRef<number | undefined>(undefined);
  const isSaving = useRef(false);
  const isStarting = useRef(false);

  function setStatus(newStatus: SyncStatus) {
    statusRef.current = newStatus;
    setStatusState(newStatus);
  }

  function setChoice(newChoice: SyncChoice | null) {
    choiceRef.current = newChoice;
    setChoiceState(newChoice);
  }

  /** Replaces the local copy (in memory AND in localStorage) */
  function replaceCopy(copy: AccountCopy | null) {
    copyRef.current = copy;
    writeAccountCopy(copy);
  }

  /** Makes `copy` the budget everyone sees, then syncs it */
  function showCopy(copy: AccountCopy) {
    replaceCopy(copy);
    setReady(true);
    setRevision((count) => count + 1); // tells BudgetContext to reload
    if (copy.unsynced) saveSoon(0);
    else setStatus("synced");
  }

  /* ---------- Listen to Supabase: who is signed in? ---------- */
  useEffect(() => {
    if (!supabase) return;

    // An email link that didn't work (e.g. expired): explain, and tidy the address
    if (emailLinkError) {
      setDialog({
        view: "signIn",
        message: `That email link didn't work (${emailLinkError}). It may have expired or been used already, so please ask for a new one.`,
      });
      history.replaceState(null, "", window.location.pathname + "#home");
    }

    let welcomed = false;
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      userIdRef.current = session?.user.id ?? null;
      setUserId(session?.user.id ?? null);
      setEmail(session?.user.email ?? null);
      setAuthChecked(true);

      // Opened from the "reset password" email: ask for a new password
      if (event === "PASSWORD_RECOVERY") setDialog({ view: "newPassword" });

      // Opened from the "confirm your email" link: say hello
      if (session && emailLinkType === "signup" && !welcomed) {
        welcomed = true;
        setDialog({ view: "account", message: "Your email is confirmed. Welcome aboard! ✨" });
      }
    });
    return () => data.subscription.unsubscribe();
  }, []);

  /* ---------- React to signing in / out ---------- */
  useEffect(() => {
    if (!authChecked) return;
    const copy = copyRef.current;

    if (userId && copy?.userId === userId) {
      // Already set up in this browser: just check for newer cloud data
      setReady(true);
      syncWithCloud();
    } else if (userId) {
      startAccount(userId); // first sign-in in this browser
    } else if (copy) {
      // The login ended without "Sign out" (e.g. it expired). Hide the
      // account's budget, but keep the copy so unsynced changes aren't
      // lost; it comes back when the same person signs in again.
      setReady(false);
      setStatus("off");
      setRevision((count) => count + 1);
    }
  }, [userId, authChecked]);

  /* ---------- Try again later: every 30 s while offline, when the
     browser is back online, and when you return to the tab ---------- */
  useEffect(() => {
    if (!userId) return;
    function tryAgain() {
      if (document.visibilityState === "visible") syncWithCloud();
    }
    window.addEventListener("online", tryAgain);
    window.addEventListener("focus", tryAgain);
    document.addEventListener("visibilitychange", tryAgain);
    return () => {
      window.removeEventListener("online", tryAgain);
      window.removeEventListener("focus", tryAgain);
      document.removeEventListener("visibilitychange", tryAgain);
    };
  }, [userId]);

  useEffect(() => {
    if (status !== "offline") return;
    const timer = window.setInterval(() => syncWithCloud(), SYNC_RETRY_MS);
    return () => window.clearInterval(timer);
  }, [status]);

  /* ---------- First sign-in in this browser ---------- */
  async function startAccount(id: string) {
    if (isStarting.current) return;
    isStarting.current = true;

    // A copy that belongs to someone else (shouldn't happen): remove it
    if (copyRef.current && copyRef.current.userId !== id) replaceCopy(null);

    setStatus("saving");
    let cloud: CloudBudget | null;
    try {
      cloud = await loadCloudBudget(id);
    } catch (error) {
      console.warn("Could not load the account's budget.", error);
      setStatus("offline"); // syncWithCloud will call startAccount again
      isStarting.current = false;
      return;
    }
    isStarting.current = false;
    if (userIdRef.current !== id) return; // signed out in the meantime

    const guest = hasGuestData() ? loadBudget("user") : null;

    if (guest && cloud) setChoice({ kind: "pick", guest, cloud });
    else if (guest) setChoice({ kind: "upload", guest });
    else if (cloud) showCopy({ userId: id, version: cloud.version, unsynced: false, budget: cloud.budget });
    else showCopy({ userId: id, version: 0, unsynced: true, budget: createFreshBudget("user") });
  }

  /** The user answered SyncChoiceDialog */
  function answerChoice(answer: ChoiceAnswer) {
    const current = choiceRef.current;
    const id = userIdRef.current;
    if (!current || !id) return;
    setChoice(null);

    // The account's version in the cloud (0 = none yet)
    const cloudVersion = current.kind === "upload" ? 0 : current.cloud.version;

    if (answer === "useCloud" && current.kind !== "upload") {
      showCopy({ userId: id, version: cloudVersion, unsynced: false, budget: current.cloud.budget });
    } else if (answer === "startEmpty") {
      showCopy({ userId: id, version: cloudVersion, unsynced: true, budget: createFreshBudget("user") });
    } else if (current.kind === "conflict") {
      // Keep this browser's budget: save it over the other device's
      showCopy({ ...copyRef.current!, version: cloudVersion, unsynced: true });
    } else {
      // Move the guest budget into the account. It is removed from the
      // guest slot, so it now belongs to the account only.
      showCopy({ userId: id, version: cloudVersion, unsynced: true, budget: current.guest });
      writeStorage(STORAGE_KEYS.user, null);
    }
  }

  /* ---------- Saving to the cloud ---------- */

  /** Called after every change: update the copy, save a bit later */
  function saveAccountBudget(budget: Budget) {
    const copy = copyRef.current;
    if (!copy || copy.budget === budget) return;
    if (JSON.stringify(copy.budget) === JSON.stringify(budget)) return; // nothing changed
    replaceCopy({ ...copy, budget, unsynced: true });
    if (statusRef.current !== "offline") setStatus("saving");
    saveSoon(SYNC_DELAY_MS);
  }

  /** Waits `delay` ms (restarting the wait on every change), then saves */
  function saveSoon(delay: number) {
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(saveNow, delay);
  }

  async function saveNow() {
    window.clearTimeout(saveTimer.current);
    const copy = copyRef.current;
    if (!copy || !copy.unsynced || choiceRef.current) return;
    if (isSaving.current) return saveSoon(SYNC_DELAY_MS); // one save at a time
    isSaving.current = true;
    if (statusRef.current !== "offline") setStatus("saving");

    const sentBudget = copy.budget;
    try {
      const version = await saveCloudBudget(copy.userId, sentBudget, copy.version);
      const latest = copyRef.current;
      if (latest && latest.userId === copy.userId) {
        // Still unsynced if you changed something while it was saving
        replaceCopy({ ...latest, version, unsynced: latest.budget !== sentBudget });
      }
      if (copyRef.current?.unsynced) saveSoon(SYNC_DELAY_MS);
      else setStatus("synced");
    } catch (error) {
      if (error instanceof SyncConflictError) {
        await handleConflict(copy.userId);
      } else {
        console.warn("Could not save to the cloud. Will try again.", error);
        setStatus("offline");
      }
    } finally {
      isSaving.current = false;
    }
  }

  /** Another device saved first: ask which version to keep */
  async function handleConflict(id: string) {
    try {
      const cloud = await loadCloudBudget(id);
      if (!cloud) {
        // The cloud row is gone: just create it again
        replaceCopy({ ...copyRef.current!, version: 0 });
        saveSoon(0);
        return;
      }
      setStatus("conflict");
      setChoice({ kind: "conflict", cloud });
    } catch {
      setStatus("offline");
    }
  }

  /** Sends unsynced changes, or picks up newer data from another device */
  async function syncWithCloud() {
    const id = userIdRef.current;
    if (!id || choiceRef.current) return;
    const copy = copyRef.current;

    if (!copy || copy.userId !== id) return startAccount(id); // first sign-in failed earlier
    if (copy.unsynced) return saveNow();

    try {
      const cloud = await loadCloudBudget(id);
      const latest = copyRef.current;
      if (!latest || latest.unsynced || latest.userId !== id) return; // changed meanwhile
      if (!cloud) {
        replaceCopy({ ...latest, version: 0, unsynced: true });
        return saveNow();
      }
      if (cloud.version !== latest.version) {
        showCopy({ userId: id, version: cloud.version, unsynced: false, budget: cloud.budget });
      }
      setStatus("synced");
    } catch {
      setStatus("offline");
    }
  }

  /* ---------- Signing out ---------- */
  async function signOut(): Promise<boolean> {
    if (
      copyRef.current?.unsynced &&
      !window.confirm(
        "Some changes haven't reached the cloud yet (you may be offline). " +
          "If you sign out now, they will be lost. Sign out anyway?",
      )
    ) {
      return false;
    }

    // Remove the account's data from this browser, back to guest mode
    window.clearTimeout(saveTimer.current);
    replaceCopy(null);
    setChoice(null);
    setReady(false);
    setStatus("off");
    setRevision((count) => count + 1);
    userIdRef.current = null;
    setUserId(null);
    setEmail(null);

    // "local" = sign out only this browser, not your other devices
    try {
      await supabase?.auth.signOut({ scope: "local" });
    } catch (error) {
      console.warn("Sign out problem (you are signed out in this browser anyway).", error);
    }
    return true;
  }

  const value: AccountContextValue = {
    enabled: accountsEnabled,
    signedIn: userId !== null,
    email,
    ready: ready && userId !== null,
    status,
    revision,
    getAccountBudget: () => copyRef.current?.budget ?? null,
    saveAccountBudget,
    syncNow: () => void syncWithCloud(),
    signOut,
    dialog,
    openAccount: (view, message) =>
      setDialog({ view: view ?? (userId ? "account" : "signIn"), message }),
    closeAccount: () => setDialog(null),
  };

  return (
    <AccountContext.Provider value={value}>
      {children}
      {accountsEnabled && (
        <>
          <AccountDialog />
          <SyncChoiceDialog choice={choice} onAnswer={answerChoice} onSignOut={signOut} />
        </>
      )}
    </AccountContext.Provider>
  );
}

/** Use this inside any component to read the account state */
export function useAccount() {
  const value = useContext(AccountContext);
  if (!value) throw new Error("useAccount must be used inside <AccountProvider>");
  return value;
}
