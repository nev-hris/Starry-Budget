/* The starting point: puts <App /> into <div id="root"> in index.html */

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { AccountProvider } from "./state/AccountContext";
import { BudgetProvider } from "./state/BudgetContext";
import { FormProvider } from "./forms/FormContext";
import "./index.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {/* AccountProvider: optional sign-in + cloud sync (hidden without keys) */}
    <AccountProvider>
      <BudgetProvider>
        <FormProvider>
          <App />
        </FormProvider>
      </BudgetProvider>
    </AccountProvider>
  </StrictMode>,
);
