import { useState } from "react";
import GradeSelect from "@/components/GradeSelect";
import MonthPicker, { currentMonth } from "@/components/MonthPicker";
import PdfButton from "@/components/PdfButton";
import { MONTHS } from "@/utils/format";
import { calcScore } from "@/utils/score";
import { exportExcel } from "@/utils/excel";
import { coinsLoading, coinsOf, fetchMonthTests, fetchTestsData, studentKey, who } from "./reports/reportData";
import { useCoinBoard } from "./reports/useCoinBoard";
import { MonthlyAverageSheet } from "./reports/sheets";
import CoinValue from "./reports/CoinValue";

// Average marks per student for a month and grade.
export default function MonthlyReport() {
  const [grade, setGrade] = useState(5);
  const [period, setPeriod] = useState(currentMonth);
  const [result, setResult] = useState(null); // { rows, grade, year, month }
  const [loading, setLoading] = useState(false);
  const coinMap = useCoinBoard(grade);

  async function load() {
    setLoading(true);
    try {
      await buildList();
    } catch {
      alert("දත්ත ලබාගත නොහැකි විය. Internet පරීක්ෂා කර නැවත උත්සාහ කරන්න.");
    } finally {
      setLoading(false);
    }
  }

  async function buildList() {
    const tests = await fetchMonthTests({ grade, ...period });
    if (!tests.length) return setResult({ rows: [], grade, ...period });
    const { questions, attempts } = await fetchTestsData(tests.map((t) => t.id));
    // Registered children are grouped by student id, older attempts by name.
    const byStudent = new Map();
    attempts.forEach((a) => {
      const k = studentKey(a);
      const s = byStudent.get(k) || { key: k, code: a.student_code || "", name: a.student.trim(), n: 0, sum: 0 };
      s.n++;
      s.sum += calcScore(a, questions);
      byStudent.set(k, s);
    });
    const rows = [...byStudent.values()]
      .map((s) => ({ key: s.key, code: s.code, name: s.name, attended: s.n, total: tests.length, avg: +(s.sum / s.n).toFixed(1) }))
      .sort((a, b) => b.avg - a.avg)
      .map((r, i) => ({ rank: i + 1, ...r }));
    setResult({ rows, grade, ...period });
  }

  const rows = result?.rows.map((r) => ({ ...r, coins: coinsOf(coinMap, r.key) })) || [];

  return (
    <div>
      <div className="card t-form">
        <label>
          පන්තිය
          <GradeSelect value={grade} onChange={setGrade} />
        </label>
        <label>
          මාසය
          <MonthPicker {...period} onChange={setPeriod} />
        </label>
        <button style={{ width: "100%" }} disabled={loading} onClick={load}>
          {loading ? "රැඳී සිටින්න…" : "ලැයිස්තුව ගන්න"}
        </button>
      </div>
      {result &&
        (!rows.length ? (
          <p>මෙම මාසයේ පරීක්ෂණ නැත.</p>
        ) : (
          <>
            <div className="t-actions">
              <PdfButton
                waiting={coinsLoading(rows) ? "Coins ගණන් කරමින්…" : ""}
                fileName={`Monthly_Grade${result.grade}_${result.year}-${String(result.month + 1).padStart(2, "0")}`}
                render={() => <MonthlyAverageSheet {...result} rows={rows} />}
              />
              <button
                className="g"
                onClick={() =>
                  exportExcel(
                    rows.map((r) => ({
                      ස්ථානය: r.rank,
                      අංකය: r.code,
                      නම: r.name,
                      "සහභාගී වූ පරීක්ෂණ": r.attended,
                      "මුළු පරීක්ෂණ": r.total,
                      "සාමාන්‍ය ලකුණු": r.avg,
                      Coins: r.coins ?? "",
                    })),
                    `${MONTHS[result.month]}_${result.year}_${result.grade}වසර`,
                  )
                }
              >
                📥 Excel
              </button>
            </div>
            <ol className="rank-list">
              {rows.map((r) => (
                <li key={r.key} className={"rank-row r" + r.rank}>
                  <span className="rank-badge">{r.rank}</span>
                  <span>
                    <span className="rank-name">{who(r)}</span>
                    <span className="rank-meta">
                      {" "}
                      · පරීක්ෂණ {r.attended}/{r.total}
                    </span>
                    <br />
                    <CoinValue value={r.coins} />
                  </span>
                  <span className="rank-score">
                    {r.avg}
                    <small>සාමාන්‍යය</small>
                  </span>
                </li>
              ))}
            </ol>
          </>
        ))}
    </div>
  );
}
