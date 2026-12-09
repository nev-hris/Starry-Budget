/* =========================================================
   SUPABASE CONNECTION (only used for optional accounts)
   ---------------------------------------------------------
   The two values come from the .env file (locally) or from
   GitHub secrets (when GitHub builds the live site).
   If either one is missing, `supabase` is null: every account
   feature hides itself and the app runs in guest mode.
   ========================================================= */

import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

/** true when the keys are set, so accounts can be used */
export const accountsEnabled = Boolean(url && publishableKey);

/* Email links (confirm / reset password) bring people back with extra
   info after the #, e.g. "#access_token=…&type=signup" or
   "#error_description=Email+link+is+invalid…".
   Read it now, before Supabase reads and removes it. */
const linkParams = new URLSearchParams(window.location.hash.slice(1));
/** "signup", "recovery"… when the page was opened from an email link */
export const emailLinkType = linkParams.get("type");
/** A problem with the email link (e.g. it expired), or null */
export const emailLinkError = linkParams.get("error_description");

export const supabase = accountsEnabled ? createClient(url, publishableKey) : null;

/** Where email links should send people back to: this same app.
    Locally:  http://localhost:5173/Starry-Budget/
    Live:     https://nev-hris.github.io/Starry-Budget/ */
export const appAddress = window.location.origin + import.meta.env.BASE_URL;
