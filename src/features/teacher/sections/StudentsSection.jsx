import { useEffect, useMemo, useState } from "react";
import { sb } from "@/lib/supabase";
import GradeSelect from "@/components/GradeSelect";
import RetryMessage from "@/components/RetryMessage";
import StudentImport from "./StudentImport";

const EMPTY = { id: null, class_code: "", number: "", name: "", grade: 5, gender: "" };
const GENDERS = [
  ["M", "👦 පිරිමි ළමයා"],
  ["F", "👧 ගැහැණු ළමයා"],
];

// Students register once; each gets an access number (class code + number, e.g. TC25)
// that they type to log in. The database builds the code and keeps it unique.
export default function StudentsSection({ onGoClasses }) {
  const [classes, setClasses] = useState([]);
  const [students, setStudents] = useState([]);
  const [status, setStatus] = useState("loading"); // loading | ok | error
  const [filter, setFilter] = useState(""); // class code, "" = all
  const [search, setSearch] = useState("");
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null); // { ok, text }

  async function load() {
    const [c, s] = await Promise.all([
      sb.from("classes").select("*").order("code"),
      sb.from("students").select("*").order("class_code").order("number"),
    ]);
    if (c.error || s.error) return setStatus("error");
    setClasses(c.data || []);
    setStudents(s.data || []);
    setStatus("ok");
  }
  useEffect(() => {
    load();
  }, []);

  // Next free number in the chosen class, suggested when the class changes.
  const nextNumber = (code) =>
    1 + students.filter((s) => s.class_code === code).reduce((max, s) => Math.max(max, s.number), 0);
  const pickClass = (code) => setForm((f) => ({ ...f, class_code: code, number: f.id ? f.number : code ? nextNumber(code) : "" }));
  useEffect(() => {
    if (!form.class_code && classes.length) pickClass(filter || classes[0].code);
  }, [classes]);

  const preview = form.class_code && form.number ? `${form.class_code}${form.number}` : "";
  const ready = form.class_code && +form.number >= 1 && form.name.trim().length >= 2 && form.gender;

  async function save(e) {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setMessage(null);
    const row = {
      class_code: form.class_code,
      number: +form.number,
      name: form.name.trim().replace(/\s+/g, " "),
      grade: form.grade,
      gender: form.gender,
    };
    const { error } = form.id
      ? await sb.from("students").update(row).eq("id", form.id)
      : await sb.from("students").insert(row);
    setBusy(false);
    if (error) {
      return setMessage({
        ok: false,
        text: error.code === "23505" ? `${preview} අංකය දැනටමත් වෙනත් ළමයෙකුට දීලා තියෙනවා.` : "සුරැකීමට නොහැකි විය. නැවත උත්සාහ කරන්න.",
      });
    }
    setMessage({ ok: true, text: `${row.name} — ${preview} ${form.id ? "යාවත්කාලීන කළා" : "ලියාපදිංචි කළා"} ✓` });
    await load();
    setForm({ ...EMPTY, class_code: row.class_code, grade: row.grade, number: "" });
  }
  // After a save, suggest the next number again once the list has reloaded.
  // The check runs on the latest form, so a number the teacher typed meanwhile is kept.
  useEffect(() => {
    setForm((f) => (f.class_code && f.number === "" && !f.id ? { ...f, number: nextNumber(f.class_code) } : f));
  }, [students]);

  async function remove(s) {
    if (!confirm(`${s.access_code} — ${s.name} ඉවත් කරන්නද? ඔහුගේ/ඇයගේ පරණ ප්‍රතිඵල ඉතිහාසයේ ඉතිරි වෙනවා.`)) return;
    const { error } = await sb.from("students").delete().eq("id", s.id);
    if (error) return alert("ඉවත් කිරීමට නොහැකි විය.");
    if (form.id === s.id) setForm(EMPTY);
    load();
  }

  // Ends every login of this child, e.g. when a code was shared or a phone was lost.
  async function logoutPhones(s) {
    if (!confirm(`${s.access_code} — ${s.name} දැනට ඇතුල් වී ඇති සියලු phones වලින් ඉවත් කරන්නද? ළමයාට නැවත අංකය ලියා ඇතුල් විය හැක.`)) return;
    const { error } = await sb.from("student_sessions").delete().eq("student_id", s.id);
    alert(error ? "කළ නොහැකි විය. නැවත උත්සාහ කරන්න." : "ඉවත් කළා. ✓");
  }

  const edit = (s) => {
    setForm({ id: s.id, class_code: s.class_code, number: s.number, name: s.name, grade: s.grade, gender: s.gender });
    setMessage(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter(
      (s) => (!filter || s.class_code === filter) && (!q || s.name.toLowerCase().includes(q) || s.access_code.toLowerCase().includes(q)),
    );
  }, [students, filter, search]);

  if (status === "loading") return <p>රැඳී සිටින්න…</p>;
  if (status === "error") return <RetryMessage onRetry={load} />;

  return (
    <>
      <h1 className="t-section-title">ළමයි ලියාපදිංචිය</h1>

      {!classes.length && (
        <div className="card">
          <p>ළමයි ලියාපදිංචි කරන්න කලින් පන්තියක් එකතු කරන්න.</p>
          <button className="g" style={{ width: "100%" }} onClick={onGoClasses}>
            🏫 පන්ති page එකට යන්න
          </button>
        </div>
      )}

      {classes.length > 0 && <StudentImport classes={classes} students={students} onDone={load} />}

      {classes.length > 0 && (
        <form className="card t-form reg-form" onSubmit={save}>
          <h2>{form.id ? "✏️ ළමයාගේ විස්තර වෙනස් කරන්න" : "➕ අලුත් ළමයෙක් ලියාපදිංචි කරන්න"}</h2>
          <div className="reg-grid">
            <label>
              පන්තිය
              <select value={form.class_code} onChange={(e) => pickClass(e.target.value)}>
                {classes.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              අංකය
              <input
                type="number"
                min="1"
                max="9999"
                inputMode="numeric"
                value={form.number}
                onChange={(e) => setForm({ ...form, number: e.target.value })}
              />
            </label>
          </div>
          <label>
            ළමයාගේ නම
            <input
              value={form.name}
              maxLength={60}
              placeholder="සම්පූර්ණ නම"
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </label>
          <div className="reg-grid">
            <label>
              ශ්‍රේණිය
              <GradeSelect value={form.grade} onChange={(grade) => setForm({ ...form, grade })} />
            </label>
            <div>
              <span className="reg-label">ස්ත්‍රී / පුරුෂ භාවය</span>
              <div className="reg-gender" role="radiogroup">
                {GENDERS.map(([value, label]) => (
                  <button
                    type="button"
                    key={value}
                    role="radio"
                    aria-checked={form.gender === value}
                    className={form.gender === value ? "on" : ""}
                    onClick={() => setForm({ ...form, gender: value })}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>
          {preview && (
            <p className="reg-preview">
              ඇතුල් වීමේ අංකය: <b>{preview}</b>
            </p>
          )}
          {message && <p className={message.ok ? "reg-ok" : "err"}>{message.text}</p>}
          <div className="t-actions">
            <button type="submit" className="g" disabled={!ready || busy}>
              {busy ? "සුරකිමින්…" : form.id ? "💾 සුරකින්න" : "✅ ලියාපදිංචි කරන්න"}
            </button>
            {form.id && (
              <button type="button" className="w" onClick={() => setForm({ ...EMPTY, class_code: form.class_code })}>
                අවලංගු කරන්න
              </button>
            )}
          </div>
        </form>
      )}

      {classes.length > 0 && (
        <>
          <h2>ලියාපදිංචි ළමයි ({shown.length})</h2>
          <div className="t-filters">
            <select value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="">සියලු පන්ති</option>
              {classes.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} — {c.name}
                </option>
              ))}
            </select>
            <input placeholder="🔍 නම හෝ අංකය" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          {!shown.length && <p className="t-hint">තවම ළමයි නැත.</p>}
          <ul className="reg-list">
            {shown.map((s) => (
              <li key={s.id} className="card">
                <span className="reg-code">{s.access_code}</span>
                <span className="reg-who">
                  <b>{s.name}</b>
                  <span className="t-hint">
                    {s.gender === "F" ? "👧" : "👦"} {s.grade} වසර
                  </span>
                </span>
                <button className="sm w" onClick={() => edit(s)} aria-label={`${s.name} වෙනස් කරන්න`}>
                  ✏️
                </button>
                <button className="sm w" onClick={() => logoutPhones(s)} aria-label={`${s.name} phones වලින් ඉවත් කරන්න`} title="Phones වලින් logout">
                  📵
                </button>
                <button className="sm r" onClick={() => remove(s)} aria-label={`${s.name} ඉවත් කරන්න`}>
                  🗑️
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
