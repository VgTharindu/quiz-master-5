import PdfButton from "@/components/PdfButton";
import { exportExcel } from "@/utils/excel";
import { formatDuration } from "@/utils/format";
import { TestResultSheet } from "../reports/sheets";
import CoinValue from "../reports/CoinValue";
import { coinsLoading, who } from "../reports/reportData";

export default function ResultsTab({ report }) {
  const { test, rows, totalMarks } = report;
  if (!rows.length) return <p>තවම කිසිවෙක් සහභාගී වී නැත.</p>;

  const download = () =>
    exportExcel(
      rows.map((r) => ({
        ස්ථානය: r.rank,
        අංකය: r.code,
        නම: r.name,
        ලකුණු: r.score,
        "මුළු ලකුණු": totalMarks,
        "%": r.pct,
        "මුළු කාලය (තත්පර)": Math.round(r.sec),
        "ප්‍රශ්නයකට සාමාන්‍ය (තත්පර)": Math.round(r.perQ),
        Coins: r.coins ?? "",
        "වෙනත් app වලට ගිය වාර": r.left,
      })),
      test.name,
    );

  return (
    <>
      <div className="t-actions">
        <PdfButton
          waiting={coinsLoading(report.rows) ? "Coins ගණන් කරමින්…" : ""}
          fileName={`Results_${test.name}`} render={() => <TestResultSheet report={report} />} />
        <button className="g" onClick={download}>
          📥 Excel
        </button>
      </div>
      <ol className="rank-list">
        {rows.map((r, i) => (
          <li key={i} className={"rank-row r" + r.rank}>
            <span className="rank-badge">{r.rank}</span>
            <span>
              <span className="rank-name">{who(r)}</span>
              <br />
              <span className="rank-meta">
                ⏱ {formatDuration(r.sec)} · ප්‍රශ්නයකට {formatDuration(r.perQ)}
              </span>
              <br />
              <CoinValue value={r.coins} />
              {r.left > 0 && <span className="left-flag"> · 🚪 වෙනත් app වලට {r.left} වතාවක්</span>}
            </span>
            <span className="rank-score">
              {r.score}/{totalMarks}
              <small>{r.pct}%</small>
            </span>
          </li>
        ))}
      </ol>
    </>
  );
}
