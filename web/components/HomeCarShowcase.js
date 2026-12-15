import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import HomeCarCard from "./HomeCarCard";

export default function HomeCarShowcase({
  title, href = "/catalog", linkLabel = "В каталог", cars = [], variant, onCarClick, children,
}) {
  const row = useRef(null);
  const [edges, setEdges] = useState({ start: true, end: false });
  const update = () => {
    const node = row.current;
    if (!node) return;
    const start = node.scrollLeft < 1;
    const end = node.scrollWidth - node.clientWidth - node.scrollLeft < 1;
    setEdges(prev => prev.start === start && prev.end === end ? prev : { start, end });
  };
  useEffect(() => {
    if (variant !== "desktop" || !row.current) return;
    const observer = new ResizeObserver(update);
    observer.observe(row.current);
    update();
    return () => observer.disconnect();
  }, [variant, cars.length]);

  function scroll(direction) {
    row.current.scrollBy({ left: direction * row.current.clientWidth });
  }
  if (!cars.length && !children) return null;
  const desktop = variant === "desktop";
  const sectionClass = desktop ? "home-d-models" : "home-m-models";

  return (
    <section className={sectionClass} aria-label={title}>
      <div className={`${sectionClass}__head`}>
        <h2 className={`${sectionClass}__title`}>{title}</h2>
        <Link href={href} className={`${sectionClass}__link`}>{linkLabel}</Link>
        {desktop && cars.length > 4 && (
          <div className="home-row-controls">
            {[-1, 1].map(direction => (
              <button key={direction} type="button" aria-label={direction < 0 ? "Предыдущие автомобили" : "Следующие автомобили"}
                disabled={direction < 0 ? edges.start : edges.end} onClick={() => scroll(direction)}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                  strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d={direction < 0 ? "m15 6-6 6 6 6" : "m9 6 6 6-6 6"} />
                </svg>
              </button>
            ))}
          </div>
        )}
      </div>
      {!cars.length ? children : (
        <div ref={row} onScroll={desktop ? update : undefined}
          className={desktop ? "home-d-carousel" : "home-m-models__scroller"} role="list">
          {cars.map((car, index) => (
            <HomeCarCard
              key={car.id}
              showcase
              car={car}
              variant={variant}
              className={desktop ? "" : "home-m-models__card"}
              role="listitem"
              draggable={false}
              imagePriority={index < (desktop ? 4 : 2)}
              onClickCapture={(event) => onCarClick?.(event, car.id)}
            />
          ))}
        </div>
      )}
    </section>
  );
}
