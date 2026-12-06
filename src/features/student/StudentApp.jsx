import { useEffect, useState } from "react";
import StudentLogin from "./StudentLogin";
import StudentHome from "./StudentHome";
import TestRunner from "./TestRunner";
import ResultView from "./ResultView";
import { loadStudent, saveStudent } from "./studentStorage";
import { logoutStudent, SESSION_EVENT } from "./session";
import { useBackHandler } from "@/hooks/useBackHandler";
import "./student.css";

export default function StudentApp({ exit }) {
  return (
    <div className="st-app">
      <StudentScreens exit={exit} />
    </div>
  );
}

// The open screen survives a refresh, so a child who reloads mid-test lands back in the test.
const VIEW_KEY = "qm_view";
function readView() {
  try {
    return JSON.parse(sessionStorage.getItem(VIEW_KEY)) || { page: "home" };
  } catch {
    return { page: "home" };
  }
}

function StudentScreens({ exit }) {
  const [me, setMe] = useState(loadStudent);
  const [notice, setNotice] = useState("");
  // view.page = "home" | "test" | "result", view.aid = attempt id
  const [view, setViewState] = useState(readView);
  const setView = (v) => {
    setViewState(v);
    try {
      sessionStorage.setItem(VIEW_KEY, JSON.stringify(v));
    } catch {}
  };
  useBackHandler(Boolean(me) && view.page === "result", () => setView({ page: "home" }), 1);

  // The server ended this login (30 days unused, or the teacher logged this child out).
  // A running test is left alone: its answers are saved by attempt id, not by the login.
  useEffect(() => {
    const ended = () => {
      setMe(null);
      setView({ page: "home" });
      setNotice("ඔබ නැවත ඇතුල් විය යුතුයි. සර් දුන්න අංකය ලියන්න.");
    };
    window.addEventListener(SESSION_EVENT, ended);
    return () => window.removeEventListener(SESSION_EVENT, ended);
  }, []);

  if (!me)
    return (
      <StudentLogin
        exit={exit}
        notice={notice}
        done={(m) => {
          saveStudent(m);
          setNotice("");
          setMe(m);
        }}
      />
    );
  if (view.page === "test")
    return (
      <TestRunner
        aid={view.aid}
        done={() => setView({ page: "result", aid: view.aid })}
      />
    );
  if (view.page === "result")
    return <ResultView me={me} aid={view.aid} back={() => setView({ page: "home" })} />;
  return (
    <StudentHome
      me={me}
      go={setView}
      change={() => {
        logoutStudent(me);
        setMe(null);
      }}
      exit={() => {
        logoutStudent(me);
        exit();
      }}
    />
  );
}
