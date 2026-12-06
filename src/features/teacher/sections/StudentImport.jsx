import { useState } from "react";
import { sb } from "@/lib/supabase";
import { GRADES } from "@/constants/grades";
import { ExcelReadError, exportExcel, exportWorkbook, readSheetRows } from "@/utils/excel";
import { MAX_ROWS, TEMPLATE_HELP, checkRows, templateRows } from "./importRows";

const BATCH = 100;
const GENDER_LABEL = { M: "👦", F: "👧" };
const sinhala = (messages) => messages.map((m) => m[0]).join(" · ");

// Register many children at once from an Excel or CSV sheet: check every row first,
// show what will happen, then save only the correct rows.
export default function StudentImport({ classes, students, onDone }) {
  const [open, setOpen] = useState(false);
  const [defaults, setDefaults] = useState({ class_code: classes[0]?.code || "", grade: 5 });
  const [sheet, setSheet] = useState(null); // { fileName, rows: raw sheet rows }
  const [busy, setBusy] = useState("");
  const [result, setResult] = useState(null); // { saved, failed: [{ row, reason }] }

  const checked = sheet ? checkRows(sheet.rows, { classes, existing: students, defaults }) : null;
  const good = checked?.rows.filter((r) => !r.errors.length) || [];
  const bad = checked?.rows.filter((r) => r.errors.length) || [];

  async function pickFile(e) {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow choosing the same file again after fixing it
    if (!file) return;
    setResult(null);
    setBusy("file එක කියවමින්…");
    try {
      setSheet({ fileName: file.name, rows: await readSheetRows(file) });
    } catch (err) {
      const reason = err instanceof ExcelReadError ? err.message : "";
      alert(
        reason === "xls"
          ? "පරණ .xls file කියවන්න බැහැ. Excel එකේ File → Save As → .xlsx විදිහට save කරලා තෝරන්න."
          : reason === "too big"
            ? "File එක ලොකු වැඩියි (5 MB උපරිමය)."
            : "මේ file එක කියවන්න බැහැ. .xlsx හෝ .csv file එකක් තෝරන්න.",
      );
    } finally {
      setBusy("");
    }
  }

  async function register() {
    if (!good.length || busy) return;
    const rows = good.map((r) => ({ class_code: r.class_code, number: r.number, name: r.name, grade: r.grade, gender: r.gender }));
    const failed = [];
    let saved = 0;
    for (let i = 0; i < rows.length; i += BATCH) {
      setBusy(`ලියාපදිංචි කරමින්… ${Math.min(i + BATCH, rows.length)} / ${rows.length}`);
      const part = rows.slice(i, i + BATCH);
      const { error } = await sb.from("students").insert(part);
      if (!error) {
        saved += part.length;
        continue;
      }
      // One bad row rejects the whole batch, so retry this batch one row at a time.
      for (const row of part) {
        const res = await sb.from("students").insert(row);
        if (res.error) failed.push({ row, reason: res.error.code === "23505" ? "අංකය දැනටමත් තියෙනවා" : "සුරැකීමට නොහැකි විය" });
        else saved++;
      }
    }
    setBusy("");
    setResult({ saved, failed });
    setSheet(null);
    onDone();
  }

  const downloadTemplate = () =>
    exportWorkbook(
      [
        ["Students", templateRows(defaults.class_code || "TC")],
        ["Instructions", TEMPLATE_HELP],
      ],
      "QuizMaster5_Students_Template",
    );

  const downloadProblems = () =>
    exportExcel(
      bad.map((r) => ({
        Class: r.class_code,
        No: r.number ?? "",
        Name: r.name,
        Grade: Number.isNaN(r.grade) ? "" : r.grade,
        Gender: r.gender === "M" || r.gender === "F" ? r.gender : "",
        "Excel row": r.line,
        Problem: r.errors.map((e) => e[1]).join(" · "),
      })),
      "Students_to_fix",
    );

  if (!open)
    return (
      <button className="y import-open" onClick={() => setOpen(true)}>
        📥 Excel එකෙන් ළමයි ගොඩක් එකවර ලියාපදිංචි කරන්න
      </button>
    );

  return (
    <div className="card import-card">
      <div className="import-head">
        <h2>📥 Excel එකෙන් එකවර ලියාපදිංචිය</h2>
        <button className="sm w" onClick={() => setOpen(false)} aria-label="වසන්න">
          ✕
        </button>
      </div>
      <ol className="import-steps">
        <li>
          Template එක download කරලා එක පේළියකට එක ළමයා බැගින් පුරවන්න. නම English වලින්, Gender එකට <b>M</b> (පිරිමි) හෝ{" "}
          <b>F</b> (ගැහැණු).{" "}
          <button className="sm w" onClick={downloadTemplate}>
            📄 Template එක
          </button>
        </li>
        <li>පුරවපු file එක (.xlsx / .csv) මෙතනින් තෝරන්න. Save වෙන්න කලින් හැම පේළියක්ම පරීක්ෂා කරලා පෙන්වනවා.</li>
        <li>හරි පේළි ටික එක click එකකින් ලියාපදිංචි කරන්න.</li>
      </ol>

      <div className="reg-grid t-form">
        <label>
          පන්තිය හිස් නම්
          <select value={defaults.class_code} onChange={(e) => setDefaults({ ...defaults, class_code: e.target.value })}>
            {classes.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code} — {c.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          ශ්‍රේණිය හිස් නම්
          <select value={defaults.grade} onChange={(e) => setDefaults({ ...defaults, grade: +e.target.value })}>
            {GRADES.map((g) => (
              <option key={g} value={g}>
                {g} වසර
              </option>
            ))}
          </select>
        </label>
      </div>

      <label className="import-file">
        <input type="file" accept=".xlsx,.csv" onChange={pickFile} disabled={Boolean(busy)} />
        <span>📂 Excel / CSV file එක තෝරන්න</span>
      </label>

      {busy && <p className="t-hint">⏳ {busy}</p>}

      {result && (
        <p className={result.failed.length ? "err" : "reg-ok"}>
          ✅ ළමයි {result.saved} දෙනෙක් ලියාපදිංචි කළා.
          {result.failed.length > 0 &&
            ` ${result.failed.length} දෙනෙක් අසාර්ථකයි: ` +
              result.failed.map((f) => `${f.row.class_code}${f.row.number} ${f.row.name} (${f.reason})`).join(", ")}
        </p>
      )}

      {checked && (
        <>
          <p className="import-summary">
            <b>{sheet.fileName}</b>: පේළි {checked.rows.length} · <span className="ok">✓ හරි {good.length}</span>
            {bad.length > 0 && <span className="bad"> · ✗ වැරදි {bad.length}</span>}
          </p>
          {checked.tooMany && <p className="err">එක පාරකට පේළි {MAX_ROWS}යි. ඉතුරු ටික වෙනම file එකකින් දාන්න.</p>}
          {!checked.rows.length && <p className="err">File එකේ ළමයි හමු වුණේ නැහැ. Template එකේ විදිහට column දාලා තියෙනවද බලන්න.</p>}

          <div className="import-table">
            <table>
              <thead>
                <tr>
                  <th>පේළිය</th>
                  <th>අංකය</th>
                  <th>නම</th>
                  <th>ශ්‍රේණිය</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {checked.rows.map((r) => (
                  <tr key={r.line} className={r.errors.length ? "bad" : r.warnings.length ? "warn-row" : ""}>
                    <td>{r.line}</td>
                    <td className="code">
                      {r.code || "–"}
                      {r.autoNumber && <small> auto</small>}
                    </td>
                    <td>
                      {r.name || "–"}
                      {(r.errors.length > 0 || r.warnings.length > 0) && (
                        <span className="import-note">{r.errors.length ? "✗ " + sinhala(r.errors) : "⚠ " + sinhala(r.warnings)}</span>
                      )}
                    </td>
                    <td>{Number.isNaN(r.grade) ? "–" : r.grade}</td>
                    <td>{r.errors.length ? "✗" : GENDER_LABEL[r.gender] || "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="t-actions">
            <button className="g" disabled={!good.length || Boolean(busy)} onClick={register}>
              ✅ ළමයි {good.length} දෙනා ලියාපදිංචි කරන්න
            </button>
            {bad.length > 0 && (
              <button className="w" onClick={downloadProblems}>
                ⬇️ වැරදි පේළි {bad.length} Excel එකට
              </button>
            )}
            <button className="w" onClick={() => setSheet(null)}>
              අවලංගු කරන්න
            </button>
          </div>
        </>
      )}
    </div>
  );
}
