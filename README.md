# Starry Budget

A dreamy personal budgeting app for tracking spending, planning your months and watching your savings grow, in RSD, EUR or USD.

**Live demo:** https://nev-hris.github.io/Starry-Budget/

![Starry Budget screenshot](docs/starrybudget.webp)

## Features

- **Welcome page**: explore a ready-made example budget (three months of sample data) or start your own empty budget
- **Home**: net worth (with or without assets), accounts, assets and recent transactions
- **All Transactions**: search, date range, money in/out, category and future-transaction filters, with a table or cards view
- **Monthly Overview**: category breakdown with editable budgets, money in vs out, weekly spending, a top-8 donut chart, category groups and cumulative spend vs budget
- **Yearly Overview**: year-to-date net, gross and tax, spending by group, savings mix, top categories and months, and monthly averages
- **Income History**: one entry per year, with salary and hourly-wage charts and your age for each year
- **Currencies**: switch between RSD, EUR and USD at any time
- **Light and dark mode**, twinkling star background, animated illustrations and a sparkle cursor trail
- **Saves automatically** in your browser (localStorage), with no account needed
- **Optional accounts and cloud sync**: sign up with email and password to sync your budget between devices, with "forgot password" by email. Everything still works without an account (guest mode)
- **Responsive**: works on desktop, tablet and phone

## Built with

| Tool                                         | Version                |
| -------------------------------------------- | ---------------------- |
| [React](https://react.dev)                   | 19.3                   |
| [TypeScript](https://www.typescriptlang.org) | 7.0                    |
| [Vite](https://vite.dev)                     | 8.3                    |
| [Tailwind CSS](https://tailwindcss.com)      | 4.3                    |
| [Supabase](https://supabase.com)             | supabase-js 2.120      |
| [Adobe Creative Suite]                       | Photoshop, Illustrator |
| [Blender]                                    | 5.2                    |

## Run it locally

You need [Node.js](https://nodejs.org) (version 20.19 or newer).

```bash
# 1. Install the packages (only needed once)
npm install

# 2. Optional: turn on accounts (copy .env.example to .env, then fill it in)
cp .env.example .env

# 3. Start the development server
npm run dev
```

## Accounts and sync

You don't need an account. In **guest mode**, every feature works and your budget is saved in your browser.

If you'd like your budget on more than one device, create a free account with your email and password. It then syncs automatically:

- **Saves as you go:** changes reach the cloud a moment after you make them.
- **Works offline:** you can keep going without a connection. A small "Not synced" cloud appears, and your changes are sent once you're back online.
- **Never loses data:** when you first sign in, you choose whether to bring your guest budget along. If the account already has a budget, you choose which one to keep. The same goes for edits made on two devices at once.
- **Private:** each person can only see and change their own budget, which the database enforces with Row Level Security.
- **Leaves nothing behind:** signing out removes your budget from that browser, which matters on a shared computer.

Accounts are powered by [Supabase](https://supabase.com).

## Project structure

```
src/
├── config/defaults.ts   ← default data & settings (currencies, categories, example budget)
├── pages/               ← one file per page (Home, Transactions, Monthly, Yearly, Income)
├── components/          ← shared pieces (top bar, welcome screen, charts, theme button, account pop-ups…)
├── forms/               ← the pop-up form and every form that uses it
├── state/               ← the open budget (BudgetContext) + optional account & cloud sync (AccountContext)
├── hooks/               ← small helpers (money formatting, page from the URL)
├── lib/                 ← plain helper functions (dates, money, storage, supabase connection, cloud saving)
├── styles/              ← the design, split into small CSS files
├── types.ts             ← what the saved data looks like
├── App.tsx              ← puts the whole app together
└── main.tsx             ← starting point

supabase/schema.sql      ← the database table + privacy rules (paste into Supabase's SQL Editor)
.env.example             ← the Supabase keys the app needs (copy to .env)
```
