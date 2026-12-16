import Link from "next/link";

import { mediaSrc } from "../lib/media";

function BrandLogoItem({ brand, duplicate, tile }) {
  return (
    <Link
      href={`/catalog/${brand.slug}`}
      className={tile ? "home-brands__item" : "brand-logo-marquee__item"}
      title={brand.name}
      tabIndex={duplicate ? -1 : undefined}
    >
      {/* Оригинал, не /media-img: логотипы часто PNG с прозрачностью — JPEG-resize ломает их. */}
      <img
        src={mediaSrc(brand.logo_storage_url)}
        alt=""
        width={48}
        height={48}
        loading="lazy"
        onError={event => { event.currentTarget.hidden = true; }}
        decoding="async"
        draggable={false}
      />
      <span className={tile ? undefined : "brand-logo-marquee__name"}>{brand.name}</span>
    </Link>
  );
}

/**
 * Горизонтальная бегущая строка логотипов марок (быстрые фильтры → каталог).
 * variant="home" — плитки нового дизайна с названиями.
 */
export default function BrandLogoMarquee({ brands, variant = "default" }) {
  if (!brands?.length) return null;
  const tile = variant === "home";

  return (
    <div
      className={`brand-logo-marquee${tile ? " brand-logo-marquee--home" : ""}`}
      aria-label="Популярные марки"
    >
      <div className="brand-logo-marquee__viewport">
        <div className="brand-logo-marquee__track">
          <div className="brand-logo-marquee__group">
            {brands.map((brand) => (
              <BrandLogoItem key={brand.id} brand={brand} tile={tile} />
            ))}
          </div>
          <div className="brand-logo-marquee__group" aria-hidden="true">
            {brands.map((brand) => (
              <BrandLogoItem key={`dup-${brand.id}`} brand={brand} duplicate tile={tile} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
