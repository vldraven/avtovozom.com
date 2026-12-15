import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import styles from "./HomeVideoHero.module.css";

const chapters = [
  {
    label: "Подбор",
    title: "Авто из Китая напрямую от дилеров — легко с Автовозом",
    description: "Подберём у проверенных зарубежных дилеров варианты автомобилей с учётом ваших пожеланий и бюджета",
  },
  {
    label: "Выкуп",
    title: "Проверим и выкупим авто",
    description: "Проведём независимую диагностику автомобиля, покажем фото, видео и отчёт о его состоянии. Согласуем цену и условия доставки",
  },
  {
    label: "Доставка",
    title: "Привезём авто в ваш город",
    description: "Доставка обычно занимает 6–8 недель. В личном кабинете можно следить за статусом заказа",
  },
  {
    label: "Получение",
    title: "После растаможки вручим вам ключи",
    description: "Примем машину в вашем городе и доставим её на таможню. Организуем таможенное оформление и получение ЭПТС и СБКТС",
  },
];

function useFilm(film, scene, reduced) {
  useEffect(() => {
    const layer = film.current;
    if (reduced) {
      layer.replaceChildren();
      return;
    }
    const { from, to } = scene;
    const jump = Math.abs(to - from) > 1;
    const name = !jump && to < from ? `s${from}r` : to ? `s${to}` : "intro";
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    let disposed = false;
    const show = () => {
      if (!disposed) video.classList.add(styles.visible);
    };
    const freeze = () => {
      if (disposed) return;
      if (!Number.isFinite(video.duration)) {
        video.onloadedmetadata = freeze;
        return;
      }
      video.onseeked = show;
      video.currentTime = Math.max(0, video.duration - 0.04);
    };
    if (jump) {
      video.onloadedmetadata = freeze;
    } else {
      video.onplaying = show;
    }
    video.src = `/home-video/${name}.mp4`;
    // Keep the previous frame until the replacement has actually decoded.
    while (layer.childElementCount > 1) layer.firstChild.remove();
    layer.append(video);
    video.onerror = () => layer.replaceChildren();
    video.ontransitionend = () => {
      if (!disposed) layer.replaceChildren(video);
    };
    if (!jump) video.play().catch(freeze);

    return () => {
      disposed = true;
      video.pause();
      video.onerror = video.ontransitionend = video.onplaying = video.onloadedmetadata = video.onseeked = null;
      if (!video.classList.contains(styles.visible)) video.remove();
    };
  }, [film, scene, reduced]);
}

export default function HomeVideoHero({ reviewMode, children }) {
  const stage = useRef(null);
  const lastWheel = useRef(-Infinity);
  const film = useRef(null);
  const [scene, setScene] = useState({ from: 0, to: 0 });
  const [reduced, setReduced] = useState(true);
  const current = scene.to;
  const select = (to) => setScene(prev => prev.to === to ? prev : { from: prev.to, to });

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduced(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  useFilm(film, scene, reduced);

  useEffect(() => {
    const node = stage.current;
    const wheel = (event) => {
      if (reduced || event.ctrlKey || !event.cancelable || window.scrollY > 2 || window.innerHeight < 540) return;
      if (!event.deltaY || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      const now = performance.now();
      const next = current + Math.sign(event.deltaY);
      if (now - lastWheel.current >= 180) {
        if (!chapters[next]) return;
        select(next);
      }
      event.preventDefault();
      lastWheel.current = now;
    };
    node.addEventListener("wheel", wheel, { passive: false });
    return () => node.removeEventListener("wheel", wheel);
  }, [current, reduced]);

  // Horizontal swipes change chapters. Vertical gestures always scroll the page.
  const touch = useRef(null);
  const swipe = (event) => {
    const start = touch.current;
    touch.current = null;
    if (!start || event.touches.length) return;
    const end = event.changedTouches[0];
    const dx = start.clientX - end.clientX;
    if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(start.clientY - end.clientY)) return;
    const next = current + Math.sign(dx);
    if (chapters[next]) select(next);
  };
  const stepKey = (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    const buttons = event.currentTarget.querySelectorAll("button");
    const index = Array.from(buttons).indexOf(event.target);
    if (index < 0) return;
    event.preventDefault();
    const next = (index + (event.key === "ArrowRight" ? 1 : -1) + buttons.length) % buttons.length;
    buttons[next].focus();
    select(next);
  };

  return (
    <section className={styles.hero} aria-label="Путь автомобиля из Китая">
      <div className={styles.stage} ref={stage}
        onTouchStart={event => { touch.current = event.touches.length === 1 ? event.touches[0] : null; }}
        onTouchEnd={swipe}>
        <div className={styles.film} ref={film} aria-hidden="true" />
        <div className={`container ${styles.content}`}>
          <div className={styles.copy} aria-live="polite" aria-atomic="true">
            {chapters.map(({ label, title, description }, index) => {
              const active = current === index;
              const Heading = active ? "h1" : "div";
              return (
                <div key={label} aria-hidden={!active} className={styles.chapter}>
                  <Heading className={`home-d-hero__title ${styles.title}`}>{title}</Heading>
                  <p className="home-d-hero__subtitle">{description}</p>
                </div>
              );
            })}
          </div>
          <div className="home-only-desktop">
            <div className={styles.actions}>
              <Link href="/catalog" className="btn btn-primary">Перейти в каталог</Link>
              {!reviewMode && (
                <Link href="/request-quote" className="btn home-d-stats__quote">
                  {current === 3 ? "Подобрать автомобиль" : "Рассчитать стоимость"}
                </Link>
              )}
            </div>
            <p className={styles.metrics}>Обычно 6–8 недель на доставку <span>·</span> Бесплатный расчёт и отчёты</p>
          </div>
          <div className="home-only-mobile">
            <div className="home-m-hero__cta-row">
              <Link href="/catalog" className="btn btn-primary home-m-hero__cta">Каталог</Link>
              {!reviewMode && (
                <Link href="/request-quote" className="btn home-m-hero__cta home-m-hero__cta--ghost">
                  {current === 3 ? "Подобрать авто" : "Рассчитать"}
                </Link>
              )}
            </div>
          </div>
          <nav className={styles.steps} onKeyDown={stepKey} aria-label="Этапы покупки автомобиля">
            {chapters.map(({ label }, index) => (
              <button type="button" key={label} aria-label={`Шаг ${index + 1}. ${label}`} aria-current={index === current ? "step" : undefined}
                onClick={() => select(index)}>
                <span>0{index + 1}</span> {label}
              </button>
            ))}
            <a href="#home-selection">К автомобилям ↓</a>
          </nav>
        </div>
      </div>
      <div className="container home-only-desktop">{children}</div>
    </section>
  );
}
