import { useState } from "react";
import { sb } from "@/lib/supabase";
import BackButton from "@/components/BackButton";

// Second login step for a teacher who has turned on two-step verification.
// The server (is_teacher) refuses teacher data until this step is done.
export default function MfaPrompt({ factorId, onDone, cancel }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function verify(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    const { error } = await sb.auth.mfa.challengeAndVerify({ factorId, code });
    setBusy(false);
    if (error) {
      setCode("");
      return setError(error.status === 0 || !error.status ? "සම්බන්ධතාවය දුර්වලයි. නැවත උත්සාහ කරන්න." : "කේතය වැරදියි හෝ කල් ඉකුත් වී ඇත. අලුත් කේතය ලියන්න.");
    }
    onDone();
  }

  return (
    <div className="wrap">
      <BackButton onClick={cancel} />
      <h1>🔐 දෙවන පියවර</h1>
      <form className="card" onSubmit={verify}>
        <p className="t-hint">Authenticator app එකේ පෙන්වන ඉලක්කම් 6 ලියන්න.</p>
        <input
          inputMode="numeric"
          autoComplete="one-time-code"
          placeholder="123456"
          maxLength={6}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
          autoFocus
        />
        {error && (
          <p className="err" role="alert">
            {error}
          </p>
        )}
        <button type="submit" style={{ width: "100%" }} disabled={busy || code.length !== 6}>
          {busy ? "පරීක්ෂා කරමින්…" : "තහවුරු කරන්න"}
        </button>
      </form>
    </div>
  );
}
