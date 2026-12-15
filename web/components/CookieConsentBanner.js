import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { getCookieConsent, setCookieConsent } from "../lib/cookieConsent";
import { logCookieChoice } from "../lib/pdConsent";

export default function CookieConsentBanner() {
  const banner = useRef(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const sync = () => setVisible(!getCookieConsent());
    const open = () => setVisible(true);
    sync();
    window.addEventListener("avtovozom:cookie-consent", sync);
    window.addEventListener("avtovozom:cookie-settings", open);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("avtovozom:cookie-consent", sync);
      window.removeEventListener("avtovozom:cookie-settings", open);
      window.removeEventListener("storage", sync);
    };
  }, []);

  // Reserve the actual banner height, including wrapped text and the safe area.
  useEffect(() => {
    if (!visible) return;
    const root = document.documentElement;
    const node = banner.current;
    const measure = () => root.style.setProperty("--cookie-height", `${node.offsetHeight}px`);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--cookie-height");
    };
  }, [visible]);

  function choose(value) {
    const hadAnalytics = getCookieConsent() === "accepted";
    setCookieConsent(value);
    logCookieChoice(value);
    setVisible(false);
    if (hadAnalytics && value === "declined") window.location.reload();
  }

  if (!visible) return null;

  return (
    <section ref={banner} className="cookie-consent" aria-label="Согласие на cookies"
      aria-describedby="cookie-consent-text">
      <div className="container cookie-consent__inner">
        <p id="cookie-consent-text" className="cookie-consent__text">
          Мы используем <Link href="/privacy">cookies</Link> для работы сайта. С вашего согласия
          собираем статистику просмотров и кликов. <Link href="/consent#cookies">Подробнее</Link>
        </p>
        <div className="cookie-consent__actions">
          <button type="button" className="btn btn-secondary" onClick={() => choose("declined")}>
            Только необходимые
          </button>
          <button type="button" className="btn btn-primary" onClick={() => choose("accepted")}>
            Принять
          </button>
        </div>
      </div>
    </section>
  );
}
