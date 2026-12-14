import { useState } from "react";
import { AuthCard } from "./Account.jsx";
import { ForgotPassword } from "./ForgotPassword.jsx";
import { Login } from "./Login.jsx";
import { Signup } from "./Signup.jsx";
import { Link } from "./router.jsx";

/* Log in, create an account, or get a reset link: three steps of one page */
export function SignIn({ user, onSignedIn }) {
  const [mode, setMode] = useState(() => (new URLSearchParams(window.location.search).get("mode") === "signup" ? "signup" : "login"));

  if (user) {
    return (
      <AuthCard title="You're logged in">
        <p className="sheet-note">Logged in as {user.name.replace(/\.$/, "")}.</p>
        <div className="sheet-actions">
          <Link className="cta big" to="/projects">Go to my projects</Link>
          <Link className="text-button" to="/check">Check a job</Link>
        </div>
      </AuthCard>
    );
  }

  return (
    <>
      {mode === "login" ? <Login onSignup={() => setMode("signup")} onForgot={() => setMode("forgot")} onSuccess={onSignedIn} /> : null}
      {mode === "signup" ? <Signup onLogin={() => setMode("login")} /> : null}
      {mode === "forgot" ? <ForgotPassword onLogin={() => setMode("login")} /> : null}
      <p className="signin-skip"><Link to="/check">Check dates without an account</Link></p>
    </>
  );
}
