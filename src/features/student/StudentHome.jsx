import { useEffect, useRef, useState } from "react";
import { isNetworkError, rpc } from "@/lib/rpc";
import { deviceKey } from "@/lib/deviceKey";
import { useTicker } from "@/hooks/useTicker";
import StudentTestCard from "./StudentTestCard";
import StudentHeader from "./ui/StudentHeader";
import { CheerBanner } from "./ui/Decor";
import { PetsMeadow, ReadingOwl } from "./ui/illustrations";
import Art from "./ui/Art";
import { CalendarCheckIcon, CheckBadge, TrophyIcon } from "./ui/icons";
import { useCoinTotal } from "@/features/coins/useCoins";
import { isSessionError, studentRpc } from "./session";

const TABS = [
  ["දැන් සහ ඉදිරි පරීක්ෂණ", <TrophyIcon size={34} />],
  ["පසුගිය පරීක්ෂණ", <CalendarCheckIcon size={34} />],
];

export default function StudentHome({ me, go, change, exit }) {
  // Stale-while-revalidate: show the last cached list immediately, then refresh in the background.
  const [cached] = useState(() => readCache(me.code));
  const [tests, setTests] = useState(cached?.tests || []);
  const [history, setHistory] = useState(cached?.history || null); // this child's finished tests
  const [tab, setTab] = useState(0);
  // "loading" until the first answer when nothing is cached, "error" if that first load fails.
  const [status, setStatus] = useState(cached ? "ok" : "loading");
  const opening = useRef(false);
  const offset = useRef(cached?.offset || 0); // server time minus device time (ms)
  const coins = useCoinTotal(me);
  useTicker(1000);

  const load = () =>
    Promise.all([rpc("list_tests", { g: me.grade }), studentRpc(me, "session_history")]).then(([list, hist]) => {
      if (list.error) return setStatus((s) => (s === "ok" ? s : "error")); // keep showing a cached list
      if (list.data?.length) offset.current = new Date(list.data[0].now_ts) - Date.now();
      const nextHistory = hist.error ? history : hist.data || [];
      setTests(list.data || []);
      setHistory(nextHistory);
      setStatus("ok");
      writeCache(me.code, { tests: list.data || [], history: nextHistory, offset: offset.current });
    });
  const retry = () => {
    setStatus("loading");
    load();
  };
  useEffect(() => {
    load();
    // Poll every 30s, but skip while the app is in the background to save mobile data.
    // Refresh immediately when the student comes back or reconnects.
    const id = setInterval(() => {
      if (!document.hidden) load();
    }, 30000);
    const onVisible = () => !document.hidden && load();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", load);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", load);
    };
  }, []);

  const now = Date.now() + offset.current;
  const upcoming = tests
    .filter((t) => new Date(t.end_at) > now)
    .sort((a, b) => new Date(a.start_at) - new Date(b.start_at));
  // History comes from the server (every test since the child joined, with marks);
  // until it arrives, the recent finished tests from list_tests are shown.
  const past =
    history ||
    tests.filter((t) => new Date(t.end_at) <= now).sort((a, b) => new Date(b.end_at) - new Date(a.end_at));
  const list = tab ? past : upcoming;

  async function open(test, page) {
    if (opening.current) return; // ignore a second tap while the first is still loading
    opening.current = true;
    const res = await studentRpc(me, "session_start_attempt", { tid: test.id, dk: deviceKey() });
    opening.current = false;
    if (!res.error) return go({ page, aid: res.data });
    if (isSessionError(res)) return; // StudentApp shows the login screen
    alert(startError(res));
  }

  return (
    <div className="st-bg aqua">
      <StudentHeader me={me} coins={coins} onExit={exit} />
      <div className="st-page st-home">
        <div className="st-tabs" role="tablist">
          {TABS.map(([label, icon], i) => (
            <button
              key={label}
              role="tab"
              aria-selected={tab === i}
              className={"st-tab" + (tab === i ? " on" : "")}
              onClick={() => setTab(i)}
            >
              {tab === i && (
                <span className="st-tab-check">
                  <CheckBadge size={26} />
                </span>
              )}
              {icon}
              <span>{label}</span>
            </button>
          ))}
        </div>
        {!list.length && (
          <div className="st-empty owl">
            <Art name="owl" size={92} fallback={<ReadingOwl size={92} />} />
            {status === "loading" && <p>පරීක්ෂණ ලබාගනිමින්…</p>}
            {status === "error" && (
              <div>
                <p>සම්බන්ධතාවය දුර්වලයි. පරීක්ෂණ ලබාගත නොහැකි විය.</p>
                <button className="st-pill blue st-retry" onClick={retry}>
                  නැවත උත්සාහ කරන්න
                </button>
              </div>
            )}
            {status === "ok" && (
              <p>{tab ? "පසුගිය පරීක්ෂණ තවම නැහැ." : "දැනට පරීක්ෂණ නැහැ. සර් අලුත් පරීක්ෂණයක් දාපු ගමන් මෙතන පෙනෙයි!"}</p>
            )}
          </div>
        )}
        <div className="st-cards">
          {list.map((t, i) => (
            <StudentTestCard key={t.id} test={t} index={i} now={now} onOpen={open} />
          ))}
        </div>
        <button className="st-cta purple" onClick={change}>
          වෙනත් අංකයකින් ඇතුල් වන්න
        </button>
      </div>
      <PetsMeadow />
      <CheerBanner />
    </div>
  );
}

function startError(res) {
  if (isNetworkError(res)) return "සම්බන්ධතාවය දුර්වලයි. Internet පරීක්ෂා කර නැවත උත්සාහ කරන්න.";
  const msg = res.error?.message || "";
  if (msg.includes("taken"))
    return "මේ අංකයෙන් වෙනත් phone එකකින් දැනටමත් පරීක්ෂණය කරමින් ඉන්නවා. ඔයා පටන් ගත්ත phone එකෙන්ම කරන්න, නැත්නම් සර්ට කියන්න.";
  if (msg.includes("no student")) return "ඔබේ අංකය හමු වුණේ නැහැ. සර්ගෙන් අහලා නැවත ඇතුල් වන්න.";
  return "ඔබ මෙම පරීක්ෂණයට සහභාගී වී නැත";
}

const cacheKey = (code) => "qm_tests_" + code;
function readCache(code) {
  try {
    return JSON.parse(localStorage.getItem(cacheKey(code)) || "null");
  } catch {
    return null;
  }
}
function writeCache(code, value) {
  try {
    localStorage.setItem(cacheKey(code), JSON.stringify(value));
  } catch {}
}
