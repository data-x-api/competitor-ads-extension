// Who is signed in: one object holds the requests sent with a key and what the service said of its account. An answer
// is written on the object it was asked with, so one that comes late lands on a login that is over, never on the next;
// and the account shown, the one that pays and the one an export is kept under are read from the same place.
import { Api, ApiError, type Account, type Link } from "./api.js";
import { forgetKey, keepKey } from "./store.js";

export interface Login {
  api: Api;
  // Absent until the service has said whose key it is.
  account?: Account;
}
let current: Login | undefined;
export const login = (): Login | undefined => current;

// Every signing in begun, cancelled or ended counts: what was asked before the last of them is dropped when it comes.
let turn = 0;
export function drop(): void {
  turn += 1;
  current?.api.close();
  current = undefined;
}

// With the key kept on this computer; whose it is is asked by `refresh`.
export const resume = (key: string): void => void (current = { api: new Api({ key }) });

// False: another signing in, a cancelling or a signing out came first, and nothing was kept.
export async function signIn(key: string): Promise<boolean> {
  const mine = (turn += 1);
  // A header takes no other text; the service would never see it.
  if (!/^[\x21-\x7e]+$/.test(key)) throw new ApiError({ code: "unauthorized" });
  const api = new Api({ key });
  const account = await api.account();
  if (mine !== turn) return false;
  current?.api.close();
  current = { api, account };
  await keepKey(key);
  return true;
}
export async function signOut(): Promise<void> {
  drop();
  await forgetKey();
}

// A link to approve on the site, then the key once it is approved; nothing where something else came first, and for
// the key also where the link ran out.
export async function askLink(api: Api): Promise<(Link & { until: number }) | undefined> {
  const mine = (turn += 1);
  const link = await api.startLink();
  return mine === turn ? { ...link, until: Date.now() + link.expires_in * 1_000 } : undefined;
}
export async function approved(link: Link & { until: number }, api: Api): Promise<string | undefined> {
  const mine = turn;
  while (Date.now() < link.until) {
    await api.sleep(link.interval * 1_000);
    if (mine !== turn) return undefined;
    try {
      const key = await api.linked(link.device_code);
      if (mine !== turn || key) return mine === turn ? key! : undefined;
    } catch (error) {
      if (!(error instanceof ApiError) || error.code !== "network") return undefined;
    }
  }
  return undefined;
}

// The account as it stands now. Throws only where the key is no longer good.
export async function refresh(of: Login): Promise<void> {
  try {
    of.account = await of.api.account();
  } catch (error) {
    if (error instanceof ApiError && error.code === "unauthorized") throw error;
  }
}
