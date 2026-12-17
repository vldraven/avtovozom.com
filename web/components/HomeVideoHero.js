import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import styles from "./HomeVideoHero.module.css";

const chapters = [
  {
    label: "Подбор",
    title: ["Авто из Китая", "напрямую от дилеров —", "легко с Автовозом"],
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
    title: "Оформим документы и вручим вам ключи",
    description: "Примем машину в вашем городе и доставим её на таможню. Организуем таможенное оформление и получение ЭПТС и СБКТС",
  },
];

// Keyframes for the supplied 16:9 clips: progress, horizontal focus (%), height limit (vw).
// The reverse clips follow the same framing backwards.
const mobileFrames = [
  [[0, 48, 90], [.35, 48, 90], [.74, 77, 90], [1, 77, 90]],
  [[0, 77, 90], [.2, 92, 56.25], [.35, 70, 56.25], [.52, 72, 81], [.8, 30, 90], [1, 30, 90]],
  [[0, 30, 90], [.15, 30, 90], [.47, 84, 90], [1, 88, 90]],
  [[0, 88, 90], [.18, 88, 90], [.46, 60, 90], [.68, 87, 67], [.91, 91, 72], [1, 91, 72]],
];

function frameMobileVideo(layer, video, canvas, frames, progress) {
  const end = frames.findIndex(([time], index) => index > 0 && time >= progress);
  const [startTime, x, height] = frames[end - 1];
  const [endTime, nextX, nextHeight] = frames[end];
  const fraction = (progress - startTime) / (endTime - startTime);
  const focus = x + (nextX - x) * fraction;
  const frameHeight = height + (nextHeight - height) * fraction;
  layer.style.setProperty("--focus-x", focus + "%");
  layer.style.setProperty("--frame-height", frameHeight + "vw");

  // Extend only the sky and road from the current crop, without duplicating the car.
  if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const width = Math.min(video.videoWidth, video.videoHeight * 100 / frameHeight);
  const left = (video.videoWidth - width) * focus / 100;
  const strip = video.videoHeight * .1;
  const split = Math.round(canvas.height * .56);
  ctx.drawImage(video, left, 0, width, strip, 0, 0, canvas.width, split);
  ctx.drawImage(video, left, video.videoHeight - strip, width, strip, 0, split, canvas.width, canvas.height - split);
}

function useFilm(film, backdrop, scene, reduced) {
  const [intro, setIntro] = useState("waiting");

  useEffect(() => {
    if (reduced === null) return;
    const layer = film.current;
    const canvas = backdrop.current;
    const resetFrame = () => {
      layer.style.removeProperty("--focus-x");
      layer.style.removeProperty("--frame-height");
      canvas.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
    };
    if (reduced) {
      resetFrame();
      setIntro("done");
      layer.replaceChildren();
      return;
    }
    const { from, to } = scene;
    const jump = Math.abs(to - from) > 1;
    const reverse = !jump && to < from;
    const name = reverse ? `s${from}r` : to ? `s${to}` : "intro";
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    const opening = name === "intro" && !jump && window.matchMedia("(min-width: 1024px)").matches;
    let disposed = false;
    let startTimer, fallbackTimer;
    const finishIntro = () => {
      clearTimeout(fallbackTimer);
      if (!disposed) setIntro("done");
    };
    const mobile = window.matchMedia("(max-width: 1023px)");
    const frame = () => {
      if (disposed || !mobile.matches || !video.duration) return;
      const progress = Math.min(1, Math.max(0, video.currentTime / video.duration));
      frameMobileVideo(layer, video, canvas, mobileFrames[reverse ? from : to], reverse ? 1 - progress : progress);
    };
    const show = () => {
      if (disposed) return;
      frame();
      video.classList.add(styles.visible);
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
    const play = () => video.play().catch(() => {
      finishIntro();
      freeze();
    });
    if (opening) {
      // Open on a decoded frame. Never keep the copy hidden if loading stalls.
      fallbackTimer = setTimeout(finishIntro, 1800);
      video.onloadeddata = () => {
        clearTimeout(fallbackTimer);
        fallbackTimer = setTimeout(finishIntro, 6500);
        show();
        setIntro(phase => phase === "waiting" ? "playing" : phase);
        startTimer = setTimeout(play, 350);
      };
      video.onended = finishIntro;
    } else {
      finishIntro();
      if (jump) video.onloadedmetadata = freeze;
      else video.onplaying = show;
    }
    mobile.addEventListener("change", frame);
    video.ontimeupdate = () => {
      if (video.classList.contains(styles.visible)) frame();
      if (opening && video.currentTime >= video.duration * .8) finishIntro();
    };
    video.src = `/home-video/${name}.mp4`;
    // Keep the previous frame until the replacement has actually decoded.
    while (layer.childElementCount > 1) layer.firstChild.remove();
    layer.append(video);
    video.onerror = () => {
      resetFrame();
      finishIntro();
      layer.replaceChildren();
    };
    video.ontransitionend = () => {
      if (!disposed) layer.replaceChildren(video);
    };
    if (!jump && !opening) play();

    return () => {
      disposed = true;
      mobile.removeEventListener("change", frame);
      clearTimeout(startTimer);
      clearTimeout(fallbackTimer);
      video.onloadeddata = video.ontimeupdate = video.onended = null;
      video.pause();
      video.onerror = video.ontransitionend = video.onplaying = video.onloadedmetadata = video.onseeked = null;
      if (!video.classList.contains(styles.visible)) video.remove();
    };
  }, [film, backdrop, scene, reduced]);
  return intro;
}

export default function HomeVideoHero({ heroRef, reviewMode, children }) {
  const stage = useRef(null);
  const lastWheel = useRef(-Infinity);
  const film = useRef(null);
  const backdrop = useRef(null);
  const [scene, setScene] = useState({ from: 0, to: 0 });
  const [reduced, setReduced] = useState(null);
  const current = scene.to;
  const select = (to) => setScene(prev => prev.to === to ? prev : { from: prev.to, to });

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduced(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  const intro = useFilm(film, backdrop, scene, reduced);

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
    const direction = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
    if (!direction) return;
    const buttons = event.currentTarget.querySelectorAll("button");
    const index = Array.from(buttons).indexOf(event.target);
    if (index < 0) return;
    event.preventDefault();
    const next = (index + direction + buttons.length) % buttons.length;
    buttons[next].focus();
    select(next);
  };

  return (
    <section ref={heroRef} className={styles.hero} aria-label="Путь автомобиля из Китая">
      <div className={styles.stage} ref={stage} data-intro={intro}
        onTouchStart={event => { touch.current = event.touches.length === 1 ? event.touches[0] : null; }}
        onTouchEnd={swipe}>
        <div className={styles.media} aria-hidden="true">
          <canvas className={styles.backdrop} ref={backdrop} width={64} height={36} />
          <div className={styles.film} ref={film} />
        </div>
        <div className={`container ${styles.content}`}>
          <div className={styles.copy} aria-live="polite" aria-atomic="true">
            {chapters.map(({ label, title, description }, index) => {
              const active = current === index;
              const Heading = active ? "h1" : "div";
              return (
                <div key={label} aria-hidden={!active} className={styles.chapter}>
                  <Heading className={`home-d-hero__title ${styles.title}`}>
                    {Array.isArray(title) ? title.map((line, i) => (
                      <span key={line} className={styles.line}><span>{i > 0 && " "}{line}</span></span>
                    )) : title}
                  </Heading>
                  <p className="home-d-hero__subtitle">{description}</p>
                </div>
              );
            })}
          </div>
          <div className={`home-only-desktop ${styles.details}`}>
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
                <span className={styles.label}><span className={styles.number}>0{index + 1}</span> {label}</span>
              </button>
            ))}
          </nav>
          <a className={styles.skip} href="#home-selection">К автомобилям ↓</a>
        </div>
      </div>
      <div className={`container home-only-desktop ${styles.filters}`}>{children}</div>
    </section>
  );
}
