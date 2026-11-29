import type { components } from "@shopilot/api-types";

type Me = components["schemas"]["Me"];

/**
 * In-memory accounts and session for MSW, standing in for the backend until SHP-004.
 * The session survives page reloads through localStorage (browser only).
 */

/** Test account for local development with NEXT_PUBLIC_API_MOCKING=enabled (not a real user). */
export const MOCK_OWNER = { email: "chu.shop@shopilot.test", password: "matkhau123" } as const;

const STORAGE_KEY = "shopilot.mock-session";

function ownerMe(email: string, id: string): Me {
  return {
    user: { id, email, role: "owner" },
    workspace: {
      id: `${id}-ws`,
      name: email.split("@")[0] ?? email,
      isTemporary: false,
      expiresAt: null,
      isEmpty: false,
    },
  };
}

/** The "Dùng thử ngay" demo user (contracts/openapi.yaml → Me). */
export const demoMe: Me = {
  user: { id: "00000000-0000-4000-8000-000000000001", email: null, role: "demo" },
  workspace: {
    id: "00000000-0000-4000-8000-000000000002",
    name: "Shop mẫu",
    isTemporary: true,
    expiresAt: "2026-12-06T09:00:00+07:00",
    isEmpty: false,
  },
};

type Account = { password: string; me: Me };

const accounts = new Map<string, Account>();
let session: Me | null = null;
let nextId = 100;

function storage(): Storage | null {
  return typeof window === "undefined" ? null : window.localStorage;
}

function seedAccounts(): void {
  accounts.clear();
  accounts.set(MOCK_OWNER.email, {
    password: MOCK_OWNER.password,
    me: ownerMe(MOCK_OWNER.email, "00000000-0000-4000-8000-000000000010"),
  });
}

/** Back to the initial state: only the test account, signed out (used by tests). */
export function resetMockSession(): void {
  seedAccounts();
  session = null;
  storage()?.removeItem(STORAGE_KEY);
}

// Initial state: keep a session saved by a previous page load.
seedAccounts();
try {
  const saved = storage()?.getItem(STORAGE_KEY);
  session = saved ? (JSON.parse(saved) as Me) : null;
} catch {
  session = null;
}

export function currentSession(): Me | null {
  return session;
}

export function startSession(me: Me): Me {
  session = me;
  storage()?.setItem(STORAGE_KEY, JSON.stringify(me));
  return me;
}

export function endSession(): void {
  session = null;
  storage()?.removeItem(STORAGE_KEY);
}

export function findAccount(email: string): Account | undefined {
  return accounts.get(email.trim().toLowerCase());
}

export function createAccount(email: string, password: string): Me {
  const normalized = email.trim().toLowerCase();
  const me = ownerMe(normalized, `00000000-0000-4000-8000-${String(nextId++).padStart(12, "0")}`);
  me.workspace.isEmpty = true;
  accounts.set(normalized, { password, me });
  return me;
}
