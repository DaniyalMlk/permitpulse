import { Link } from "./router.jsx";

export function SignIn({ user }) {
  const params = new URLSearchParams(window.location.search);
  const next = params.get("next") === "/check" ? "/check" : "/projects";
  const failed = params.get("auth") === "failed";

  return (
    <section className="page-top narrow-page">
      <div className="wrap">
        <div className="card signin-card">
          {user ? (
            <>
              <h1>You're signed in</h1>
              <p className="sheet-note">Signed in as {user.name}.</p>
              <div className="sheet-actions">
                <Link className="cta big" to="/projects">Go to my projects</Link>
                <Link className="text-button" to="/check">Check a job</Link>
              </div>
            </>
          ) : (
            <>
              <h1>Sign in to save your jobs</h1>
              <p>Keep every job you check, open it again later, and see when its forecast changes.</p>
              {failed ? <p className="error" role="alert">Sign-in didn't finish. Try again.</p> : null}
              <a className="cta big" href={`/api/auth/google?next=${next}`}>
                Continue with Google
              </a>
              <p className="sheet-note">We keep your name and email only to link your saved jobs to you.</p>
              <p className="signin-skip"><Link to="/check">Check dates without an account</Link></p>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
