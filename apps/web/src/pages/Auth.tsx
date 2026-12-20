import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useForm } from "react-hook-form";
import { Eye, EyeOff, ArrowRight } from "lucide-react";
import { api, toast, useData } from "../services/api";
import { Spark } from "../components/Charts";
import { percent } from "../../../../packages/shared";
import { Button, Field, Modal } from "../components/ui";
import { register, login, password, email } from "../../../../packages/shared";
export function Logo() {
  return (
    <Link className="logo" to="/">
      <img width="34" src="/mark.svg" alt="" />
      Trade<span>X</span>
    </Link>
  );
}
export async function demo() {
  try {
    await api("/auth/guest", {});
    location.assign("/app/dashboard");
  } catch (e) {
    toast((e as Error).message, true);
  }
}
function SessionPreview() {
  const { data } = useData("/preview");
  return (
    <div className="auth-intro">
      <Logo />
      <h1>
        Practise trading.
        <br />
        <span>Review every move.</span>
      </h1>
      <p>
        Explore a simulated market with ₹10 lakh in virtual capital. Save your
        strategies and track performance across sessions.
      </p>
      {data && (
        <div className="auth-indices">
          <small>Simulated market preview</small>
          {data.indices.slice(0, 3).map((index: any) => (
            <div key={index.name}>
              <strong>{index.name}</strong>
              <Spark data={index.spark} />
              <span className="mono">
                {index.value.toLocaleString("en-IN", {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </span>
              <span className={index.pct >= 0 ? "up" : "down"}>
                {percent(index.pct)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
export function Auth() {
  const page = useLocation().pathname.slice(1);
  const {
    register: field,
    handleSubmit,
    watch,
    formState: { isSubmitting },
  } = useForm<Record<string, string>>();
  const [show, setShow] = useState(false),
    [terms, setTerms] = useState(false),
    [result, setResult] = useState(""),
    [error, setError] = useState("");
  const options = useData("/auth/options");
  const signup = page === "register",
    enter = page === "login",
    recover = page === "forgot",
    verify = page === "verify";
  const title = signup
    ? "Create your account"
    : enter
      ? "Welcome back"
      : recover
        ? "Recover your account"
        : verify
          ? "Verify your email"
          : "Set a new password";
  const p = watch("password") || "";
  async function submit(data: Record<string, string>) {
    setError("");
    try {
      const parsed = signup
        ? register.safeParse(data)
        : enter
          ? login.safeParse(data)
          : recover
            ? email.safeParse(data.email)
            : verify
              ? null
              : password.safeParse(data.password);
      if (parsed && !parsed.success)
        return setError(parsed.error.issues[0].message);
      if (page === "reset" && data.confirm !== data.password)
        return setError("Passwords must match");
      const response = await api(
        "/auth/" +
          (recover
            ? "forgot-password"
            : verify
              ? "verify-email"
              : page === "reset"
                ? "reset-password"
                : page),
        { ...data, token: location.hash.slice(1) },
      );
      if (verify || page === "reset")
        history.replaceState(history.state, "", location.pathname);
      if (enter || signup)
        location.assign(
          "/app/dashboard" +
            (signup && !response.verificationSent
              ? "?verification=failed"
              : ""),
        );
      else
        setResult(
          recover
            ? "If your account exists, check your inbox for a reset link."
            : verify
              ? "Email verified."
              : "Password reset. Sign in with your new password.",
        );
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <main className="auth account-access">
      <SessionPreview />
      <div className="stack">
        <Logo />
        <form onSubmit={handleSubmit(submit)} className="panel stack">
          <div className="access-title">
            <h2>{title}</h2>
            {!result && (
              <p>
                {enter
                  ? "Sign in to your trading workspace."
                  : signup
                    ? "Start with ₹10 lakh in virtual funds."
                    : recover
                      ? "Enter the email address linked to your account."
                      : verify
                        ? "Confirm this email to take part in trading challenges."
                        : "Choose a password of at least 10 characters."}
              </p>
            )}
          </div>
          {result ? (
            <p role="status">{result}</p>
          ) : (
            <>
              {signup && (
                <Field label="Full name">
                  <input
                    required
                    autoComplete="name"
                    placeholder="Full name"
                    {...field("name")}
                  />
                </Field>
              )}
              {(signup || enter || recover) && (
                <Field label="Email address">
                  <input
                    type="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    required
                    {...field("email")}
                  />
                </Field>
              )}
              {!verify && !recover && (
                <>
                  <div className="password">
                    <Field label="Password">
                      <input
                        type={show ? "text" : "password"}
                        required
                        autoComplete={
                          enter ? "current-password" : "new-password"
                        }
                        minLength={10}
                        placeholder="At least 10 characters"
                        {...field("password")}
                      />
                    </Field>
                    <button
                      type="button"
                      aria-label="Show or hide password"
                      onClick={() => setShow(!show)}
                    >
                      {show ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                  {(signup || page === "reset") && (
                    <>
                      <meter
                        aria-label="Password strength"
                        className="w-full"
                        value={
                          Number(p.length >= 10) +
                          Number(p.length >= 14) +
                          Number(/[A-Z]/.test(p) && /[a-z]/.test(p)) +
                          Number(/\d/.test(p) && /\W/.test(p))
                        }
                        max={4}
                      />
                      <Field label="Confirm password">
                        <input
                          type={show ? "text" : "password"}
                          required
                          {...field("confirm")}
                        />
                      </Field>
                      {signup && (
                        <div>
                          <label>
                            <input
                              type="checkbox"
                              required
                              {...field("terms")}
                            />{" "}
                            I accept the{" "}
                          </label>
                          <button
                            className="up"
                            type="button"
                            onClick={() => setTerms(true)}
                          >
                            simulation terms
                          </button>
                        </div>
                      )}
                    </>
                  )}
                  {enter && (
                    <div className="row between">
                      <label>
                        <input type="checkbox" {...field("remember")} />{" "}
                        Remember me
                      </label>
                      <Link to="/forgot">Forgot password?</Link>
                    </div>
                  )}
                </>
              )}
              {error && (
                <div role="alert" className="down">
                  {error}
                </div>
              )}
              <Button className="primary" disabled={isSubmitting}>
                {enter
                  ? "Login"
                  : signup
                    ? "Register"
                    : recover
                      ? "Send reset link"
                      : title}
                <ArrowRight size={16} />
              </Button>
              {(enter || signup) && options.data?.google && (
                <a className="btn" href="/api/v1/auth/google">
                  Continue with Google
                </a>
              )}
              {enter && (
                <Button type="button" onClick={demo}>
                  Explore guest demo
                </Button>
              )}
            </>
          )}
          <Link className="up access-link" to={enter ? "/register" : "/login"}>
            {enter ? "Create a free account" : "Back to login"}
          </Link>
        </form>
        <small>Simulation • Virtual Money</small>
      </div>
      {terms && (
        <Modal title="Simulation terms" close={() => setTerms(false)}>
          TradeX uses fictional securities and virtual money for education.
          There are no deposits, withdrawals, prizes or real trades. Simulated
          results have no cash value. Keep your login private.
        </Modal>
      )}
    </main>
  );
}
