/* =========================================================
   ACCOUNT POP-UP
   One pop-up with five screens ("views"):
     signIn · signUp · forgot · newPassword · account (signed in)
   It talks to Supabase Auth directly; AccountContext notices
   the sign-in and starts syncing.
   ========================================================= */

import { useEffect, useRef, useState, type FormEvent } from "react";
import { appAddress, supabase } from "../lib/supabase";
import { useAccount, type AccountView, type SyncStatus } from "../state/AccountContext";
import { CloudIcon } from "./AccountButton";

// Keep these the same as in Supabase (Authentication → Sign In / Providers → Email)
const MIN_PASSWORD_LENGTH = 8;
const PASSWORD_RULE = `At least ${MIN_PASSWORD_LENGTH} characters, with letters and digits`;

/** true if the password has at least one letter and one digit */
function hasLettersAndDigits(password: string): boolean {
  return /[a-zA-Z]/.test(password) && /[0-9]/.test(password);
}

const TITLES: Record<AccountView, string> = {
  signIn: "Sign in to sync",
  signUp: "Create an account",
  forgot: "Forgot your password?",
  newPassword: "Choose a new password",
  account: "Your account",
};

const STATUS_TEXT: Record<SyncStatus, string> = {
  off: "Not syncing",
  synced: "✓ All changes are saved to your account",
  saving: "Saving to your account…",
  offline: "Not synced yet: you seem to be offline. Your changes are safe in this browser and will be sent automatically.",
  conflict: "Waiting for you to pick which version to keep.",
};

export default function AccountDialog() {
  const account = useAccount();
  const dialogRef = useRef<HTMLDialogElement>(null);

  const [view, setView] = useState<AccountView>("signIn");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState(""); // good news / info
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false); // waiting for Supabase

  // Each time the pop-up opens: go to the asked-for screen, start clean
  useEffect(() => {
    const dialog = dialogRef.current!;
    if (account.dialog) {
      setView(account.dialog.view);
      setMessage(account.dialog.message ?? "");
      setError("");
      setPassword("");
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [account.dialog]);

  /** Switch screens inside the pop-up */
  function goTo(newView: AccountView) {
    setView(newView);
    setMessage("");
    setError("");
    setPassword("");
  }

  /** Runs a Supabase call with a "busy" state and friendly errors */
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await action();
    } catch (problem) {
      setError(friendlyError(problem));
    } finally {
      setBusy(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const auth = supabase!.auth;
    const cleanEmail = email.trim();

    if (view !== "newPassword" && !cleanEmail.includes("@")) {
      setError("Please enter your email address.");
      return;
    }
    const isNewPassword = view === "signUp" || view === "newPassword";
    if (isNewPassword && (password.length < MIN_PASSWORD_LENGTH || !hasLettersAndDigits(password))) {
      setError(`Please choose a password with ${PASSWORD_RULE.toLowerCase()}.`);
      return;
    }
    if (view === "signIn" && !password) {
      setError("Please enter your password.");
      return;
    }

    if (view === "signIn") {
      run(async () => {
        const { error } = await auth.signInWithPassword({ email: cleanEmail, password });
        if (error) throw error;
        goTo("account");
      });
    }

    if (view === "signUp") {
      run(async () => {
        const { data, error } = await auth.signUp({
          email: cleanEmail,
          password,
          // The confirmation email links back to this app
          options: { emailRedirectTo: appAddress },
        });
        if (error) throw error;
        // Supabase hides whether an email is already used: no identities = already signed up
        if (data.user && data.user.identities?.length === 0) {
          throw new Error("There's already an account with this email. Try signing in instead.");
        }
        if (data.session) {
          goTo("account"); // "Confirm email" is off in Supabase: signed in straight away
        } else {
          setPassword("");
          setMessage(`Check your email ✉️ We sent a link to ${cleanEmail}. Click it to finish creating your account.`);
        }
      });
    }

    if (view === "forgot") {
      run(async () => {
        const { error } = await auth.resetPasswordForEmail(cleanEmail, { redirectTo: appAddress });
        if (error) throw error;
        setMessage(`If there's an account for ${cleanEmail}, a reset link is on its way ✉️`);
      });
    }

    if (view === "newPassword") {
      run(async () => {
        const { error } = await auth.updateUser({ password });
        if (error) throw error;
        goTo("account");
        setMessage("Your password is changed ✨");
      });
    }
  }

  async function handleSignOut() {
    setBusy(true);
    const signedOut = await account.signOut();
    setBusy(false);
    if (signedOut) account.closeAccount();
  }

  const isForm = view !== "account";
  const passwordType = showPassword ? "text" : "password";

  return (
    <dialog
      className="modal account-modal"
      ref={dialogRef}
      aria-labelledby="accountTitle"
      onClose={account.closeAccount} // e.g. the Escape key
      onClick={(event) => {
        if (event.target === event.currentTarget) account.closeAccount(); // dark backdrop
      }}
    >
      <form className="modal-form" noValidate onSubmit={handleSubmit}>
        <div className="modal-header">
          <h2 id="accountTitle" className="account-title">
            <span className="account-title-cloud">
              <CloudIcon />
            </span>
            {TITLES[view]}
          </h2>
          <button type="button" className="icon-button" aria-label="Close" onClick={account.closeAccount}>
            ✕
          </button>
        </div>

        {/* ----- Short explanation at the top of each screen ----- */}
        {view === "signIn" && (
          <p className="account-intro">
            Keep your budget in sync between your devices. It's optional: the app works fully
            without an account.
          </p>
        )}
        {view === "signUp" && (
          <p className="account-intro">
            Free, and just an extra: your budget will be saved to your account and synced to
            every device you sign in on.
          </p>
        )}
        {view === "forgot" && (
          <p className="account-intro">Enter your email and we'll send you a link to choose a new one.</p>
        )}
        {view === "newPassword" && (
          <p className="account-intro">You're almost there. Type a new password for your account.</p>
        )}

        {/* ----- Fields ----- */}
        {isForm && (
          <div className="modal-fields">
            {view !== "newPassword" && (
              <label className="form-field" htmlFor="accountEmail">
                <span>Email</span>
                <input
                  className="input"
                  id="accountEmail"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </label>
            )}
            {view !== "forgot" && (
              <label className="form-field" htmlFor="accountPassword">
                <span>{view === "newPassword" ? "New password" : "Password"}</span>
                <input
                  className="input"
                  id="accountPassword"
                  type={passwordType}
                  autoComplete={view === "signIn" ? "current-password" : "new-password"}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
                {view !== "signIn" && <small>{PASSWORD_RULE}</small>}
              </label>
            )}
            {view !== "forgot" && (
              <label className="checkbox-field account-show-password">
                <input
                  type="checkbox"
                  checked={showPassword}
                  onChange={(event) => setShowPassword(event.target.checked)}
                />
                <span>Show password</span>
              </label>
            )}
          </div>
        )}

        {/* ----- Signed in ----- */}
        {view === "account" && (
          <div className="account-card">
            <p className="account-email">
              {account.email ? (
                <>
                  Signed in as <strong>{account.email}</strong>
                </>
              ) : (
                "Signing you in…"
              )}
            </p>
            <p className={`account-status is-${account.status}`}>{STATUS_TEXT[account.status]}</p>
            <p className="account-note">
              Signing out removes your budget from this browser. It stays safe in your account.
            </p>
          </div>
        )}

        <p className="account-message" role="status">
          {message}
        </p>
        <p className="form-error" role="alert">
          {error}
        </p>

        {/* ----- Buttons ----- */}
        <div className="modal-actions">
          {view === "account" ? (
            <>
              <button type="button" className="btn btn-danger" disabled={busy} onClick={handleSignOut}>
                Sign out
              </button>
              <span className="flex-1"></span>
              <button type="button" className="btn" disabled={!account.email} onClick={account.syncNow}>
                Sync now
              </button>
              <button type="button" className="btn btn-primary" onClick={account.closeAccount}>
                Done
              </button>
            </>
          ) : (
            <>
              <span className="flex-1"></span>
              <button type="button" className="btn" onClick={account.closeAccount}>
                {message ? "Close" : "Cancel"}
              </button>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                {busy ? "One moment…" : SUBMIT_LABELS[view]}
              </button>
            </>
          )}
        </div>

        {/* ----- Links to the other screens ----- */}
        {view === "signIn" && (
          <p className="account-links">
            <button type="button" className="link-button" onClick={() => goTo("forgot")}>
              Forgot password?
            </button>
            <span>
              New here?{" "}
              <button type="button" className="link-button" onClick={() => goTo("signUp")}>
                Create an account
              </button>
            </span>
          </p>
        )}
        {(view === "signUp" || view === "forgot") && (
          <p className="account-links">
            <button type="button" className="link-button" onClick={() => goTo("signIn")}>
              ← Back to sign in
            </button>
          </p>
        )}
      </form>
    </dialog>
  );
}

const SUBMIT_LABELS: Record<AccountView, string> = {
  signIn: "Sign in",
  signUp: "Create account",
  forgot: "Send reset link",
  newPassword: "Save password",
  account: "",
};

/** Turns Supabase's error into a friendly sentence */
function friendlyError(problem: unknown): string {
  const error = problem as { code?: string; message?: string; name?: string; status?: number };
  switch (error.code) {
    case "invalid_credentials":
      return "That email and password don't match. Try again?";
    case "email_not_confirmed":
      return "Please confirm your email first: click the link we sent you ✉️";
    case "user_already_exists":
    case "email_exists":
      return "There's already an account with this email. Try signing in instead.";
    case "weak_password":
      return error.message ?? "Please choose a stronger password.";
    case "same_password":
      return "That's already your password. Please pick a new one.";
    case "over_email_send_rate_limit":
      return "Too many emails were sent just now. Please wait a while and try again.";
    case "over_request_rate_limit":
      return "Too many tries. Please wait a minute and try again.";
    case "email_address_not_authorized":
      return "Sorry, this app can't send emails to that address yet.";
    case "email_address_invalid":
      return "That email address doesn't look right.";
  }
  // No connection (offline, server unreachable)
  if (error.name === "AuthRetryableFetchError" || error.status === 0 || error.message === "Failed to fetch") {
    return "Can't reach the server. Are you online?";
  }
  return error.message || "Something went wrong. Please try again.";
}
