/* =========================================================
   ACCOUNT BUTTON (the little cloud in the top bar)
   Opens the account pop-up. A coloured dot shows the sync state.
   Hidden completely when accounts are switched off (no keys).
   ========================================================= */

import { useAccount, type SyncStatus } from "../state/AccountContext";

/** Text for the tooltip / screen readers */
const STATUS_LABELS: Record<SyncStatus, string> = {
  off: "Sign in to sync",
  synced: "Synced",
  saving: "Saving…",
  offline: "Not synced, will retry",
  conflict: "Needs your choice",
};

export default function AccountButton() {
  const account = useAccount();
  if (!account.enabled) return null;

  const status = account.signedIn ? account.status : "off";
  const label = STATUS_LABELS[status];
  // Problems also get a short word next to the cloud, not just a dot
  const showWord = status === "offline" || status === "conflict";

  return (
    <button
      type="button"
      className={`account-button is-${status}`}
      title={account.email ? `${account.email}: ${label}` : label}
      aria-label={`Account: ${label}`}
      onClick={() => account.openAccount()}
    >
      <CloudIcon />
      <span className="sync-dot" aria-hidden="true"></span>
      {showWord && <span className="account-button-word">Not synced</span>}
    </button>
  );
}

/** A fluffy cloud, drawn in the current text colour */
export function CloudIcon() {
  return (
    <svg className="cloud-icon" viewBox="0 0 32 24" aria-hidden="true">
      <path
        d="M9 21h15a6 6 0 0 0 .6-11.97A8 8 0 0 0 9.2 7.1 7 7 0 0 0 9 21Z"
        fill="currentColor"
      />
    </svg>
  );
}
