// Single source of truth for the localStorage key shared by App and StudentApp.
// me = { code: "TC25", name, grade, gender }
const KEY = "me";

export function loadStudent() {
  try {
    const me = JSON.parse(localStorage.getItem(KEY) || "null");
    return me?.code ? me : null; // older saved logins (name only) must sign in with a code
  } catch {
    return null;
  }
}
export const saveStudent = (me) => localStorage.setItem(KEY, JSON.stringify(me));
export const clearStudent = () => localStorage.removeItem(KEY);
