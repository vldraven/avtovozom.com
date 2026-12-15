import Link from "next/link";

import CatalogCardMedia from "./CatalogCardMedia";
import CarTurnkeyPrice from "./CarTurnkeyPrice";
import { carListingTitle, carSpecMetaBits } from "../lib/carCardMeta";
import { listingCarHref } from "../lib/carRoutes";

/**
 * Карточка авто как в блоке «Популярные модели» на главной.
 * variant: "mobile" (home-m-card) | "desktop" (home-d-card)
 */
export default function HomeCarCard({
  car,
  variant = "mobile",
  className = "",
  onClickCapture,
  draggable = false,
  role,
  "data-home-car-id": dataHomeCarId,
  imagePriority = false,
  showcase = false,
}) {
  if (!car) return null;

  const title = carListingTitle(car);
  const metaBits = carSpecMetaBits(car);
  if (showcase && car.year && title.includes(String(car.year))) metaBits.shift();
  const isDesktop = variant === "desktop";
  const rootCls = ["catalog-card", showcase && "home-showcase-card", isDesktop ? "home-d-card" : "home-m-card", className]
    .filter(Boolean)
    .join(" ");

  const price = (
    <CarTurnkeyPrice car={car} variant="home" className={isDesktop ? "home-d-card__price" : "home-m-card__price"} />
  );

  return (
    <article className={rootCls} role={role} data-home-car-id={dataHomeCarId ?? car.id}>
      <Link
        href={listingCarHref(car)}
        className={isDesktop ? "catalog-card__main home-d-card__main" : "catalog-card__main home-m-card__main"}
        draggable={draggable}
        onClickCapture={onClickCapture}
      >
        <CatalogCardMedia
          photos={car.photos}
          carId={car.id}
          car={car}
          imagePriority={imagePriority}
        />
        <div className={isDesktop ? "catalog-card__content home-d-card__body" : "catalog-card__content home-m-card__body"}>
          {!showcase && price}
          <p className={isDesktop ? "home-d-card__title" : "home-m-card__title"}>{title}</p>
          {metaBits.length ? (
            <p className={isDesktop ? "home-d-card__meta" : "home-m-card__meta"}>
              {showcase ? metaBits.map((bit, index) => <span key={index}>{bit}</span>) : metaBits.join(" · ")}
            </p>
          ) : null}
          {showcase && price}
        </div>
      </Link>
    </article>
  );
}
