import { useEffect, useRef, useState } from "react";

import PinSetupPanel from "./PinSetupPanel";
import Link from "next/link";
import { useSiteMode } from "../lib/siteMode";
import { AUTH_CONSENT_VERSION } from "../lib/pdConsent";
import { COMPANY } from "../lib/companyInfo";
import SiteLogo from "./SiteLogo";
import { saveToken } from "../lib/auth";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
const OTP_LENGTH = 6;
const RESEND_COOLDOWN_SEC = 60;

function AuthOtpCells({ value, onChange, disabled = false, autoFocus = false }) {
  const refs = useRef([]);
  const digits = Array.from({ length: OTP_LENGTH }, (_, i) => value[i] || "");

  function setAt(index, digit) {
    const next = digits.slice();
    next[index] = digit;
    onChange(next.join("").slice(0, OTP_LENGTH));
  }

  function handleChange(index, raw) {
    const cleaned = String(raw || "").replace(/\D/g, "");
    if (!cleaned) {
      setAt(index, "");
      return;
    }
    if (cleaned.length > 1) {
      const merged = (value.slice(0, index) + cleaned).replace(/\D/g, "").slice(0, OTP_LENGTH);
      onChange(merged);
      const focusIdx = Math.min(merged.length, OTP_LENGTH - 1);
      refs.current[focusIdx]?.focus();
      return;
    }
    setAt(index, cleaned);
    if (index < OTP_LENGTH - 1) refs.current[index + 1]?.focus();
  }

  function handleKeyDown(index, e) {
    if (e.key === "Backspace" && !digits[index] && index > 0) {
      e.preventDefault();
      setAt(index - 1, "");
      refs.current[index - 1]?.focus();
    }
    if (e.key === "ArrowLeft" && index > 0) {
      e.preventDefault();
      refs.current[index - 1]?.focus();
    }
    if (e.key === "ArrowRight" && index < OTP_LENGTH - 1) {
      e.preventDefault();
      refs.current[index + 1]?.focus();
    }
  }

  function handlePaste(e) {
    const text = e.clipboardData?.getData("text") || "";
    const cleaned = text.replace(/\D/g, "").slice(0, OTP_LENGTH);
    if (!cleaned) return;
    e.preventDefault();
    onChange(cleaned);
    refs.current[Math.min(cleaned.length, OTP_LENGTH - 1)]?.focus();
  }

  return (
    <div className="auth-otp" role="group" aria-label="Код подтверждения" onPaste={handlePaste}>
      {digits.map((digit, index) => (
        <input
          // eslint-disable-next-line react/no-array-index-key
          key={index}
          ref={(el) => {
            refs.current[index] = el;
          }}
          className="auth-otp__cell"
          inputMode="numeric"
          autoComplete={index === 0 ? "one-time-code" : "off"}
          autoFocus={autoFocus && index === 0}
          maxLength={OTP_LENGTH}
          value={digit}
          disabled={disabled}
          aria-label={`Цифра ${index + 1}`}
          onChange={(e) => handleChange(index, e.target.value)}
          onKeyDown={(e) => handleKeyDown(index, e)}
          onFocus={(e) => e.target.select()}
        />
      ))}
    </div>
  );
}

function formatResendTimer(totalSec) {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/**
 * Полный поток: вход / регистрация / OTP / forgot / PIN.
 * @param {{
 *   variant?: "page" | "modal",
 *   initialMode?: "login" | "password" | "register" | "forgot",
 *   nextUrl?: string,
 *   onClose?: () => void,
 *   onComplete?: (nextUrl: string) => void,
 *   syncQuery?: boolean,
 *   onModeChange?: (mode: string) => void,
 * }} props
 */
export default function AuthFlow({
  variant = "page",
  initialMode = "login",
  nextUrl = "/",
  onClose,
  onComplete,
  syncQuery = false,
  onModeChange,
}) {
  const [mode, setMode] = useState(initialMode);
  const [loginIdentifier, setLoginIdentifier] = useState("");
  const { reviewMode } = useSiteMode();
  const [emailConsent, setEmailConsent] = useState(false);
  const byPassword = reviewMode || mode === "password";
  const [loginPassword, setLoginPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [setupToken, setSetupToken] = useState("");
  const [regPhone, setRegPhone] = useState("");
  const [regName, setRegName] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [resetEmail, setResetEmail] = useState("");
  const [resetSentEmail, setResetSentEmail] = useState("");
  const [error, setError] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pinSetupRequired, setPinSetupRequired] = useState(false);
  const [resendAt, setResendAt] = useState(0);
  const [resendLeft, setResendLeft] = useState(0);
  const [pdConsent, setPdConsent] = useState(false);

  useEffect(() => {
    setMode(reviewMode ? "password" : initialMode);
    setEmailConsent(false);
    clearProfile();
    setCodeSent(false);
    setOtpCode("");
  }, [initialMode, reviewMode]);

  useEffect(() => {
    onModeChange?.(mode);
  }, [mode, onModeChange]);

  useEffect(() => {
    if (!resendAt || !codeSent) {
      setResendLeft(0);
      return undefined;
    }
    const tick = () => {
      const left = Math.max(0, Math.ceil((resendAt - Date.now()) / 1000));
      setResendLeft(left);
      if (!left) window.clearInterval(id);
    };
    const id = window.setInterval(tick, 1000);
    tick();
    return () => window.clearInterval(id);
  }, [resendAt, codeSent]);

  function finish(url = nextUrl) {
    if (onComplete) onComplete(url);
  }

  function replaceQuery(modeValue) {
    if (!syncQuery || typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (!modeValue || modeValue === "login") url.searchParams.delete("mode");
    else url.searchParams.set("mode", modeValue);
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  }

  function clearProfile() {
    setSetupToken("");
    setRegName("");
    setRegPhone("");
    setPdConsent(false);
  }

  function switchLogin(usePassword) {
    const nextMode = usePassword ? "password" : "login";
    setMode(nextMode);
    replaceQuery(nextMode);
    setEmailConsent(false);
    setCodeSent(false);
    setOtpCode("");
    setLoginPassword("");
    setShowPassword(false);
    setError("");
    if (!usePassword && !loginIdentifier.includes("@")) setLoginIdentifier("");
  }

  function goLogin() {
    clearProfile();
    switchLogin(false);
    setResetSentEmail("");
  }

  function goForgot() {
    setMode("forgot");
    if (loginIdentifier.includes("@")) setResetEmail(loginIdentifier.trim());
    setResetSentEmail("");
    setError("");
    replaceQuery("forgot");
  }

  function startResendCooldown() {
    setResendAt(Date.now() + RESEND_COOLDOWN_SEC * 1000);
  }

  async function login({ resend = false } = {}) {
    if (busy) return;
    const requestingCode = !setupToken && !byPassword && (!codeSent || resend);
    const device_name = navigator.userAgent.slice(0, 120);
    const email = loginIdentifier.trim();
    let path;
    let payload;
    if (setupToken) {
      path = "/auth/login/otp/profile";
      payload = {
        setup_token: setupToken,
        full_name: regName.trim(),
        phone: regPhone.trim(),
        pd_consent: pdConsent,
        consent_version: AUTH_CONSENT_VERSION,
        device_name,
      };
    } else if (byPassword) {
      path = "/auth/login";
      payload = { email, password: loginPassword, device_name };
    } else if (requestingCode) {
      path = "/auth/login/otp/start";
      if (!emailConsent || !email) return;
      payload = { email, pd_consent: emailConsent, consent_version: AUTH_CONSENT_VERSION };
    } else {
      path = "/auth/login/otp/verify";
      payload = { email, code: otpCode, terms_accepted: true, device_name };
    }
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`${API_URL}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (setupToken && res.status === 401) goLogin();
        if (byPassword && res.status === 401) setError("Проверьте email или телефон и пароль.");
        else setError(typeof data.detail === "string" ? data.detail : "Не удалось войти. Попробуйте ещё раз.");
        return;
      }
      if (requestingCode) {
        setOtpCode("");
        setCodeSent(true);
        startResendCooldown();
        return;
      }
      if (data.profile_required && data.setup_token) {
        setSetupToken(data.setup_token);
        setCodeSent(false);
        setOtpCode("");
        setResendAt(0);
        return;
      }
      if (!data.access_token) {
        setError("Не удалось войти. Попробуйте ещё раз.");
        return;
      }
      clearProfile();
      saveToken(data.access_token, data.refresh_token);
      if (data.refresh_token) setPinSetupRequired(true);
      else finish(nextUrl);
    } catch {
      setError("Не удалось связаться с сервером. Попробуйте ещё раз.");
    } finally {
      setBusy(false);
    }
  }

  async function startPasswordReset() {
    const email = resetEmail.trim().toLowerCase();
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`${API_URL}/auth/password-reset/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(body.detail || "Не удалось отправить ссылку восстановления");
        return;
      }
      setResetSentEmail(email);
    } finally {
      setBusy(false);
    }
  }

  const otpView = !pinSetupRequired && codeSent;
  let title = "Вход или регистрация";
  let lead = "Пришлём код на email. Если аккаунта ещё нет, создадим его после подтверждения почты.";
  if (mode === "forgot") {
    title = "Восстановление пароля";
    lead = "Пришлём на email ссылку для создания пароля. Она действует 30 минут. Никому её не пересылайте.";
  } else if (setupToken) {
    title = "Заполните профиль";
    lead = `Почта ${loginIdentifier.trim()} подтверждена. Как к вам обращаться и по какому номеру связаться?`;
  } else if (otpView) {
    title = "Код из письма";
    lead = `Введите код из письма на ${loginIdentifier.trim()}. Он действует 10 минут. Никому его не сообщайте.`;
  } else if (byPassword) {
    title = "Вход по паролю";
    lead = "Введите email или телефон и пароль от существующего аккаунта.";
  }

  const isModal = variant === "modal";

  return (
    <div
      className={`auth-card${pinSetupRequired ? " auth-card--pin" : ""}${isModal ? " auth-card--modal" : ""}`}
      role={isModal ? "dialog" : undefined}
      aria-modal={isModal ? "true" : undefined}
      aria-labelledby={pinSetupRequired ? undefined : "auth-flow-title"}
    >
      {!pinSetupRequired ? (
        <div className="auth-card__top">
          <div className="auth-card__brand">
            <SiteLogo />
          </div>
          {onClose ? (
            <button type="button" className="auth-card__close" aria-label="Закрыть" onClick={onClose}>
              ✕
            </button>
          ) : null}
        </div>
      ) : null}

      {!pinSetupRequired && (codeSent || setupToken || mode === "forgot") ? (
        <button type="button" className="auth-card__back" disabled={busy} onClick={goLogin}>
          ← {mode === "forgot" ? "Назад" : "Изменить email"}
        </button>
      ) : null}

      {!pinSetupRequired && title ? (
        <header className="auth-page-hero">
          <h1 id="auth-flow-title" className="section-title auth-page-hero__title">
            {title}
          </h1>
          {lead ? <p className="auth-page-hero__lead muted">{lead}</p> : null}
        </header>
      ) : null}

      {error ? <div className="alert alert--danger" role="alert">{error}</div> : null}

      {pinSetupRequired ? (
        <div className="panel panel--pin-setup">
          <PinSetupPanel hideStepLabel onComplete={() => finish(nextUrl)} onSkip={() => finish(nextUrl)} />
        </div>
      ) : null}

      {!pinSetupRequired && mode !== "forgot" && !setupToken && !codeSent ? (
        <div className="auth-panel">
          <form
            className="form-stack form-stack--tight"
            autoComplete="on"
            onSubmit={(e) => {
              e.preventDefault();
              login();
            }}
          >
            <label className="auth-field">
              <span className="auth-field__label">{byPassword ? "Email или телефон" : "Email"}</span>
              <input
                className="input"
                name="username"
                placeholder={byPassword ? "Email или телефон" : "name@example.com"}
                type={byPassword ? "text" : "email"}
                required
                disabled={busy}
                autoComplete={byPassword ? "username" : "email"}
                value={loginIdentifier}
                onChange={(e) => {
                  setEmailConsent(false);
                  setLoginIdentifier(e.target.value);
                }}
              />
            </label>
            {byPassword ? (
              <label className="auth-field">
                <span className="auth-field__label">Пароль</span>
                <div className="auth-password">
                  <input
                    className="input auth-password__input"
                    name="password"
                    placeholder="Пароль"
                    type={showPassword ? "text" : "password"}
                    required
                    disabled={busy}
                    autoComplete="current-password"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    className="auth-password__toggle"
                    onClick={() => setShowPassword((v) => !v)}
                  >
                    {showPassword ? "Скрыть" : "Показать"}
                  </button>
                </div>
              </label>
            ) : (
              <label className="pd-consent">
                <input type="checkbox" required disabled={busy} checked={emailConsent}
                  onChange={(e) => setEmailConsent(e.target.checked)} />
                <span>
                  Даю согласие на обработку email для входа и регистрации.{" "}
                  <a href="/consent#auth" target="_blank" rel="noopener noreferrer">Текст согласия</a>
                </span>
              </label>
            )}
            <div className="toolbar auth-actions">
              <button type="submit" className="btn btn-primary auth-submit-wide"
                disabled={busy || (!byPassword && (!emailConsent || !loginIdentifier.trim()))}>
                {byPassword ? "Войти" : "Получить код"}
              </button>
            </div>
            {!reviewMode && (
              <button type="button" className="btn btn-secondary auth-submit-wide" disabled={busy} onClick={() => switchLogin(!byPassword)}>
                {byPassword ? "Войти по коду из письма" : "Войти по паролю"}
              </button>
            )}
            {byPassword && !reviewMode ? (
              <p className="auth-reset-disclaimer">
                Нет пароля или забыли его?{" "}
                <button type="button" className="auth-reset-disclaimer__link" disabled={busy} onClick={goForgot}>
                  Создать или восстановить
                </button>
              </p>
            ) : null}
          </form>
        </div>
      ) : null}

      {!pinSetupRequired && mode === "forgot" ? (
        <div className="auth-panel">
          {resetSentEmail ? (
            <div className="auth-reset-success">
              <p className="auth-reset-success__title">Письмо отправлено</p>
              <p className="auth-reset-success__text">
                Если аккаунт с email <strong>{resetSentEmail}</strong> существует, мы отправили письмо с инструкцией
                для восстановления пароля.
              </p>
              <p className="auth-reset-success__hint">Проверьте входящие и папку спама.</p>
              <div className="toolbar auth-actions auth-actions--stack">
                <button type="button" className="btn btn-primary auth-submit-wide" onClick={goLogin}>
                  Вернуться ко входу
                </button>
                <button
                  type="button"
                  className="btn btn-secondary auth-submit-wide"
                  onClick={() => setResetSentEmail("")}
                >
                  Отправить ещё раз
                </button>
              </div>
            </div>
          ) : (
            <div className="form-stack form-stack--tight">
              <label className="auth-field">
                <span className="auth-field__label">Email</span>
                <input
                  className="input"
                  placeholder="Email"
                  type="email"
                  autoComplete="email"
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                />
              </label>
              <button
                type="button"
                className="btn btn-primary auth-submit-wide"
                disabled={busy || !resetEmail.trim()}
                onClick={startPasswordReset}
              >
                Отправить ссылку
              </button>
              <button type="button" className="btn btn-ghost auth-submit-wide" onClick={goLogin}>
                Вернуться ко входу
              </button>
            </div>
          )}
        </div>
      ) : null}

      {!pinSetupRequired && setupToken ? (
        <div className="auth-panel">
          <form className="form-stack form-stack--tight" onSubmit={(e) => { e.preventDefault(); login(); }}>
            <label className="auth-field">
              <span className="auth-field__label">Имя</span>
              <input className="input" autoComplete="name" required maxLength={128} disabled={busy}
                value={regName} onChange={(e) => setRegName(e.target.value)} />
            </label>
            <label className="auth-field">
              <span className="auth-field__label">Телефон</span>
              <input className="input" type="tel" autoComplete="tel" required maxLength={32} disabled={busy}
                value={regPhone} onChange={(e) => setRegPhone(e.target.value)} />
            </label>
            <label className="pd-consent">
              <input type="checkbox" required disabled={busy} checked={pdConsent} onChange={(e) => setPdConsent(e.target.checked)} />
              <span>Даю {COMPANY.legalName} согласие на обработку имени, телефона и email для ведения профиля и связи по моим обращениям.</span>
            </label>
            <p className="auth-reset-disclaimer">
              <a href="/consent#auth-profile" target="_blank" rel="noopener noreferrer">Текст согласия и порядок отзыва</a>
            </p>
            <button type="submit" className="btn btn-primary auth-submit-wide"
              disabled={busy || !pdConsent || !regName.trim() || !regPhone.trim()}>
              Сохранить и войти
            </button>
          </form>
        </div>
      ) : null}

      {otpView ? (
        <div className="auth-panel">
          <form
            className="form-stack form-stack--tight"
            onSubmit={(event) => {
              event.preventDefault();
              if (busy || otpCode.length !== OTP_LENGTH) return;
              login();
            }}
          >
            <AuthOtpCells value={otpCode} onChange={setOtpCode} disabled={busy} autoFocus />
            <p className="auth-reset-disclaimer">
              Нажимая «Продолжить», вы принимаете{" "}
              <Link href="/terms" target="_blank" rel="noopener noreferrer">пользовательское соглашение</Link>.
              Если аккаунта ещё нет, мы его создадим.
            </p>
            <button
              type="submit"
              className="btn btn-primary auth-submit-wide"
              disabled={busy || otpCode.trim().length < OTP_LENGTH}
            >
              Продолжить
            </button>
            {resendLeft > 0 ? (
              <p className="auth-resend muted">Отправить код повторно через {formatResendTimer(resendLeft)}</p>
            ) : (
              <button
                type="button"
                className="btn btn-ghost auth-submit-wide"
                disabled={busy}
                onClick={() => login({ resend: true })}
              >
                Отправить код повторно
              </button>
            )}
            <button type="button" className="btn btn-secondary auth-submit-wide" disabled={busy} onClick={() => switchLogin(true)}>
              Войти по паролю
            </button>
          </form>
        </div>
      ) : null}
      {!pinSetupRequired ? (
        <p className="auth-switch-hint">
          <Link href="/privacy" target="_blank" rel="noopener noreferrer">Политика обработки персональных данных</Link>
          {!otpView && <> · <Link href="/terms" target="_blank" rel="noopener noreferrer">Пользовательское соглашение</Link></>}
        </p>
      ) : null}
    </div>
  );
}
