import Link from "next/link";
import { useRouter } from "next/router";
import { useEffect, useState } from "react";
import SiteHeader from "../components/SiteHeader";
import { useSiteMode } from "../lib/siteMode";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

function formatApiDetail(detail, fallback) {
  if (!detail) return fallback;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    const parts = detail
      .map((item) => (typeof item === "string" ? item : item?.msg || ""))
      .filter(Boolean);
    return parts.join("; ") || fallback;
  }
  return fallback;
}

export async function getServerSideProps(context) {
  const raw = context.query?.token;
  const token = typeof raw === "string" ? raw : Array.isArray(raw) ? raw[0] || "" : "";
  return { props: { initialToken: token } };
}

export default function ResetPasswordPage({ initialToken = "" }) {
  const router = useRouter();
  const tokenFromQuery = typeof router.query.token === "string" ? router.query.token : "";
  const token = tokenFromQuery || initialToken;
  const tokenReady = Boolean(initialToken) || router.isReady;
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const { reviewMode } = useSiteMode();

  useEffect(() => {
    if (reviewMode) router.replace("/");
  }, [reviewMode, router]);

  async function submit(e) {
    e.preventDefault();
    setError("");
    setMessage("");
    setBusy(true);
    try {
      const res = await fetch(`${API_URL}/auth/password-reset/confirm`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, new_password: password }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(formatApiDetail(body.detail, "Ссылка недействительна или устарела"));
        return;
      }
      setMessage(body.message || "Пароль обновлён.");
      setPassword("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="layout layout--no-mobile-dock">
      <SiteHeader />
      <main className="site-main">
        <div className="container page-narrow page-narrow--auth">
          <header className="auth-page-hero">
            <h1 className="section-title auth-page-hero__title">Создать новый пароль</h1>
            <p className="auth-page-hero__lead muted">
              Задайте надёжный пароль — минимум 8 символов. Ссылка пришла на email аккаунта, чтобы
              выполнить ваш запрос на восстановление.
            </p>
            <p className="auth-switch-hint">
              <Link href="/privacy" target="_blank" rel="noopener noreferrer">Политика обработки персональных данных</Link>
              {" · "}<Link href="/terms" target="_blank" rel="noopener noreferrer">Пользовательское соглашение</Link>
            </p>
          </header>
          {message ? <div className="alert alert--success">{message}</div> : null}
          {error ? <div className="alert alert--danger">{error}</div> : null}
          {reviewMode ? null : !tokenReady ? (
            <div className="panel auth-panel">
              <p className="muted">Проверяем ссылку…</p>
            </div>
          ) : !token ? (
            <div className="panel auth-panel">
              <p className="muted">Ссылка восстановления некорректна или устарела.</p>
              <Link href="/auth?mode=forgot" className="btn btn-primary">
                Запросить новую ссылку
              </Link>
            </div>
          ) : message ? (
            <div className="panel auth-panel form-stack form-stack--tight">
              <Link href="/auth?mode=password" className="btn btn-primary">
                Войти с новым паролем
              </Link>
            </div>
          ) : (
            <form className="panel auth-panel form-stack form-stack--tight" onSubmit={submit}>
              <label className="auth-field">
                <span className="auth-field__label">Новый пароль</span>
                <input
                  className="input"
                  type="password"
                  autoComplete="new-password"
                  placeholder="Минимум 8 символов"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  minLength={8}
                  required
                />
              </label>
              <button type="submit" className="btn btn-primary" disabled={busy || password.length < 8}>
                {busy ? "Сохраняем…" : "Сохранить пароль"}
              </button>
              <Link href="/auth" className="btn btn-ghost">
                Вернуться ко входу
              </Link>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
