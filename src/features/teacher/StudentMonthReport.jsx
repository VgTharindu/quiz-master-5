import { useEffect, useState } from "react";
import { rpc } from "@/lib/rpc";
import GradeSelect from "@/components/GradeSelect";
import MonthPicker, { currentMonth } from "@/components/MonthPicker";
import PdfButton from "@/components/PdfButton";
import { MONTHS, formatDuration } from "@/utils/format";
import {
  buildStudentMonth,
  computeCoinBoard,
  fetchMonthTests,
  fetchStudents,
  fetchTestsData,
  nameKey,
  who,
} from "./reports/reportData";
import { StudentGrowthChart, StudentMonthSheet, studentStats } from "./reports/sheets";
import CoinValue from "./reports/CoinValue";

export default function StudentMonthReport() {
  const [grade, setGrade] = useState(5);
  const [period, setPeriod] = useState(currentMonth);
  const [query, setQuery] = useState("");
  const [students, setStudents] = useState([]);
  const [report, setReport] = useState(null); // { data, coins, grade, year, month }
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetchStudents(grade).then(setStudents);
  }, [grade]);

  // The box accepts the list entry, the access code or the exact name. Anything else is
  // looked up as a name, as before registration (also works if the list could not load).
  const findStudent = () => {
    const q = query.trim().toLowerCase();
    if (!q) return null;
    const match = students.find((s) => [s.label, s.code, s.name].some((v) => v && v.toLowerCase() === q));
    return match || { key: nameKey(query), name: query.trim(), code: "" };
  };

  async function load() {
    const student = findStudent();
    if (!student) return alert("ළමයාගේ අංකය හෝ නම ලියන්න");
    setLoading(true);
    try {
      const tests = await fetchMonthTests({ grade, ...period });
      const { questions, attempts } = await fetchTestsData(tests.map((t) => t.id));
      const data = buildStudentMonth(student, tests, questions, attempts);
      const coinsRes = student.code ? await rpc("student_coins", { code: student.code }, { retries: 1 }) : { error: true };
      const coins = !coinsRes.error
        ? coinsRes.data
        : await computeCoinBoard(grade)
            .then((board) => board.get(student.key) ?? 0)
            .catch(() => null);
      setReport({ data, coins, grade, ...period });
    } catch {
      alert("දත්ත ලබාගත නොහැකි විය. නැවත උත්සාහ කරන්න.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <div className="card t-form">
        <label>
          පන්තිය
          <GradeSelect value={grade} onChange={setGrade} />
        </label>
        <label>
          ළමයා (අංකය හෝ නම)
          <input
            list="student-names"
            placeholder="TC25 හෝ නම"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <datalist id="student-names">
            {students.map((s) => (
              <option key={s.key} value={s.label} />
            ))}
          </datalist>
        </label>
        <label>
          මාසය
          <MonthPicker {...period} onChange={setPeriod} />
        </label>
        <button style={{ width: "100%" }} disabled={loading} onClick={load}>
          {loading ? "රැඳී සිටින්න…" : "වාර්තාව ගන්න"}
        </button>
      </div>
      {report && <StudentMonthView report={report} />}
    </>
  );
}

function StudentMonthView({ report }) {
  const { data, coins, grade, year, month } = report;
  if (!data.items.length) return <p>මෙම මාසයේ {grade} වසරට පරීක්ෂණ නැත.</p>;
  return (
    <>
      <div className="card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div>
          <b style={{ fontSize: 19 }}>{who({ name: data.displayName, code: data.code })}</b>
          <div className="t-hint">
            {year} {MONTHS[month]} · {grade} වසර
          </div>
        </div>
        <CoinValue value={coins} size={24} />
      </div>
      {!data.attended && <p className="warn">මෙම ළමයා මේ මාසයේ කිසිම පරීක්ෂණයකට සහභාගී වී නැත.</p>}
      <div className="stat-grid">
        {studentStats(data).map(([label, value]) => (
          <div key={label}>
            <b>{value}</b>
            <span>{label}</span>
          </div>
        ))}
      </div>
      <h2>ලකුණු වර්ධනය (%)</h2>
      <div className="chart-card">
        <StudentGrowthChart data={data} />
      </div>
      <div className="t-actions">
        <PdfButton
          fileName={`Student_${data.displayName}_${year}-${String(month + 1).padStart(2, "0")}`}
          render={() => <StudentMonthSheet grade={grade} year={year} month={month} data={data} coins={coins} />}
        />
      </div>
      <h2>පරීක්ෂණ අනුව ලකුණු</h2>
      {data.items.map((it) => (
        <div key={it.test.id} className={"card month-item" + (it.row ? "" : " absent")}>
          <b>{it.test.name}</b>
          <div className="t-hint">{new Date(it.test.start_at).toLocaleDateString("en-CA")}</div>
          {it.row ? (
            <div className="stat-grid" style={{ marginBottom: 0 }}>
              <div>
                <b>
                  {it.row.score}/{it.report.totalMarks}
                </b>
                <span>ලකුණු ({it.row.pct}%)</span>
              </div>
              <div>
                <b>
                  {it.row.rank}/{it.report.stats.count}
                </b>
                <span>ස්ථානය</span>
              </div>
              <div>
                <b>{formatDuration(it.row.sec)}</b>
                <span>ගතවූ කාලය</span>
              </div>
              <div>
                <b>{formatDuration(it.row.perQ)}</b>
                <span>ප්‍රශ්නයකට</span>
              </div>
            </div>
          ) : (
            <p className="t-hint" style={{ margin: 0 }}>
              සහභාගී වී නැත
            </p>
          )}
        </div>
      ))}
    </>
  );
}
