import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/router";

import HeaderProfileLink from "../../components/HeaderProfileLink";
import SiteSelectDropdown from "../../components/SiteSelectDropdown";
import { clearToken, getStoredToken } from "../../lib/auth";
import { publicCarHref } from "../../lib/carRoutes";
import {
  fuelTypeSelectOptions,
  needsElectricPower30min,
  needsHybridLayout,
  needsIcePower,
  HYBRID_LAYOUT_OPTIONS,
} from "../../lib/fuelTypes";
import { driveTypeSelectOptions } from "../../lib/driveTypes";
import { canCreateListings, isAdminRole } from "../../lib/roles";
import SiteHeader from "../../components/SiteHeader";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export default function StaffNewListingPage() {
  const router = useRouter();
  const [token, setToken] = useState("");
  const [me, setMe] = useState(null);
  const [brands, setBrands] = useState([]);
  const [models, setModels] = useState([]);
  const [brandId, setBrandId] = useState("");
  const [modelId, setModelId] = useState("");
  const [generations, setGenerations] = useState([]);
  const [generationId, setGenerationId] = useState("");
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
  const [bodyColorOptions, setBodyColorOptions] = useState([]);
  const [files, setFiles] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [catalogBusy, setCatalogBusy] = useState(false);
  const [newBrandName, setNewBrandName] = useState("");
  const [newModelName, setNewModelName] = useState("");
  const [newGenName, setNewGenName] = useState("");
  const [catalogNotice, setCatalogNotice] = useState("");

  useEffect(() => {
    const t = getStoredToken();
    if (!t) {
      router.push("/auth?next=/staff/new-listing");
      return;
    }
    setToken(t);
    (async () => {
      const res = await fetch(`${API_URL}/auth/me`, { headers: { Authorization: `Bearer ${t}` } });
      if (!res.ok) {
        clearToken();
        router.push("/auth?next=/staff/new-listing");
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
  }, []);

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
    if (!token || !brandId) {
      setModels([]);
      setModelId("");
      setGenerations([]);
      setGenerationId("");
      return;
    }
    (async () => {
      const r = await fetch(`${API_URL}/staff/catalog/models?brand_id=${brandId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (r.ok) {
        const list = await r.json();
        setModels(list);
        setModelId(list[0]?.id ? String(list[0].id) : "");
        setGenerations([]);
        setGenerationId("");
      }
    })();
  }, [token, brandId]);

  useEffect(() => {
    if (!token || !modelId) {
      setGenerations([]);
      setGenerationId("");
      return;
    }
    setGenerationId("");
    (async () => {
      const r = await fetch(`${API_URL}/staff/catalog/generations?model_id=${modelId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (r.ok) setGenerations(await r.json());
    })();
  }, [token, modelId]);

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
    setMessage("");
    if (!brandId || !modelId) {
      setError("Выберите марку и модель");
      return;
    }
    if (!files.length) {
      setError("Добавьте хотя бы одно фото");
      return;
    }
    const fd = new FormData();
    fd.append("brand_id", brandId);
    fd.append("model_id", modelId);
    if (generationId) fd.append("generation_id", generationId);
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
    for (const f of files) fd.append("photos", f);

    setSubmitting(true);
    try {
      const res = await fetch(`${API_URL}/staff/cars`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: fd,
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        const d = body.detail;
        let msg = "Не удалось создать объявление";
        if (typeof d === "string") msg = d;
        else if (Array.isArray(d)) msg = d.map((x) => x.msg || JSON.stringify(x)).join("; ");
        setError(msg);
        return;
      }
      setMessage("Объявление опубликовано");
      router.push(publicCarHref(body));
    } finally {
      setSubmitting(false);
    }
  }

  function logout() {
    clearToken({ logout: true });
    router.push("/");
  }

  return (
    <div className="layout">
      <SiteHeader authBarStyle={{display: "flex", gap: 12, alignItems: "center"}}>
          <HeaderProfileLink token={token} userRole={me?.role} variant="ghost" />
          <button type="button" className="btn btn-ghost btn-sm" onClick={logout}>
            Выйти
          </button>
        </SiteHeader>
      <main className="site-main">
        <div className="container" style={{ maxWidth: 640 }}>
          <h1 className="section-title">Новое объявление</h1>
          {isAdminRole(me?.role) ? (
            <p className="muted" style={{ margin: "0 0 1rem", fontSize: "0.9rem", maxWidth: 560 }}>
              Нет нужной марки, модели или поколения в списке? Ниже, под соответствующим полем, можно
              добавить запись в справочник.
            </p>
          ) : null}
          {message && <div className="alert alert--success">{message}</div>}
          {error && <div className="alert alert--danger">{error}</div>}
          {!me ? (
            <p className="muted">Загрузка...</p>
          ) : (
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
                placeholder="— не указано —"
                value={driveType}
                onChange={setDriveType}
                options={driveTypeSelectOptions(driveType)}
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
                  Если заполнить — на сайте зачеркнётся расчётная «под ключ» и покажется эта цена.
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
              <label className="muted" style={{ display: "grid", gap: 4 }}>
                Фотографии (до 15, до 10 МБ каждая)
                <input
                  className="input"
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  multiple
                  required
                  onChange={(e) => setFiles(Array.from(e.target.files || []))}
                />
              </label>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? "Публикация…" : "Опубликовать"}
              </button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
