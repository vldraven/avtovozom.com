export function PinHeader({ title, hint, error, onBack, disabled, heading: Heading = "h2" }) {
  return (
    <div className="pin-header">
      <div className="pin-header__bar">
        {onBack ? (
          <button type="button" className="pin-header__back" onClick={onBack} disabled={disabled} aria-label="Назад">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m14 6-6 6 6 6" />
            </svg>
          </button>
        ) : null}
        <img src="/logo-avtovozom.png" alt="" width={24} height={28} />
        avtovozom
      </div>
      <Heading aria-live="polite" aria-atomic="true">{title}</Heading>
      <div className="pin-header__hint" role="status">
        {error ? <span className="pin-header__error">{error}</span> : hint}
      </div>
    </div>
  );
}

function PinDots({ value, maxLength }) {
  return (
    <div className="pin-dots" role="status" aria-label={`Введено цифр: ${value.length} из ${maxLength}`}>
      {Array.from({ length: maxLength }).map((_, idx) => (
        <span
          // eslint-disable-next-line react/no-array-index-key
          key={idx}
          className={`pin-dots__dot${idx < value.length ? " pin-dots__dot--filled" : ""}`}
        />
      ))}
    </div>
  );
}

export default function PinPad({
  value,
  onChange,
  onComplete,
  maxLength = 4,
  disabled = false,
  bottomLeft = null,
}) {
  function appendDigit(digit) {
    if (disabled || value.length >= maxLength) return;
    const next = `${value}${digit}`;
    if (next.length === maxLength && onComplete) {
      onComplete(next);
    } else {
      onChange(next);
    }
  }

  function backspace() {
    if (disabled) return;
    onChange(value.slice(0, -1));
  }

  const digits = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];

  return (
    <div className="pin-pad">
      <PinDots value={value} maxLength={maxLength} />
      <div className="pin-keypad" role="group" aria-label="Цифровая клавиатура">
        {digits.map((digit) => (
          <button
            key={digit}
            type="button"
            className="pin-keypad__key"
            onClick={() => appendDigit(digit)}
            disabled={disabled}
          >
            {digit}
          </button>
        ))}
        {bottomLeft || <span aria-hidden />}
        <button
          type="button"
          className="pin-keypad__key"
          onClick={() => appendDigit("0")}
          disabled={disabled}
        >
          0
        </button>
        <button
          type="button"
          className="pin-keypad__key pin-keypad__key--delete"
          onClick={backspace}
          disabled={disabled || !value}
          aria-label="Удалить цифру"
        >
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M9 4h11a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H9a2 2 0 0 1-1.6-.8L2 12l5.4-7.2A2 2 0 0 1 9 4Z" />
            <path d="m11 9 6 6m0-6-6 6" />
          </svg>
        </button>
      </div>
    </div>
  );
}
