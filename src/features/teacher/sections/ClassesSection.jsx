import { useEffect, useState } from "react";
import { sb } from "@/lib/supabase";
import RetryMessage from "@/components/RetryMessage";

// Tuition classes. Each has a two-letter code (TC) that starts every child's access number (TC25).
export default function ClassesSection({ onGoStudents }) {
  const [classes, setClasses] = useState([]);
  const [counts, setCounts] = useState({}); // class code -> number of children
  const [status, setStatus] = useState("loading"); // loading | ok | error

  async function load() {
    const [c, s] = await Promise.all([
      sb.from("classes").select("*").order("code"),
      sb.from("students").select("class_code"),
    ]);
    if (c.error || s.error) return setStatus("error");
    const n = {};
    (s.data || []).forEach((r) => (n[r.class_code] = (n[r.class_code] || 0) + 1));
    setClasses(c.data || []);
    setCounts(n);
    setStatus("ok");
  }
  useEffect(() => {
    load();
  }, []);

  if (status === "loading") return <p>රැඳී සිටින්න…</p>;
  if (status === "error") return <RetryMessage onRetry={load} />;

  return (
    <>
      <h1 className="t-section-title">පන්ති</h1>
      <AddClass onAdded={load} first={!classes.length} />

      <h2>පන්ති ({classes.length})</h2>
      {!classes.length && <p className="t-hint">තවම පන්ති නැත.</p>}
      <ul className="reg-list">
        {classes.map((c) => (
          <ClassRow key={c.code} cls={c} count={counts[c.code] || 0} onChanged={load} />
        ))}
      </ul>
      {classes.length > 0 && (
        <button className="w class-next" onClick={onGoStudents}>
          👧 ළමයි ලියාපදිංචි කරන්න →
        </button>
      )}
    </>
  );
}

function AddClass({ onAdded, first }) {
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const valid = /^[A-Z]{2}$/.test(code) && name.trim();

  async function add(e) {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    const { error } = await sb.from("classes").insert({ code, name: name.trim().replace(/\s+/g, " ") });
    setBusy(false);
    if (error) return setError(error.code === "23505" ? `${code} පන්තිය දැනටමත් තියෙනවා.` : "පන්තිය එකතු කිරීමට නොහැකි විය.");
    setCode("");
    setName("");
    setError("");
    onAdded();
  }

  return (
    <form className="card t-form" onSubmit={add}>
      <h2 className="class-form-title">➕ අලුත් පන්තියක්</h2>
      {first && (
        <p className="t-hint">
          එක් එක් පන්තියට ඉංග්‍රීසි අකුරු 2ක කේතයක් දෙන්න. ළමයින්ගේ අංකය පටන් ගන්නේ ඒ කේතයෙන් (උදා: TC → TC25).
        </p>
      )}
      <div className="reg-grid">
        <label>
          කේතය (අකුරු 2)
          <input
            value={code}
            maxLength={2}
            placeholder="TC"
            autoCapitalize="characters"
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ""))}
          />
        </label>
        <label>
          පන්තියේ නම
          <input value={name} maxLength={60} placeholder="Testing class" onChange={(e) => setName(e.target.value)} />
        </label>
      </div>
      {error && <p className="err">{error}</p>}
      <button type="submit" className="g" style={{ width: "100%" }} disabled={!valid || busy}>
        {busy ? "එකතු කරමින්…" : "පන්තිය එකතු කරන්න"}
      </button>
    </form>
  );
}

// The code is fixed once children have numbers with it; only the name can be changed.
function ClassRow({ cls, count, onChanged }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(cls.name);

  async function save() {
    const clean = name.trim().replace(/\s+/g, " ");
    if (!clean) return;
    const { error } = await sb.from("classes").update({ name: clean }).eq("code", cls.code);
    if (error) return alert("නම වෙනස් කිරීමට නොහැකි විය.");
    setEditing(false);
    onChanged();
  }

  async function remove() {
    if (!confirm(`${cls.code} — ${cls.name} පන්තිය ඉවත් කරන්නද?`)) return;
    const { error } = await sb.from("classes").delete().eq("code", cls.code);
    if (error) return alert("ඉවත් කිරීමට නොහැකි විය.");
    onChanged();
  }

  return (
    <li className="card">
      <span className="reg-code">{cls.code}</span>
      {editing ? (
        <span className="reg-who class-edit">
          <input value={name} maxLength={60} autoFocus onChange={(e) => setName(e.target.value)} />
          <span className="class-edit-actions">
            <button className="sm g" onClick={save} disabled={!name.trim()}>
              💾 සුරකින්න
            </button>
            <button
              className="sm w"
              onClick={() => {
                setName(cls.name);
                setEditing(false);
              }}
            >
              අවලංගු
            </button>
          </span>
        </span>
      ) : (
        <>
          <span className="reg-who">
            <b>{cls.name}</b>
            <span className="t-hint">👧👦 ළමයි {count}</span>
          </span>
          <button className="sm w" onClick={() => setEditing(true)} aria-label={`${cls.name} නම වෙනස් කරන්න`}>
            ✏️
          </button>
          {/* A class with children cannot be removed, so their access numbers stay valid. */}
          <button
            className="sm r"
            onClick={remove}
            disabled={count > 0}
            title={count > 0 ? "ළමයි ඉන්න පන්තියක් ඉවත් කරන්න බැහැ" : ""}
            aria-label={`${cls.name} ඉවත් කරන්න`}
          >
            🗑️
          </button>
        </>
      )}
    </li>
  );
}
