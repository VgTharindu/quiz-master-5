import { useState } from "react";
import Logo from "@/components/Logo";
import { isNetworkError, rpc } from "@/lib/rpc";
import { BulbIcon, Chevron, TrophyIcon, UserIcon } from "./ui/icons";
import { CheerBanner, Sparkles } from "./ui/Decor";
import { KidsAtDesk } from "./ui/illustrations";
import Art, { hasArt } from "./ui/Art";

// Same rule as the server: ignore spaces and case, so "tc 25" works as TC25.
const cleanCode = (v) => v.replace(/\s+/g, "").toUpperCase();
const CODE_SHAPE = /^[A-Z]{2}\d{1,4}$/;

export default function StudentLogin({ done, exit, notice }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(notice || "");
  const clean = cleanCode(code);

  async function login(e) {
    e.preventDefault();
    if (busy || !CODE_SHAPE.test(clean)) return;
    setBusy(true);
    setError("");
    const res = await rpc("student_login", { code: clean }, { retries: 2 });
    setBusy(false);
    if (!res.error && res.data?.token) return done(res.data);
    const reason = res.data?.error;
    setError(
      isNetworkError(res)
        ? "සම්බන්ධතාවය දුර්වලයි. Internet පරීක්ෂා කර නැවත උත්සාහ කරන්න."
        : reason === "no student"
          ? `${clean} අංකය හමු වුණේ නැහැ. සර් දුන්න අංකය හරියට ලියන්න.`
          : reason === "too many"
            ? "වැරදි අංක ගොඩක් ලිව්වා. විනාඩි 15කින් නැවත උත්සාහ කරන්න."
            : "දැනට ඇතුල් වෙන්න බැහැ. ටික වෙලාවකින් නැවත උත්සාහ කරන්න.",
    );
  }

  return (
    <div className="st-login st-bg sky">
      <Sparkles />
      <form className="st-page" onSubmit={login}>
        <button type="button" className="st-back" onClick={exit}>
          <Chevron dir="left" /> ආපසු
        </button>
        <div className="st-login-title">
          <Logo size={64} />
          <h1>
            QUIZ MASTER <em>5</em>
          </h1>
          <span className="st-login-trophy">
            <Art name="trophy" size={50} fallback={<TrophyIcon size={50} />} />
          </span>
        </div>

        <div className="st-panel">
          <label className="st-label" htmlFor="st-code">
            ඔබේ අංකය ලියන්න
          </label>
          <div className="st-input st-code-input">
            <UserIcon />
            <input
              id="st-code"
              value={code}
              onChange={(e) => {
                setCode(e.target.value.toUpperCase());
                setError("");
              }}
              placeholder="TC25"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={10}
            />
          </div>
          <p className="st-hint">සර් දුන්න අංකය (පන්තියේ අකුරු 2 + ඔබේ අංකය). උදා: TC25</p>
          {error && (
            <p className="st-error" role="alert">
              {error}
            </p>
          )}
        </div>

        <button type="submit" className="st-cta orange" disabled={busy || !CODE_SHAPE.test(clean)}>
          {busy ? "පරීක්ෂා කරමින්…" : "ඇතුල් වන්න"} <Chevron />
        </button>

        <div className="st-login-art" aria-hidden="true">
          <div className="st-art-top">
            {/* The kids artwork already has its own light bulb. */}
            {!hasArt("kids-desk") && <BulbIcon size={52} />}
            <span className="st-bubble">ඉගෙනීම මැජික් වගේ!</span>
          </div>
          <Art name="kids-desk" width={340} height={218} fallback={<KidsAtDesk />} />
        </div>
      </form>
      <CheerBanner text="ජයගන්න ඔබට හැකියි!" />
    </div>
  );
}
