import { useEffect, useState } from "react";
import { sb } from "@/lib/supabase";
import Loading from "@/components/Loading";
import TeacherLogin from "./TeacherLogin";
import MfaPrompt from "./mfa/MfaPrompt";
import Dashboard from "./Dashboard";

// Returns the factor to verify when two-step verification is on but not done in this session.
// If this check fails, the dashboard opens anyway: the server still refuses teacher data without it.
async function pendingFactor() {
  try {
    const { data } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
    if (!data || data.nextLevel !== "aal2" || data.currentLevel === "aal2") return null;
    const { data: list } = await sb.auth.mfa.listFactors();
    return list?.totp.find((f) => f.status === "verified")?.id || null;
  } catch {
    return null;
  }
}

export default function TeacherApp({ exit }) {
  const [session, setSession] = useState(null);
  const [mfaFactor, setMfaFactor] = useState(null);
  const [ready, setReady] = useState(false);

  async function check(s) {
    setSession(s);
    setMfaFactor(s ? await pendingFactor() : null);
    setReady(true);
  }
  useEffect(() => {
    sb.auth.getSession().then(({ data }) => check(data.session));
  }, []);

  const out = () =>
    sb.auth.signOut().then(() => {
      setSession(null);
      exit();
    });

  if (!ready) return <Loading />;
  if (!session)
    return (
      <TeacherLogin
        exit={exit}
        onLogin={(s) => {
          setReady(false);
          check(s);
        }}
      />
    );
  if (mfaFactor) return <MfaPrompt factorId={mfaFactor} onDone={() => setMfaFactor(null)} cancel={out} />;
  return <Dashboard out={out} />;
}
