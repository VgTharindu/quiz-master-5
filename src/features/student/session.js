import { rpc } from "@/lib/rpc";
import { clearStudent } from "./studentStorage";

export const SESSION_EVENT = "qm:session-ended";
export const isSessionError = (res) => !!res.error && /\bsession\b/.test(res.error.message || "");

// A student call that sends the session token. If the server says the session is gone
// (expired or logged out by the teacher), the saved login is removed and StudentApp is told.
export async function studentRpc(me, name, params = {}, options) {
  const res = await rpc(name, { ...params, token: me.token }, options);
  if (isSessionError(res)) {
    clearStudent();
    window.dispatchEvent(new Event(SESSION_EVENT));
  }
  return res;
}

// Ends the session on the server too; the local login is removed even when offline.
// Cached history and coins go too, so the next child on a shared phone cannot see them.
// Unsaved answers ("pend_…") stay: they belong to a test, not to the login.
export function logoutStudent(me) {
  if (me?.token) rpc("session_logout", { token: me.token }, { retries: 1 });
  if (me?.code) {
    localStorage.removeItem("qm_tests_" + me.code);
    localStorage.removeItem("qm_coins_" + me.code);
  }
  clearStudent();
}
