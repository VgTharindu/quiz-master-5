import { useEffect, useState } from "react";
import { sb } from "@/lib/supabase";
import BackButton from "@/components/BackButton";

// Turn two-step verification (TOTP, e.g. Google Authenticator) on or off for the teacher.
export default function MfaSetup({ back }) {
  const [factor, setFactor] = useState(undefined); // verified factor, null if none, undefined while loading
  const [enroll, setEnroll] = useState(null); // { id, qr, secret } while setting up
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function load() {
    const { data, error } = await sb.auth.mfa.listFactors();
    if (error) return setError("තොරතුරු ලබාගත නොහැකි විය. නැවත උත්සාහ කරන්න.");
    setFactor(data.totp.find((f) => f.status === "verified") || null);
  }
  useEffect(() => {
    load();
  }, []);

  async function start() {
    setBusy(true);
    setError("");
    // Remove half-finished setups first, otherwise enroll() refuses a second one.
    const { data: list } = await sb.auth.mfa.listFactors();
    for (const f of list?.all || []) if (f.status !== "verified") await sb.auth.mfa.unenroll({ factorId: f.id });
    const { data, error } = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: "QUIZ MASTER 5" });
    setBusy(false);
    if (error) return setError("ආරම්භ කළ නොහැකි විය. නැවත උත්සාහ කරන්න.");
    setEnroll({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
  }

  async function confirm(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: enroll.id, code });
    setBusy(false);
    if (error) {
      setCode("");
      return setError("කේතය වැරදියි. App එකේ දැන් පෙන්වන කේතය ලියන්න.");
    }
    setEnroll(null);
    setCode("");
    load();
  }

  async function turnOff() {
    if (!window.confirm("දෙවන පියවර නවත්වන්නද? එවිට මුරපදය පමණක් ඇති වේ.")) return;
    setBusy(true);
    const { error } = await sb.auth.mfa.unenroll({ factorId: factor.id });
    setBusy(false);
    if (error) return setError("නවත්වන්න නොහැකි විය. නැවත ලොග් වී උත්සාහ කරන්න.");
    await sb.auth.refreshSession();
    load();
  }

  return (
    <div className="wrap">
      <BackButton onClick={back} />
      <h1>🔐 දෙවන පියවර (2-Step)</h1>
      <div className="card">
        <p className="t-hint">
          මුරපදයට අමතරව phone එකේ Authenticator app එකක (Google Authenticator / Microsoft Authenticator) කේතයක් ඉල්ලයි.
          මුරපදය කාටහරි දැනගත්තත් ළමයින්ගේ තොරතුරු ආරක්ෂිතයි.
        </p>
        {factor === undefined && !error && <p>ලබාගනිමින්…</p>}
        {factor && (
          <>
            <p>
              <b>✅ දැනට ක්‍රියාත්මකයි</b>
            </p>
            <button className="r" style={{ width: "100%" }} onClick={turnOff} disabled={busy}>
              නවත්වන්න
            </button>
          </>
        )}
        {factor === null && !enroll && (
          <button style={{ width: "100%" }} onClick={start} disabled={busy}>
            {busy ? "සූදානම් කරමින්…" : "ක්‍රියාත්මක කරන්න"}
          </button>
        )}
        {enroll && (
          <form onSubmit={confirm}>
            <p>1. Authenticator app එකෙන් මේ QR එක scan කරන්න.</p>
            <img src={enroll.qr} alt="QR code" width={200} height={200} style={{ background: "#fff", display: "block", margin: "8px auto" }} />
            <p className="t-hint" style={{ wordBreak: "break-all" }}>
              Scan කරන්න බැරි නම් මේ key එක ලියන්න: <code>{enroll.secret}</code>
            </p>
            <p>2. App එකේ පෙන්වන ඉලක්කම් 6 ලියන්න.</p>
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="123456"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            />
            <button type="submit" style={{ width: "100%" }} disabled={busy || code.length !== 6}>
              {busy ? "පරීක්ෂා කරමින්…" : "තහවුරු කරන්න"}
            </button>
          </form>
        )}
        {error && (
          <p className="err" role="alert">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
