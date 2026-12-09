/* =========================================================
   "WHICH BUDGET?" POP-UP
   Shown when syncing could overwrite something, so the user
   decides instead of data being lost:
   - upload:   guest budget here, empty account → upload it?
   - pick:     guest budget here AND account has one → which?
   - conflict: another device saved while this one had changes
   It can't be closed with Escape: one of the buttons must be picked.
   ========================================================= */

import { useEffect, useRef } from "react";
import { useAccount, type ChoiceAnswer, type SyncChoice } from "../state/AccountContext";
import type { Budget } from "../types";

interface Props {
  choice: SyncChoice | null;
  onAnswer: (answer: ChoiceAnswer) => void;
  onSignOut: () => Promise<boolean>;
}

export default function SyncChoiceDialog({ choice, onAnswer, onSignOut }: Props) {
  const { getAccountBudget } = useAccount();
  const dialogRef = useRef<HTMLDialogElement>(null);

  // Open when there is a question, close when it's answered
  useEffect(() => {
    const dialog = dialogRef.current!;
    if (choice && !dialog.open) dialog.showModal();
    if (!choice && dialog.open) dialog.close();
  }, [choice]);

  /** Replacing what's in the cloud is the only risky answer: double-check */
  function replaceCloud() {
    if (window.confirm("This replaces the budget saved in your account. It can't be undone. Continue?")) {
      onAnswer("useThisBrowser");
    }
  }

  return (
    <dialog
      className="modal account-modal sync-choice"
      ref={dialogRef}
      aria-labelledby="syncChoiceTitle"
      onCancel={(event) => event.preventDefault()} // no closing with Escape
    >
      <div className="modal-form">
        {choice?.kind === "upload" && (
          <>
            <h2 id="syncChoiceTitle">Bring your budget along? ☁️</h2>
            <p className="account-intro">
              This browser has a budget you made as a guest. Your account is still empty. Upload
              it, so it syncs to your other devices?
            </p>
            <BudgetSummary title="This browser's budget" budget={choice.guest} />
            <div className="sync-choice-buttons">
              <button type="button" className="btn btn-primary" onClick={() => onAnswer("useThisBrowser")}>
                Yes, upload it
              </button>
              <button type="button" className="btn" onClick={() => onAnswer("startEmpty")}>
                No, start my account empty
              </button>
            </div>
            <p className="account-note">
              If you choose "No", the guest budget stays in this browser for when you're signed out.
            </p>
          </>
        )}

        {choice?.kind === "pick" && (
          <>
            <h2 id="syncChoiceTitle">Which budget should we keep?</h2>
            <p className="account-intro">
              Your account already has a budget, and this browser has one you made as a guest.
            </p>
            <div className="sync-choice-cards">
              <BudgetSummary title="Your account's budget" budget={choice.cloud.budget} />
              <BudgetSummary title="This browser's guest budget" budget={choice.guest} />
            </div>
            <div className="sync-choice-buttons">
              <button type="button" className="btn btn-primary" onClick={() => onAnswer("useCloud")}>
                Keep my account's budget
              </button>
              <button type="button" className="btn" onClick={replaceCloud}>
                Use this browser's budget instead
              </button>
            </div>
            <p className="account-note">
              Keeping your account's budget leaves the guest budget in this browser, untouched.
            </p>
          </>
        )}

        {choice?.kind === "conflict" && (
          <>
            <h2 id="syncChoiceTitle">Changed on another device</h2>
            <p className="account-intro">
              Your budget was saved from another device while this one had changes that weren't
              synced yet. Which version do you want to keep?
            </p>
            <div className="sync-choice-cards">
              <BudgetSummary title="The other device's version" budget={choice.cloud.budget} />
              <BudgetSummary title="This device's version" budget={getAccountBudget()} />
            </div>
            <div className="sync-choice-buttons">
              <button type="button" className="btn btn-primary" onClick={() => onAnswer("useCloud")}>
                Use the other device's
              </button>
              <button type="button" className="btn" onClick={replaceCloud}>
                Keep this device's
              </button>
            </div>
          </>
        )}

        {choice?.kind !== "conflict" && (
          <p className="account-links">
            <button type="button" className="link-button" onClick={() => void onSignOut()}>
              Decide later (sign out)
            </button>
          </p>
        )}
      </div>
    </dialog>
  );
}

/** A small card: name, and how many transactions, accounts… */
function BudgetSummary({ title, budget }: { title: string; budget: Budget | null }) {
  if (!budget) return null;
  const count = (number: number, word: string) => `${number} ${word}${number === 1 ? "" : "s"}`;

  return (
    <div className="budget-summary">
      <strong>{title}</strong>
      {budget.settings.userName && <span>Name: {budget.settings.userName}</span>}
      <span>
        {count(budget.transactions.length, "transaction")} · {count(budget.accounts.length, "account")}
        {budget.assets.length > 0 && ` · ${count(budget.assets.length, "asset")}`}
      </span>
    </div>
  );
}
