import { useState } from "react";

import { canUseWebAuthn, getStoredToken, registerPasskey, setupPin } from "../lib/auth";
import { humanizeWebAuthnError } from "../lib/webauthnErrors";
import PinPad, { PinHeader } from "./PinPad";

const PIN_LENGTH = 4;

export default function PinSetupPanel({ onComplete, onSkip, hideStepLabel = false }) {
  const [pin, setPin] = useState("");
  const [pinConfirm, setPinConfirm] = useState("");
  const [step, setStep] = useState("create");
  const [enableBio, setEnableBio] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [bioWarning, setBioWarning] = useState("");

  function validatePinPair() {
    if (!new RegExp(`^\\d{${PIN_LENGTH}}$`).test(pin)) {
      setError(`Введите PIN из ${PIN_LENGTH} цифр.`);
      return false;
    }
    if (pin !== pinConfirm) {
      setError("PIN-коды не совпадают.");
      return false;
    }
    return true;
  }

  async function completeSetupWithPin(finalPin) {
    setBusy(true);
    try {
      await setupPin(finalPin);
      if (enableBio && canUseWebAuthn()) {
        try {
          await registerPasskey(getStoredToken());
        } catch (err) {
          setBioWarning(
            humanizeWebAuthnError(
              err,
              "PIN сохранён, но биометрию не удалось включить. Её можно включить позже в профиле."
            )
          );
          return;
        }
      }
      onComplete?.();
    } catch (err) {
      setError(err?.message || "Не удалось сохранить PIN-код");
    } finally {
      setBusy(false);
    }
  }

  function startConfirmation(code) {
    setPin(code);
    setPinConfirm("");
    setStep("confirm");
    setError("");
  }

  function saveMobilePin() {
    if (busy) return;
    if (!validatePinPair()) {
      setPinConfirm("");
      return;
    }
    setError("");
    completeSetupWithPin(pin);
  }

  async function submitDesktop(e) {
    e.preventDefault();
    setError("");
    setBioWarning("");
    if (!validatePinPair()) return;
    await completeSetupWithPin(pin);
  }

  function goBackToCreate() {
    setPin("");
    setPinConfirm("");
    setStep("create");
    setError("");
    setBioWarning("");
  }

  const skip = onSkip || onComplete;
  const isConfirm = step === "confirm";

  return (
    <div className="pin-panel">
      {bioWarning ? (
        <div className="alert alert--warn" role="alert">
          <p className="pin-panel__bio-warn">{bioWarning}</p>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onComplete}>
            Продолжить без биометрии
          </button>
        </div>
      ) : null}

      {/* Desktop: прежняя светлая форма + «Позже» */}
      <div className="pin-panel__desktop">
        {error ? <div className="alert alert--danger">{error}</div> : null}
        <div className="pin-panel__hero">
          {hideStepLabel ? null : <p className="pin-panel__step muted">Шаг 2</p>}
          <h2>Придумайте PIN-код</h2>
          <p>{`${PIN_LENGTH} цифры для быстрого входа в приложение вместо пароля.`}</p>
        </div>
        <form className="pin-panel__desktop-form" onSubmit={submitDesktop}>
          <input
            className="input"
            inputMode="numeric"
            autoComplete="new-password"
            maxLength={PIN_LENGTH}
            placeholder="PIN-код"
            type="password"
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, PIN_LENGTH))}
          />
          <input
            className="input"
            inputMode="numeric"
            autoComplete="new-password"
            maxLength={PIN_LENGTH}
            placeholder="Повторите PIN"
            type="password"
            value={pinConfirm}
            onChange={(e) => setPinConfirm(e.target.value.replace(/\D/g, "").slice(0, PIN_LENGTH))}
          />
          {canUseWebAuthn() ? (
            <label className="pin-panel__check">
              <input
                type="checkbox"
                checked={enableBio}
                onChange={(e) => setEnableBio(e.target.checked)}
              />
              Включить вход по Face ID, Touch ID или биометрии устройства
            </label>
          ) : null}
          <button type="submit" className="btn btn-primary auth-submit-wide" disabled={busy}>
            {busy ? "Сохраняем..." : "Сохранить PIN"}
          </button>
        </form>
        {skip ? (
          <button type="button" className="btn btn-secondary auth-submit-wide" onClick={skip} disabled={busy}>
            Позже
          </button>
        ) : null}
      </div>

      {!bioWarning ? (
        <div className="pin-mobile">
          <PinHeader
            title={isConfirm ? "Повторите PIN-код" : "Придумайте PIN-код"}
            hint={isConfirm ? "Введите тот же код ещё раз" : `${PIN_LENGTH} цифры для быстрого входа`}
            error={error}
            onBack={isConfirm ? goBackToCreate : null}
            disabled={busy}
          />
          <PinPad
            value={isConfirm ? pinConfirm : pin}
            onChange={(code) => {
              setError("");
              if (isConfirm) setPinConfirm(code);
              else setPin(code);
            }}
            onComplete={isConfirm ? null : startConfirmation}
            maxLength={PIN_LENGTH}
            disabled={busy}
          />
          <div className="pin-mobile__actions">
            {isConfirm && canUseWebAuthn() ? (
              <label className="pin-panel__check">
                <input
                  type="checkbox"
                  checked={enableBio}
                  disabled={busy}
                  onChange={(e) => setEnableBio(e.target.checked)}
                />
                Вход по биометрии
              </label>
            ) : null}
            {isConfirm ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={saveMobilePin}
                disabled={busy || pinConfirm.length !== PIN_LENGTH}
              >
                {busy ? "Сохраняем…" : "Сохранить"}
              </button>
            ) : null}
            {skip ? (
              <button type="button" className="pin-mobile__link" onClick={skip} disabled={busy}>
                Позже
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
