// Single source of truth for the localStorage key shared by App and StudentApp.
// me = { code: "TC25", name, grade, gender, token }
const KEY = "me";
export function loadStudent() {
  try {
    const me = JSON.parse(localStorage.getItem(KEY) || "null");
    // Logins saved before sessions existed have no token and must sign in again once.
    return me?.code && me?.token ? me : null;
  } catch {
    return null;
  }
}
export const saveStudent = (me) => localStorage.setItem(KEY, JSON.stringify(me));
export const clearStudent = () => localStorage.removeItem(KEY);
