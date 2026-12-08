import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/router";

import HeaderProfileLink from "../../components/HeaderProfileLink";
import SiteSelectDropdown from "../../components/SiteSelectDropdown";
import { clearToken, getStoredToken } from "../../lib/auth";
import { publicCarHref } from "../../lib/carRoutes";
import { mediaSrc } from "../../lib/media";
import {
  fuelTypeSelectOptions,
  normalizeFuelTypeValue,
  needsElectricPower30min,
  needsHybridLayout,
  needsIcePower,
  HYBRID_LAYOUT_OPTIONS,
} from "../../lib/fuelTypes";
import { driveTypeSelectOptions, normalizeDriveTypeValue } from "../../lib/driveTypes";
import { canCreateListings, isAdminRole } from "../../lib/roles";
import SiteHeader from "../../components/SiteHeader";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

function IconTrash() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M9 3h6M4 7h16M6 7v12a2 2 0 002 2h8a2 2 0 002-2V7M10 11v6M14 11v6"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconUndo() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M9 14L4 9l5-5M4 9h10.5a4.5 4.5 0 010 9H11"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function StaffEditListingPage() {
  const router = useRouter();
  const rawId = router.query.id;
  const carId =
    rawId == null ? "" : String(Array.isArray(rawId) ? rawId[0] : rawId).trim();

  const [token, setToken] = useState("");
  const [me, setMe] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [brands, setBrands] = useState([]);
  const [models, setModels] = useState([]);
  const [brandId, setBrandId] = useState("");
  const [modelId, setModelId] = useState("");
  const [generations, setGenerations] = useState([]);
  const [generationId, setGenerationId] = useState("");
  const [loadedTrimId, setLoadedTrimId] = useState(null);
  const [trims, setTrims] = useState([]);
  const [trimsLoadError, setTrimsLoadError] = useState("");
  const [trimId, setTrimId] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [year, setYear] = useState("");
  const [mileageKm, setMileageKm] = useState("");
  const [engineCc, setEngineCc] = useState("");
  const [horsepower, setHorsepower] = useState("");
  const [electricPower30minHp, setElectricPower30minHp] = useState("");
  const [hybridLayout, setHybridLayout] = useState("");
  const [icePowerHp, setIcePowerHp] = useState("");
  const [fuelType, setFuelType] = useState("");
  const [transmission, setTransmission] = useState("");
  const [driveType, setDriveType] = useState("");
  const [city, setCity] = useState("");
  const [priceCny, setPriceCny] = useState("");
  const [specialOfferRub, setSpecialOfferRub] = useState("");
  const [registrationDate, setRegistrationDate] = useState("");
  const [productionDate, setProductionDate] = useState("");
  const [bodyColorSlug, setBodyColorSlug] = useState("");
  const [isNew, setIsNew] = useState(false);
  const [isPopular, setIsPopular] = useState(false);
  const [bodyColorOptions, setBodyColorOptions] = useState([]);
  const [existingPhotos, setExistingPhotos] = useState([]);
  const [photoIdsToRemove, setPhotoIdsToRemove] = useState(() => new Set());
  const [files, setFiles] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [cardPublicHref, setCardPublicHref] = useState("");
  const [catalogBusy, setCatalogBusy] = useState(false);
  const [newBrandName, setNewBrandName] = useState("");
  const [newModelName, setNewModelName] = useState("");
  const [newGenName, setNewGenName] = useState("");
  const [catalogNotice, setCatalogNotice] = useState("");

  useEffect(() => {
    if (!router.isReady) return;
    const t = getStoredToken();
    if (!t) {
      router.push(`/auth?next=${encodeURIComponent(`/staff/edit-listing?id=${carId}`)}`);
      return;
    }
    setToken(t);
    (async () => {
      const res = await fetch(`${API_URL}/auth/me`, { headers: { Authorization: `Bearer ${t}` } });
      if (!res.ok) {
        clearToken();
        router.push(`/auth?next=${encodeURIComponent(`/staff/edit-listing?id=${carId}`)}`);
        return;
      }
      const data = await res.json();
      setMe(data);
      if (!canCreateListings(data.role)) {
        router.replace("/profile");
        return;
      }
      const b = await fetch(`${API_URL}/staff/catalog/brands`, {
        headers: { Authorization: `Bearer ${t}` },
      });
      if (b.ok) setBrands(await b.json());
    })();
  }, [router.isReady, carId, router]);

  useEffect(() => {
    (async () => {
      try {
        const r = await fetch(`${API_URL}/catalog/body-colors`);
        if (r.ok) setBodyColorOptions(await r.json());
      } catch {
        /* ignore */
      }
    })();
  }, []);

  useEffect(() => {
    if (!router.isReady || !token || !carId || !me || !canCreateListings(me.role)) return;
    const url = isAdminRole(me.role)
      ? `${API_URL}/admin/cars/${carId}`
      : `${API_URL}/staff/cars/${carId}`;
    (async () => {
      setLoadError("");
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        setLoadError(
          res.status === 404
            ? "Объявление не найдено или у вас нет прав на его редактирование."
            : "Не удалось загрузить объявление."
        );
        return;
      }
      const c = await res.json();
      setCardPublicHref(publicCarHref(c));
      setBrandId(String(c.brand_id));
      setModelId(String(c.model_id));
      setGenerationId(c.generation_id != null ? String(c.generation_id) : "");
      setLoadedTrimId(c.trim_id != null ? c.trim_id : null);
      setTrimId("");
      setTitle(c.title || "");
      setDescription(c.description || "");
      setYear(String(c.year ?? ""));
      setMileageKm(c.mileage_km != null ? String(c.mileage_km) : "");
      setEngineCc(String(c.engine_volume_cc ?? ""));
      setHorsepower(String(c.horsepower ?? ""));
      setElectricPower30minHp(
        c.electric_power_30min_hp != null && Number(c.electric_power_30min_hp) > 0
          ? String(c.electric_power_30min_hp)
          : ""
      );
      setIcePowerHp(
        c.ice_power_hp != null && Number(c.ice_power_hp) > 0
          ? String(c.ice_power_hp)
          : ""
      );
      const rawLayout = String(c.hybrid_layout || "").trim().toLowerCase();
      setHybridLayout(
        rawLayout === "sequential" || rawLayout === "parallel" ? rawLayout : ""
      );
      const rawFuel = c.fuel_type || "";
      setFuelType(normalizeFuelTypeValue(rawFuel) || rawFuel);
      setTransmission(c.transmission || "");
      const rawDrive = c.drive_type || "";
      setDriveType(normalizeDriveTypeValue(rawDrive) || rawDrive);
      setCity(c.location_city || "");
      setPriceCny(String(c.price_cny ?? ""));
      setSpecialOfferRub(
        c.special_offer_rub != null && Number(c.special_offer_rub) > 0
          ? String(Math.round(Number(c.special_offer_rub)))
          : ""
      );
      setRegistrationDate(c.registration_date || "");
      setProductionDate(c.production_date || "");
      setBodyColorSlug(c.body_color_slug || "");
      setIsPopular(Boolean(c.is_popular));
      setIsNew(Boolean(c.is_new));
      const ph = [...(c.photos || [])].sort((a, b) => a.sort_order - b.sort_order);
      setExistingPhotos(ph);
      setPhotoIdsToRemove(new Set());
    })();
  }, [router.isReady, token, carId, me?.role, me?.id]);

  useEffect(() => {
    if (!token || !brandId) {
      setModels([]);
      return;
    }
    (async () => {
      const r = await fetch(`${API_URL}/staff/catalog/models?brand_id=${brandId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (r.ok) {
        const list = await r.json();
        setModels(list);
      }
    })();
  }, [token, brandId]);

  useEffect(() => {
    if (!token || !modelId) {
      setGenerations([]);
      return;
    }
    (async () => {
      const r = await fetch(`${API_URL}/staff/catalog/generations?model_id=${modelId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (r.ok) setGenerations(await r.json());
    })();
  }, [token, modelId]);

  useEffect(() => {
    if (!token || !modelId || loadedTrimId != null) {
      setTrims([]);
      setTrimsLoadError("");
      return;
    }
    (async () => {
      setTrimsLoadError("");
      const params = new URLSearchParams({ model_id: modelId });
      if (generationId) params.set("generation_id", generationId);
      const r = await fetch(`${API_URL}/staff/catalog/trims?${params}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (r.ok) {
        const list = await r.json();
        setTrims(list);
        setTrimId((prev) => (list.some((t) => String(t.id) === prev) ? prev : ""));
      } else {
        setTrims([]);
        setTrimsLoadError(
          r.status === 404
            ? "Список комплектаций недоступен — перезапустите backend (docker compose restart backend)."
            : "Не удалось загрузить список комплектаций."
        );
      }
    })();
  }, [token, modelId, generationId, loadedTrimId]);

  async function addCatalogBrand() {
    const name = newBrandName.trim();
    if (!token || !name) return;
    setCatalogNotice("");
    setCatalogBusy(true);
    try {
      const res = await fetch(`${API_URL}/admin/car-brands`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ name }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCatalogNotice(typeof body.detail === "string" ? body.detail : "Не удалось добавить марку");
        return;
      }
      setBrands((prev) => [...prev, body].sort((a, b) => a.name.localeCompare(b.name, "ru")));
      setBrandId(String(body.id));
      setNewBrandName("");
      setCatalogNotice("Марка добавлена и выбрана.");
    } finally {
      setCatalogBusy(false);
    }
  }

  async function addCatalogModel() {
    const name = newModelName.trim();
    if (!token || !brandId || !name) return;
    setCatalogNotice("");
    setCatalogBusy(true);
    try {
      const res = await fetch(`${API_URL}/admin/car-brands/${brandId}/models`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ name }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCatalogNotice(typeof body.detail === "string" ? body.detail : "Не удалось добавить модель");
        return;
      }
      const r = await fetch(`${API_URL}/staff/catalog/models?brand_id=${brandId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (r.ok) {
        setModels(await r.json());
      }
      setModelId(String(body.id));
      setGenerationId("");
      setNewModelName("");
      setCatalogNotice("Модель добавлена и выбрана.");
    } finally {
      setCatalogBusy(false);
    }
  }

  async function addCatalogGeneration() {
    const name = newGenName.trim();
    if (!token || !modelId || !name) return;
    setCatalogNotice("");
    setCatalogBusy(true);
    try {
      const res = await fetch(`${API_URL}/admin/car-models/${modelId}/generations`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ name }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCatalogNotice(
          typeof body.detail === "string" ? body.detail : "Не удалось добавить поколение"
        );
        return;
      }
      setGenerations((prev) =>
        [...prev, body].sort((a, b) => a.name.localeCompare(b.name, "ru"))
      );
      setGenerationId(String(body.id));
      setNewGenName("");
      setCatalogNotice("Поколение добавлено и выбрано.");
    } finally {
      setCatalogBusy(false);
    }
  }

  async function submit(e) {
    e.preventDefault();
    setError("");
    if (!brandId || !modelId) {
      setError("Выберите марку и модель");
      return;
    }
    if (files.length > 15) {
      setError("Не более 15 фотографий");
      return;
    }
    const fd = new FormData();
    fd.append("brand_id", brandId);
    fd.append("model_id", modelId);
    fd.append("generation_id", generationId || "");
    fd.append("title", title.trim() || "Автомобиль");
    fd.append("description", description);
    fd.append("year", year);
    fd.append("mileage_km", mileageKm);
    fd.append("engine_volume_cc", engineCc);
    fd.append("horsepower", horsepower);
    fd.append("fuel_type", fuelType);
    fd.append(
      "electric_power_30min_hp",
      needsElectricPower30min(fuelType) ? electricPower30minHp : ""
    );
    fd.append(
      "hybrid_layout",
      needsHybridLayout(fuelType) ? hybridLayout : ""
    );
    fd.append(
      "ice_power_hp",
      needsIcePower(fuelType, hybridLayout) ? icePowerHp : ""
    );
    fd.append("transmission", transmission);
    fd.append("drive_type", driveType);
    fd.append("location_city", city);
    fd.append("price_cny", priceCny);
    fd.append("special_offer_rub", specialOfferRub.trim());
    fd.append("registration_date", registrationDate);
    fd.append("production_date", productionDate);
    fd.append("body_color_slug", bodyColorSlug);
    fd.append("is_new", isNew ? "true" : "false");
    fd.append("is_popular", isPopular ? "1" : "0");
    if (loadedTrimId == null && trimId) {
      fd.append("trim_id", trimId);
    }
    for (const f of files) fd.append("photos", f);
    if (photoIdsToRemove.size > 0) {
      fd.append("remove_photo_ids", [...photoIdsToRemove].join(","));
    }

    setSubmitting(true);
    try {
      const saveUrl = isAdminRole(me.role)
        ? `${API_URL}/admin/cars/${carId}`
        : `${API_URL}/staff/cars/${carId}`;
      const res = await fetch(saveUrl, {
        method: "PUT",
        headers: { Authorization: `Bearer ${token}` },
        body: fd,
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        const d = body.detail;
        let msg = "Не удалось сохранить";
        if (typeof d === "string") msg = d;
        else if (Array.isArray(d)) msg = d.map((x) => x.msg || JSON.stringify(x)).join("; ");
        setError(msg);
        return;
      }
      router.push(publicCarHref(body));
    } finally {
      setSubmitting(false);
    }
  }

  function logout() {
    clearToken({ logout: true });
    router.push("/");
  }

  if (!router.isReady || !carId) {
    return (
      <div className="layout">
        <main className="site-main">
          <div className="container">
            <p className="muted">Загрузка…</p>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="layout">
      <SiteHeader authBarStyle={{display: "flex", gap: 12, alignItems: "center"}}>
          <Link
            href={cardPublicHref || `/cars/${carId}`}
            className="btn btn-ghost btn-sm"
          >
            К карточке
          </Link>
          <HeaderProfileLink token={token} userRole={me?.role} variant="ghost" />
          <button type="button" className="btn btn-ghost btn-sm" onClick={logout}>
            Выйти
          </button>
        </SiteHeader>
      <main className="site-main">
        <div className="container" style={{ maxWidth: 640 }}>
          <h1 className="section-title">Редактирование объявления</h1>
          {isAdminRole(me?.role) ? (
            <p className="muted" style={{ margin: "0 0 1rem", fontSize: "0.9rem", maxWidth: 560 }}>
              Нет нужной марки, модели или поколения в списке? Ниже, под соответствующим полем, можно
              добавить запись в справочник.
            </p>
          ) : null}
          {error && <div className="alert alert--danger">{error}</div>}
          {loadError && <div className="alert alert--danger">{loadError}</div>}
          {!me ? (
            <p className="muted">Загрузка...</p>
          ) : loadError ? null : (
            <form className="panel" onSubmit={submit} style={{ display: "grid", gap: 12 }}>
              <SiteSelectDropdown
                className="site-dropdown--block"
                label="Марка"
                placeholder="—"
                searchable
                value={brandId}
                onChange={(v) => {
                  setBrandId(v);
                  setGenerationId("");
                }}
                options={[
                  { value: "", label: "—" },
                  ...brands.map((b) => ({ value: String(b.id), label: b.name })),
                ]}
              />
              {isAdminRole(me?.role) ? (
                <div
                  className="panel"
                  style={{ padding: "0.75rem 1rem", display: "grid", gap: "0.5rem" }}
                >
                  <span className="muted" style={{ fontSize: "0.85rem" }}>
                    Нет нужной марки? Добавьте в справочник:
                  </span>
                  <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", alignItems: "center" }}>
                    <input
                      className="input"
                      style={{ flex: "1 1 200px", minWidth: 0 }}
                      value={newBrandName}
                      onChange={(e) => setNewBrandName(e.target.value)}
                      placeholder="Название марки"
                      disabled={catalogBusy}
                    />
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={catalogBusy || !newBrandName.trim()}
                      onClick={addCatalogBrand}
                    >
                      Добавить марку
                    </button>
                  </div>
                </div>
              ) : null}
              <SiteSelectDropdown
                className="site-dropdown--block"
                label="Модель"
                placeholder="—"
                searchable
                value={modelId}
                disabled={!brandId}
                onChange={(v) => {
                  setModelId(v);
                  setGenerationId("");
                }}
                options={[
                  { value: "", label: "—" },
                  ...models.map((m) => ({ value: String(m.id), label: m.name })),
                ]}
              />
              {isAdminRole(me?.role) && brandId ? (
                <div
                  className="panel"
                  style={{ padding: "0.75rem 1rem", display: "grid", gap: "0.5rem" }}
                >
                  <span className="muted" style={{ fontSize: "0.85rem" }}>
                    Нет нужной модели? Добавьте в справочник:
                  </span>
                  <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", alignItems: "center" }}>
                    <input
                      className="input"
                      style={{ flex: "1 1 200px", minWidth: 0 }}
                      value={newModelName}
                      onChange={(e) => setNewModelName(e.target.value)}
                      placeholder="Название модели"
                      disabled={catalogBusy}
                    />
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={catalogBusy || !newModelName.trim()}
                      onClick={addCatalogModel}
                    >
                      Добавить модель
                    </button>
                  </div>
                </div>
              ) : null}
              {generations.length > 0 ? (
                <SiteSelectDropdown
                  className="site-dropdown--block"
                  label="Поколение (необязательно)"
                  placeholder="— не выбрано —"
                  searchable
                  value={generationId}
                  onChange={setGenerationId}
                  options={[
                    { value: "", label: "— не выбрано —" },
                    ...generations.map((g) => ({ value: String(g.id), label: g.name })),
                  ]}
                />
              ) : null}
              {isAdminRole(me?.role) && modelId ? (
                <div
                  className="panel"
                  style={{ padding: "0.75rem 1rem", display: "grid", gap: "0.5rem" }}
                >
                  <span className="muted" style={{ fontSize: "0.85rem" }}>
                    Нет нужного поколения? Добавьте в справочник:
                  </span>
                  <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", alignItems: "center" }}>
                    <input
                      className="input"
                      style={{ flex: "1 1 200px", minWidth: 0 }}
                      value={newGenName}
                      onChange={(e) => setNewGenName(e.target.value)}
                      placeholder="Например: VII рестайлинг"
                      disabled={catalogBusy}
                    />
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={catalogBusy || !newGenName.trim()}
                      onClick={addCatalogGeneration}
                    >
                      Добавить поколение
                    </button>
                  </div>
                </div>
              ) : null}
              {!isAdminRole(me?.role) && generations.length === 0 && modelId ? (
                <p className="muted" style={{ margin: 0 }}>
                  Поколение в справочнике для этой модели не задано — объявление будет без привязки к поколению.
                </p>
              ) : null}
              {loadedTrimId == null && trimsLoadError ? (
                <p className="muted" style={{ margin: 0 }}>
                  {trimsLoadError}
                </p>
              ) : null}
              {loadedTrimId == null && !trimsLoadError && trims.length > 0 ? (
                <SiteSelectDropdown
                  className="site-dropdown--block"
                  label="Комплектация"
                  placeholder="— выберите из справочника —"
                  searchable
                  value={trimId}
                  onChange={setTrimId}
                  options={[
                    { value: "", label: "— не выбрана —" },
                    ...trims.map((t) => ({
                      value: String(t.id),
                      label: t.generation_name
                        ? `${t.name_ru} (${t.generation_name})`
                        : t.name_ru,
                    })),
                  ]}
                />
              ) : null}
              {loadedTrimId == null && !trimsLoadError && modelId && trims.length === 0 ? (
                <p className="muted" style={{ margin: 0 }}>
                  Комплектации для этой модели в справочнике пока нет.
                </p>
              ) : null}
              {catalogNotice ? (
                <p className="muted" style={{ margin: 0, fontSize: "0.9rem" }}>
                  {catalogNotice}
                </p>
              ) : null}
              <label className="muted" style={{ display: "grid", gap: 4 }}>
                Заголовок
                <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} />
              </label>
              <label className="muted" style={{ display: "grid", gap: 4 }}>
                Описание
                <textarea
                  className="input"
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </label>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <label className="muted" style={{ display: "grid", gap: 4 }}>
                  Год
                  <input
                    className="input"
                    type="number"
                    required
                    value={year}
                    onChange={(e) => setYear(e.target.value)}
                  />
                </label>
                <label className="muted" style={{ display: "grid", gap: 4 }}>
                  Пробег, км
                  <input
                    className="input"
                    type="number"
                    value={mileageKm}
                    onChange={(e) => setMileageKm(e.target.value)}
                  />
                </label>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <label className="muted" style={{ display: "grid", gap: 4 }}>
                  Объём двигателя, см³
                  <input
                    className="input"
                    type="number"
                    required
                    value={engineCc}
                    onChange={(e) => setEngineCc(e.target.value)}
                  />
                </label>
                <label className="muted" style={{ display: "grid", gap: 4 }}>
                  Мощность (витрина), л.с.
                  <input
                    className="input"
                    type="number"
                    required
                    value={horsepower}
                    onChange={(e) => setHorsepower(e.target.value)}
                  />
                </label>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <SiteSelectDropdown
                  className="site-dropdown--block"
                  label="Топливо"
                  placeholder="— не указано —"
                  value={fuelType}
                  onChange={(v) => {
                    setFuelType(v);
                    if (!needsHybridLayout(v)) {
                      setHybridLayout("");
                      setIcePowerHp("");
                    }
                    if (!needsElectricPower30min(v)) setElectricPower30minHp("");
                  }}
                  options={fuelTypeSelectOptions(fuelType)}
                />
                <label className="muted" style={{ display: "grid", gap: 4 }}>
                  КПП
                  <input
                    className="input"
                    placeholder="AT / MT"
                    value={transmission}
                    onChange={(e) => setTransmission(e.target.value)}
                  />
                </label>
              </div>
              {needsElectricPower30min(fuelType) ? (
                <>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: needsHybridLayout(fuelType) ? "1fr 1fr" : "1fr",
                      gap: 12,
                      alignItems: "start",
                    }}
                  >
                    <label className="muted" style={{ display: "grid", gap: 4 }}>
                      Макс. 30-мин. мощность, л.с.
                      <input
                        className="input"
                        type="number"
                        min={1}
                        value={electricPower30minHp}
                        onChange={(e) => setElectricPower30minHp(e.target.value)}
                        placeholder="для таможни EV/гибрид"
                      />
                    </label>
                    {needsHybridLayout(fuelType) ? (
                      <label className="muted" style={{ display: "grid", gap: 4 }}>
                        Тип гибридной установки
                        <SiteSelectDropdown
                          className="site-dropdown--block"
                          placeholder="— выберите —"
                          value={hybridLayout}
                          onChange={(v) => {
                            setHybridLayout(v);
                            if (String(v || "").trim().toLowerCase() !== "parallel") {
                              setIcePowerHp("");
                            }
                          }}
                          options={[
                            { value: "", label: "— выберите —" },
                            ...HYBRID_LAYOUT_OPTIONS,
                          ]}
                        />
                      </label>
                    ) : null}
                  </div>
                  {needsIcePower(fuelType, hybridLayout) ? (
                    <label className="muted" style={{ display: "grid", gap: 4 }}>
                      Мощность ДВС, л.с.
                      <input
                        className="input"
                        type="number"
                        min={1}
                        value={icePowerHp}
                        onChange={(e) => setIcePowerHp(e.target.value)}
                        placeholder="для параллельного гибрида"
                      />
                    </label>
                  ) : null}
                </>
              ) : null}
              <SiteSelectDropdown
                className="site-dropdown--block"
                label="Привод"
                placeholder="— из комплектации / не указано —"
                value={driveType}
                onChange={setDriveType}
                options={driveTypeSelectOptions(
                  driveType,
                  "— из комплектации / не указано —"
                )}
              />
              <SiteSelectDropdown
                className="site-dropdown--block"
                label="Цвет кузова"
                placeholder="— не указан —"
                searchable
                value={bodyColorSlug}
                onChange={setBodyColorSlug}
                options={[
                  { value: "", label: "— не указан —" },
                  ...bodyColorOptions.map((x) => ({
                    value: x.slug,
                    label: x.label,
                  })),
                ]}
              />
              <label
                className="muted"
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  margin: 0,
                  cursor: "pointer",
                }}
              >
                <input
                  type="checkbox"
                  checked={isPopular}
                  onChange={(e) => setIsPopular(e.target.checked)}
                />
                <span>
                  Показывать на главной в блоке «Популярные модели»
                </span>
              </label>
              <label className={`listing-new-toggle${isNew ? " listing-new-toggle--checked" : ""}`}>
                <input type="checkbox" checked={isNew} onChange={(e) => setIsNew(e.target.checked)} />
                <span><strong>Новый автомобиль</strong><small>Бейдж «Новый», фильтр «Новые» в каталоге и лента на главной</small></span>
              </label>
              <label className="muted" style={{ display: "grid", gap: 4 }}>
                Город
                <input className="input" value={city} onChange={(e) => setCity(e.target.value)} />
              </label>
              <label className="muted" style={{ display: "grid", gap: 4 }}>
                Цена, CNY
                <input
                  className="input"
                  type="number"
                  step="0.01"
                  required
                  value={priceCny}
                  onChange={(e) => setPriceCny(e.target.value)}
                />
              </label>
              <label className="muted" style={{ display: "grid", gap: 4 }}>
                Цена спецпредложение, ₽ под ключ
                <input
                  className="input"
                  type="number"
                  step="1"
                  min="0"
                  placeholder="пусто = без акции"
                  value={specialOfferRub}
                  onChange={(e) => setSpecialOfferRub(e.target.value)}
                />
                <span className="muted" style={{ fontSize: "0.85em" }}>
                  Если заполнить — на сайте зачеркнётся расчётная «под ключ» и покажется эта цена. Очистите поле, чтобы снять акцию.
                </span>
              </label>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <label className="muted" style={{ display: "grid", gap: 4 }}>
                  Дата регистрации (текст)
                  <input
                    className="input"
                    placeholder="например 2021-03"
                    value={registrationDate}
                    onChange={(e) => setRegistrationDate(e.target.value)}
                  />
                </label>
                <label className="muted" style={{ display: "grid", gap: 4 }}>
                  Дата производства (текст)
                  <input
                    className="input"
                    placeholder="например 2021-01"
                    value={productionDate}
                    onChange={(e) => setProductionDate(e.target.value)}
                  />
                </label>
              </div>
              {existingPhotos.length > 0 && (
                <div>
                  <span className="muted" style={{ fontWeight: 600, display: "block", marginBottom: 8 }}>
                    Текущие фото ({existingPhotos.length}
                    {photoIdsToRemove.size > 0 ? `, к удалению: ${photoIdsToRemove.size}` : ""})
                  </span>
                  <div className="staff-edit-photos">
                    {existingPhotos.map((p) => {
                      const mark = photoIdsToRemove.has(p.id);
                      return (
                        <div
                          key={p.id}
                          className={`staff-edit-photo-tile${mark ? " staff-edit-photo-tile--marked" : ""}`}
                        >
                          <div className="staff-edit-photo-wrap">
                            <img
                              src={mediaSrc(p.storage_url)}
                              alt=""
                              width={96}
                              height={72}
                              style={{ objectFit: "cover", borderRadius: 6 }}
                            />
                            <button
                              type="button"
                              className={`staff-edit-photo-icon-btn${mark ? " staff-edit-photo-icon-btn--undo" : ""}`}
                              title={mark ? "Вернуть фото" : "Удалить фото"}
                              aria-label={mark ? "Вернуть фото в объявление" : "Удалить фото из объявления"}
                              onClick={() =>
                                setPhotoIdsToRemove((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(p.id)) next.delete(p.id);
                                  else next.add(p.id);
                                  return next;
                                })
                              }
                            >
                              {mark ? <IconUndo /> : <IconTrash />}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
              <label className="muted" style={{ display: "grid", gap: 4 }}>
                Новые фотографии (необязательно; до 15, до 10 МБ каждая — заменят все текущие)
                <input
                  className="input"
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  multiple
                  onChange={(e) => setFiles(Array.from(e.target.files || []))}
                />
              </label>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? "Сохранение…" : "Сохранить"}
              </button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
