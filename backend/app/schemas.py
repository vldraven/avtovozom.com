from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, model_validator


class CarPhotoOut(BaseModel):
    id: int
    storage_url: str
    sort_order: int

    class Config:
        from_attributes = True


class CbrSnapshot(BaseModel):
    """Расчётный курс юаня на дату rate_date."""

    rub_per_cny: float
    rate_date: str


class FreeCalculatorLink(BaseModel):
    title: str
    url: str
    description: str = ""


class CarPricingGuideOut(BaseModel):
    """
    Цена в Китае в ₽ по расчётному курсу + сводка параметров и ссылки на бесплатные онлайн-калькуляторы.
    Платные API не используются.
    """

    cbr_rub_per_cny: float
    cbr_date: str
    rub_china: float
    params_lines: list[str]
    calculator_links: list[FreeCalculatorLink]
    disclaimer: str


class CarPriceBreakdownItemOut(BaseModel):
    key: str
    label: str
    amount_rub: float
    description: str = ""


class CarPriceBreakdownOut(BaseModel):
    total_rub: float
    owner_type: str
    age_group: str
    engine_type_calc: str
    components: list[CarPriceBreakdownItemOut]


class CarTrimItemOut(BaseModel):
    name: str
    value: str


class CarTrimSectionOut(BaseModel):
    group: str
    items: list[CarTrimItemOut]


class CarTrimOut(BaseModel):
    id: int
    name_ru: str
    sections: list[CarTrimSectionOut]
    param_sections: list[CarTrimSectionOut] = []
    """Двигатель и габариты из Autohome (param), для блока «Характеристики»."""


class CarTrimBriefOut(BaseModel):
    id: int
    name_ru: str
    generation_id: int | None = None
    generation_name: str | None = None


class TrimSpecDocumentIn(BaseModel):
    """Каноническое описание комплектации на русском."""

    version: int = 1
    sections: list[CarTrimSectionOut] = Field(default_factory=list)
    param_sections: list[CarTrimSectionOut] = Field(default_factory=list)


class AdminTrimSpecUpdateIn(BaseModel):
    name_ru: str | None = Field(default=None, max_length=256)
    spec: TrimSpecDocumentIn
    source: str = Field(default="manual", max_length=32)


class CarOut(BaseModel):
    id: int
    brand_id: int
    model_id: int
    generation_id: int | None = None
    """Поколение в справочнике; null — не привязано к поколению."""
    brand_slug: str = ""
    """Сегмент URL каталога для марки (совпадает с /catalog/tree)."""
    model_slug: str = ""
    """Сегмент URL каталога для модели внутри марки."""
    generation_slug: str = ""
    """Сегмент URL для страницы поколения (/catalog/марка/модель/поколение)."""
    generation: str | None = None
    """Название поколения для отображения."""
    created_by_user_id: int | None = None
    """Автор ручного объявления; null у карточек с парсера."""
    has_public_dealer_profile: bool = False
    """True, если автор — дилер и есть публичная страница /dealers/{id}."""
    title: str
    description: str
    year: int
    mileage_km: int | None = None
    engine_volume_cc: int
    horsepower: int
    ice_power_hp: int | None = None
    """Мощность ДВС, л.с. (параллельный гибрид)."""
    electric_power_30min_hp: int | None = None
    """Максимальная 30-минутная мощность электромотора(ов), л.с. (электро / гибрид)."""
    hybrid_layout: str | None = None
    """sequential | parallel; только для гибридов."""
    fuel_type: str | None = None
    transmission: str | None = None
    drive_type: str | None = None
    """Ручной привод; если задан — приоритетнее «Привод» из комплектации."""
    body_color_slug: str | None = None
    """Ключ цвета (white/black/…); null — не указан."""
    body_color_label: str | None = None
    """Подпись на русском для отображения (по slug)."""
    location_city: str | None = None
    price_cny: float
    registration_date: str | None = None
    production_date: str | None = None
    brand: str
    model: str
    photos: list[CarPhotoOut]
    rub_china: float | None = None
    """Цена в Китае в ₽ по расчётному курсу (за 1 CNY см. cbr в списке или pricing_guide)."""
    pricing_guide: CarPricingGuideOut | None = None
    """Курс, сводка для калькуляторов и ссылки — только в GET /cars/{id}."""
    price_breakdown: CarPriceBreakdownOut | None = None
    """Ориентировочная детализация итоговой цены в РФ."""
    estimated_total_rub: float | None = None
    """Ориентировочный итог в ₽ (как в разборе по строкам) без детализации; для листингов, когда price_breakdown не считаем."""
    special_offer_rub: float | None = None
    """Ручная акционная цена «под ключ» в ₽; если задана — показывается вместо estimated_total_rub."""
    trim_id: int | None = None
    """Ссылка на справочник комплектаций; для формы редактирования."""
    trim: CarTrimOut | None = None
    """Комплектация из справочника Autohome; заполняется на карточке объявления."""
    is_popular: bool = False
    """Показывать в блоке «Популярные модели» на главной."""
    is_new: bool = False
    """Новый автомобиль; отдельный признак, не зависящий от пробега."""
    updated_at: datetime | None = None
    """Дата последнего обновления объявления (для <lastmod> в sitemap)."""


class CarsListOut(BaseModel):
    items: list[CarOut]
    total: int
    cbr: CbrSnapshot | None = None
    cbr_error: str | None = None


class FavoriteIdsOut(BaseModel):
    car_ids: list[int] = Field(default_factory=list)


class FavoriteActionOut(BaseModel):
    favorited: bool


class BodyColorOptionOut(BaseModel):
    """Элемент выпадающего списка «цвет кузова» (создание/редактирование объявления)."""

    slug: str
    label: str


class CarBrandBriefOut(BaseModel):
    id: int
    name: str
    logo_storage_url: str | None = None
    quick_filter_rank: int | None = None
    is_popular: bool = False

    class Config:
        from_attributes = True


class CarBrandUpdateIn(BaseModel):
    """Частичное обновление марки (только переданные поля)."""

    name: str | None = Field(default=None, min_length=1, max_length=128)
    quick_filter_rank: int | None = None
    is_popular: bool | None = None


class CarModelBriefOut(BaseModel):
    id: int
    brand_id: int
    name: str
    is_popular: bool = False

    class Config:
        from_attributes = True


class CarModelUpdateIn(BaseModel):
    """Частичное обновление модели (только переданные поля)."""

    name: str | None = Field(default=None, min_length=1, max_length=128)
    is_popular: bool | None = None


class CatalogBrandOut(BaseModel):
    """Публичный каталог марок (как витрина на главной)."""

    id: int
    name: str
    slug: str = ""
    listings_count: int = 0
    models_with_listings: int = 0
    logo_storage_url: str | None = None
    quick_filter_rank: int | None = None
    is_popular: bool = False


class CatalogModelOut(BaseModel):
    id: int
    brand_id: int
    name: str
    slug: str = ""
    listings_count: int = 0
    is_popular: bool = False


class CatalogTreeGenerationOut(BaseModel):
    id: int
    name: str
    slug: str
    listings_count: int = 0


class CatalogTreeModelOut(BaseModel):
    id: int
    name: str
    slug: str
    listings_count: int = 0
    is_popular: bool = False
    generations: list[CatalogTreeGenerationOut] = Field(default_factory=list)


class CatalogTreeBrandOut(BaseModel):
    id: int
    name: str
    slug: str
    listings_count: int = 0
    models_with_listings: int = 0
    is_popular: bool = False
    models: list[CatalogTreeModelOut]


class CarGenerationCreateIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=160)


class CarBrandCreateIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=128)


class CarModelCreateIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=128)


class CreateRequestIn(BaseModel):
    user_name: str | None = None
    user_contact: str | None = None
    car_id: int
    comment: str = ""
    promo_code: str = ""


class PublicRequestLeadIn(BaseModel):
    """Заявка без входа: контакты + под капотом создание неподтверждённого аккаунта и код на email."""

    email: str
    phone: str = ""
    full_name: str = ""
    car_id: int
    comment: str = ""
    pd_consent: bool = False
    terms_accepted: bool = False
    consent_version: str = ""
    promo_code: str = ""


class PublicRequestLeadOut(BaseModel):
    ok: bool = True
    request_id: int
    platform_chat_id: int | None = None
    message: str


class FreeformRequestLeadIn(BaseModel):
    email: str
    phone: str = ""
    full_name: str = ""
    comment: str
    pd_consent: bool = False
    terms_accepted: bool = False
    consent_version: str = ""
    promo_code: str = ""


class FreeformRequestLeadOut(BaseModel):
    ok: bool = True
    message: str


class CalculationRequestOut(BaseModel):
    id: int
    user_name: str
    user_contact: str
    car_id: int | None = None
    comment: str
    status: str
    source: str = "website"
    promo_code: str = ""
    created_at: datetime
    platform_chat_id: int | None = None

    class Config:
        from_attributes = True


class DealerOfferCreateIn(BaseModel):
    total_price: float
    currency: str = "USD"
    eta_days: int = 30
    terms_text: str = ""


class DealerOfferOut(BaseModel):
    id: int
    request_id: int
    dealer_user_id: int
    total_price: float
    currency: str
    eta_days: int
    terms_text: str
    status: str
    created_at: datetime
    chat_id: int | None = None

    class Config:
        from_attributes = True


class OpenChatOut(BaseModel):
    chat_id: int


class CalculationRequestDealerOut(BaseModel):
    """Открытая заявка в кабинете дилера: авто, комментарий клиента, своё предложение и чат."""

    id: int
    user_name: str
    user_contact: str
    car_id: int | None = None
    comment: str
    status: str
    source: str = "website"
    promo_code: str = ""
    created_at: datetime
    car_title: str
    car_brand: str
    car_model: str
    car_year: int | None = None
    car_thumb_url: str | None = None
    my_offer: DealerOfferOut | None = None
    chat_id: int | None = None
    client_has_account: bool = True
    """False — гостевая заявка без user_id; чат с клиентом на платформе невозможен."""


class CalculationRequestMyOut(BaseModel):
    """Заявка клиента с данными авто и предложениями дилеров (GET /requests/my)."""

    id: int
    user_name: str
    user_contact: str
    car_id: int | None = None
    comment: str
    status: str
    source: str = "website"
    promo_code: str = ""
    created_at: datetime
    car_title: str
    car_brand: str
    car_model: str
    car_year: int | None = None
    car_thumb_url: str | None = None
    offers: list[DealerOfferOut] = Field(default_factory=list)
    unread_offers_count: int = 0
    """Число расчётов дилеров, появившихся после последнего просмотра клиентом."""
    platform_chat_id: int | None = None


class AdminCalculationRequestOut(CalculationRequestMyOut):
    """Заявка для админ-раздела: email клиента и ссылка на объявление."""

    client_email: str | None = None
    client_user_id: int | None = None
    car_page_url: str | None = None


class AdminUserOut(BaseModel):
    id: int
    email: str
    phone: str | None = None
    full_name: str
    display_name: str = ""
    company_name: str | None = None
    role: str
    is_active: bool
    email_verified: bool


class AdminUserCreateIn(BaseModel):
    email: str
    password: str | None = None
    phone: str | None = None
    full_name: str = ""
    role: str = "user"


class AdminUserUpdateIn(BaseModel):
    email: str | None = None
    phone: str | None = None
    full_name: str | None = None
    display_name: str | None = None
    company_name: str | None = None
    role: str | None = None
    is_active: bool | None = None


class AdminUserCreateResultOut(BaseModel):
    user: AdminUserOut
    generated_password: str | None = None


class AdminPasswordResetOut(BaseModel):
    new_password: str


class CustomsCalcConfigOut(BaseModel):
    config_yaml: str
    util_coefficients_individual: str | None = None
    util_coefficients_company: str | None = None
    additional_expenses_json: str | None = None
    updated_at: datetime | None = None


class CustomsCalcConfigIn(BaseModel):
    config_yaml: str
    util_coefficients_individual: str | None = None
    util_coefficients_company: str | None = None
    additional_expenses_json: str | None = None


class UtilCoeffDefaultsOut(BaseModel):
    individual: str
    company: str


class CustomsCalcEstimateIn(BaseModel):
    age: str = Field(..., description="new|1-3|3-5|5-7|over_7")
    engine_capacity: int = Field(..., ge=0, le=20000, description="Для электро и последовательного гибрида допускается 0.")
    engine_type: str = Field(..., description="gasoline|diesel|electric|hybrid")
    power: int = Field(
        ...,
        ge=1,
        le=3000,
        description="Для электро и последовательного гибрида — максимальная 30-минутная мощность, л.с. Для параллельного — мощность ДВС.",
    )
    price: float = Field(..., gt=0, le=1_000_000_000)
    owner_type: str = Field(..., description="individual|company")
    currency: str = Field(..., min_length=3, max_length=3)
    hybrid_layout: str | None = Field(
        default=None,
        description="Для гибрида: sequential (ДВС только генератор) или parallel (ДВС крутит колёса). Без поля гибрид считается параллельным.",
    )
    electric_power_hp: int | None = Field(
        default=None,
        ge=0,
        le=3000,
        description="Параллельный гибрид: максимальная 30-минутная мощность электромотора, л.с.",
    )

    @model_validator(mode="after")
    def validate_engine_capacity_for_type(self) -> "CustomsCalcEstimateIn":
        et = (self.engine_type or "").strip().lower()
        layout = (self.hybrid_layout or "").strip().lower()
        if et == "hybrid" and layout not in ("", "parallel", "sequential"):
            raise ValueError("Для гибрида укажите тип силовой установки: parallel или sequential.")
        if et == "electric" or (et == "hybrid" and layout == "sequential"):
            return self
        if self.engine_capacity < 50:
            raise ValueError("Для бензина, дизеля и параллельного гибрида укажите объём двигателя не менее 50 см³.")
        return self


class CustomsCalcEtcContext(BaseModel):
    """Расшифровка ETC: для физлица — пошлина по возрасту и утилизация; для юрлица — справка по YAML."""

    age: str
    engine_type: str
    engine_capacity_cc: int
    customs_value_rub: float | None = None
    customs_value_eur: float | None = None
    duty_mode: str = ""
    duty_percent: float | None = None
    duty_min_eur_per_cc: float | None = None
    rate_per_cc_eur: float | None = None
    duty_rub: float | None = None
    utilization_fee_rub: float | None = None
    recycling_fee_rub: float | None = None
    clearance_fee_rub: float | None = None
    util_fee_rub: float | None = None
    utilization_mode: str | None = Field(
        default=None,
        description="Как считался утилизационный сбор: flat_le_hp, high_hp_scaled_by_cc, …",
    )
    hint: str = Field(
        default="",
        description="Подсказка по конфигу или режиму расчёта.",
    )


class CustomsCalcSummary(BaseModel):
    """Краткая разбивка для витрины: цена авто, оформление, пошлина, утилизация, итого."""

    car_price_rub: float = Field(..., description="Стоимость авто в ₽ по курсу расчёта (таможенная стоимость)")
    clearance_fee_rub: float = Field(..., description="Таможенное оформление (сбор), ₽")
    duty_rub: float = Field(..., description="Таможенная пошлина (для юрлица при необходимости включает акциз и НДС в одной сумме)")
    utilization_fee_rub: float = Field(..., description="Утилизационный сбор, ₽")
    payments_rub: float = Field(..., description="Сумма таможенных платежей без стоимости авто, ₽")
    total_rub: float = Field(..., description="Итого: стоимость авто + таможенные платежи, ₽")
    excise_rub: float | None = Field(default=None, description="Акциз, ₽. Пусто, если он уже внутри единой ставки.")
    vat_rub: float | None = Field(default=None, description="НДС, ₽. Пусто, если он уже внутри единой ставки.")
    payment_scheme: str = Field(
        default="unified",
        description="aggregate — пошлина, акциз и НДС отдельно; unified — единая ставка физлица; company_split — оценка пошлины юрлица плюс акциз и НДС.",
    )
    detail_note: str = Field(default="", description="Как посчитаны мощность и состав платежей.")
    power_hp_for_fees: int | None = Field(
        default=None,
        description="Мощность, от которой посчитаны акциз и утильсбор, л.с.",
    )


class CustomsCalcEstimateOut(BaseModel):
    etc: dict
    ctp: dict
    disclaimer: str
    primary_mode: str = Field(
        default="etc",
        description="Какой блок ориентировать на выбранный тип ввоза: etc (физлицо) или ctp (юрлицо).",
    )
    calculation_note: str = Field(
        default="",
        description="Кратко: что изменено относительно сырого tks-api (ступени сбора, физлицо).",
    )
    etc_context: CustomsCalcEtcContext | None = Field(
        default=None,
        description="Расшифровка ETC: возраст, ставка из конфига, компоненты — чтобы было видно, что возраст учтён.",
    )
    summary: CustomsCalcSummary | None = Field(
        default=None,
        description="Упрощённая разбивка платежей для пользователя.",
    )


class ModelWhitelistItem(BaseModel):
    model_id: int
    enabled: bool


class CarModelCatalogIn(BaseModel):
    """URL страницы серии на che168 для парсинга списка объявлений."""
    che168_url: str | None = None


class ParserImportListingIn(BaseModel):
    """Разовый импорт одной карточки: ссылка на объявление (che168, global.che168 или dongchedi)."""
    model_id: int
    che168_url: str
    marketplace: Literal["che168", "global_che168", "dongchedi"] = "che168"
    generation_id: int | None = None


class ParseJobOut(BaseModel):
    id: int
    type: str
    status: str
    started_at: datetime | None
    finished_at: datetime | None
    total_processed: int
    total_created: int
    total_updated: int
    total_errors: int
    message: str
    cancel_requested: bool = False
    import_model_id: int | None = None
    """Для type=import_one — модель в справочнике."""
    import_detail_url: str | None = None
    """Для type=import_one — исходная ссылка на объявление che168."""
    import_generation_id: int | None = None
    """Для type=import_one — выбранное поколение (необязательно)."""

    class Config:
        from_attributes = True


class ImportPlanItemIn(BaseModel):
    id: str | None = None
    """client_key строки (UUID)."""
    marketplace: Literal["che168", "global_che168", "dongchedi"] = "che168"
    brand_id: int | None = None
    brand_name: str = ""
    model_id: int | None = None
    model_name: str = ""
    generation_id: int | None = None
    generation_name: str = ""
    url: str = ""
    status: str | None = None
    attempts: int | None = None
    message: str | None = None
    job_id: int | None = None


class ImportPlanItemOut(BaseModel):
    id: str
    marketplace: str
    brand_id: str
    brand_name: str
    model_id: str
    model_name: str
    generation_id: str
    generation_name: str
    url: str
    status: str
    attempts: int
    message: str
    job_id: int | None = None

    class Config:
        from_attributes = True


class ImportPlanOut(BaseModel):
    status: str
    running: bool
    banner: str
    error: str
    max_retries: int
    updated_at: datetime | None = None
    rows: list[ImportPlanItemOut]


class ImportPlanPutIn(BaseModel):
    rows: list[ImportPlanItemIn] = Field(default_factory=list)


class TelegramComposePhotoOut(BaseModel):
    id: int
    storage_url: str
    sort_order: int
    absolute_url: str


class TelegramComposeOut(BaseModel):
    car_id: int
    title: str
    brand: str
    model: str
    generation: str | None = None
    year: int
    mileage_km: int | None = None
    engine_volume_cc: int
    horsepower: int
    fuel_type: str | None = None
    transmission: str | None = None
    location_city: str | None = None
    price_cny: float
    description: str
    rub_china: float | None = None
    estimated_total_rub: float | None = None
    canonical_path: str
    canonical_web_url: str
    photos: list[TelegramComposePhotoOut]


class TelegramAiDraftIn(BaseModel):
    style_hint: str | None = Field(default=None, max_length=2000)
    selected_photo_ids: list[int] = Field(default_factory=list)

    @model_validator(mode="after")
    def _cap_selected_photos(self) -> TelegramAiDraftIn:
        if len(self.selected_photo_ids) > 15:
            raise ValueError("selected_photo_ids: не более 15")
        return self


class TelegramAiDraftOut(BaseModel):
    ok: bool
    text: str = ""
    detail: str | None = None


class TelegramPublishIn(BaseModel):
    text: str = Field(..., min_length=1, max_length=12000)
    photo_ids: list[int] = Field(default_factory=list)

    @model_validator(mode="after")
    def _cap_photo_ids(self) -> TelegramPublishIn:
        if len(self.photo_ids) > 10:
            raise ValueError("photo_ids: не более 10 для одного поста в Telegram")
        return self


class TelegramPublishOut(BaseModel):
    ok: bool
    detail: str | None = None
    n8n: dict | None = None


class AvitoComposePhotoOut(BaseModel):
    id: int
    storage_url: str
    sort_order: int
    absolute_url: str


class AvitoPublicationOut(BaseModel):
    status: str
    feed_ad_id: str
    avito_item_id: int | None = None
    avito_url: str | None = None
    last_error: str | None = None
    published_at: str | None = None


class AvitoComposeOut(BaseModel):
    car_id: int
    title: str
    brand: str
    model: str
    generation: str | None = None
    year: int
    mileage_km: int | None = None
    engine_volume_cc: int
    horsepower: int
    fuel_type: str | None = None
    transmission: str | None = None
    location_city: str | None = None
    price_cny: float
    description: str
    rub_china: float | None = None
    estimated_total_rub: float | None = None
    canonical_path: str
    canonical_web_url: str
    photos: list[AvitoComposePhotoOut]
    defaults: dict[str, str]
    options: dict[str, list[str]]
    mapped: dict[str, str | None]
    warnings: list[str]
    avito_configured: bool
    publication: AvitoPublicationOut | None = None


class AvitoPublishIn(BaseModel):
    description: str = Field(..., min_length=1, max_length=12000)
    region: str = Field(..., min_length=1, max_length=128)
    car_type: str = Field(..., min_length=1, max_length=64)
    body_type: str = Field(..., min_length=1, max_length=64)
    drive_type: str = Field(..., min_length=1, max_length=64)
    contact_phone: str = Field(..., min_length=5, max_length=32)
    make: str = Field(..., min_length=1, max_length=128)
    model: str = Field(..., min_length=1, max_length=128)
    photo_ids: list[int] = Field(default_factory=list)
    price_rub: int | None = Field(default=None, ge=0)

    @model_validator(mode="after")
    def _cap_photo_ids(self) -> AvitoPublishIn:
        if len(self.photo_ids) > 20:
            raise ValueError("photo_ids: не более 20 для Avito")
        return self


class AvitoPublishOut(BaseModel):
    ok: bool
    detail: str | None = None
    feed_ad_id: str | None = None
    publication_status: str | None = None


class VkComposePhotoOut(BaseModel):
    id: int
    storage_url: str
    sort_order: int
    absolute_url: str


class VkPublicationOut(BaseModel):
    status: str
    vk_post_id: int | None = None
    vk_url: str | None = None
    last_error: str | None = None
    published_at: str | None = None
    last_text_preview: str | None = None


class VkComposeOut(BaseModel):
    car_id: int
    title: str
    brand: str
    model: str
    generation: str | None = None
    year: int
    mileage_km: int | None = None
    engine_volume_cc: int
    horsepower: int
    fuel_type: str | None = None
    transmission: str | None = None
    location_city: str | None = None
    price_cny: float
    description: str
    rub_china: float | None = None
    estimated_total_rub: float | None = None
    canonical_path: str
    canonical_web_url: str
    photos: list[VkComposePhotoOut]
    default_text: str = ""
    max_photos: int = 10
    vk_configured: bool = False
    publication: VkPublicationOut | None = None


class VkUserTokenStatusOut(BaseModel):
    configured: bool = False
    source: str | None = None
    preview: str = ""
    expires_at: str | None = None
    expired: bool = False
    oauth_url: str = ""
    oauth_redirect_uri: str = ""
    oauth_mode: str = ""
    vk_group_configured: bool = False


class VkUserTokenIn(BaseModel):
    token: str = Field(..., min_length=0, max_length=4000)
    expires_in: int | None = Field(default=86400, ge=0, le=366 * 24 * 3600)


class VkUserTokenSaveOut(BaseModel):
    ok: bool = True
    status: VkUserTokenStatusOut


class VkOAuthStartIn(BaseModel):
    return_to: str | None = Field(default=None, max_length=240)


class VkOAuthStartOut(BaseModel):
    authorize_url: str
    redirect_uri: str
    mode: str


class VkPublishIn(BaseModel):
    text: str = Field(..., min_length=1, max_length=12000)
    photo_ids: list[int] = Field(default_factory=list)
    attach_listing_link: bool = True

    @model_validator(mode="after")
    def _cap_photo_ids(self) -> VkPublishIn:
        if len(self.photo_ids) > 10:
            raise ValueError("photo_ids: не более 10 для одного поста в VK")
        return self


class VkPublishOut(BaseModel):
    ok: bool
    detail: str | None = None
    vk_post_id: int | None = None
    vk_url: str | None = None
    publication_status: str | None = None


class MaxIntegrationStatusOut(BaseModel):
    configured: bool = False
    channel_chat_id_preview: str | None = None


class MaxChatOut(BaseModel):
    chat_id: int | None = None
    title: str | None = None
    type: str | None = None
    status: str | None = None
    link: str | None = None


class MaxChatsListOut(BaseModel):
    chats: list[MaxChatOut] = Field(default_factory=list)


class MaxComposePhotoOut(BaseModel):
    id: int
    storage_url: str
    sort_order: int
    absolute_url: str


class MaxPublicationOut(BaseModel):
    status: str
    max_message_id: int | None = None
    max_url: str | None = None
    last_error: str | None = None
    published_at: str | None = None
    last_text_preview: str | None = None


class MaxComposeOut(BaseModel):
    car_id: int
    title: str
    brand: str
    model: str
    generation: str | None = None
    year: int
    mileage_km: int | None = None
    engine_volume_cc: int
    horsepower: int
    fuel_type: str | None = None
    transmission: str | None = None
    location_city: str | None = None
    price_cny: float
    description: str
    rub_china: float | None = None
    estimated_total_rub: float | None = None
    canonical_path: str
    canonical_web_url: str
    photos: list[MaxComposePhotoOut]
    default_text: str = ""
    max_photos: int = 10
    max_configured: bool = False
    publication: MaxPublicationOut | None = None


class MaxPublishIn(BaseModel):
    text: str = Field(..., min_length=1, max_length=4000)
    photo_ids: list[int] = Field(default_factory=list)
    attach_listing_link: bool = True

    @model_validator(mode="after")
    def _cap_photo_ids(self) -> MaxPublishIn:
        if len(self.photo_ids) > 10:
            raise ValueError("photo_ids: не более 10 для одного поста в MAX")
        return self


class MaxPublishOut(BaseModel):
    ok: bool
    detail: str | None = None
    max_message_id: int | None = None
    max_url: str | None = None
    publication_status: str | None = None


class SocialDigestItemOut(BaseModel):
    car_id: int
    title: str
    brand: str
    model: str
    year: int
    mileage_km: int | None = None
    engine_volume_cc: int | None = None
    horsepower: int | None = None
    fuel_type: str | None = None
    transmission: str | None = None
    estimated_total_rub: float | None = None
    price_label: str = ""
    specs_line: str = ""
    listing_web_url: str = ""
    cover_photo_id: int | None = None
    cover_storage_url: str = ""
    cover_absolute_url: str = ""
    created_at_msk: str = ""
    blurb: str = ""


class SocialDigestComposeOut(BaseModel):
    date_from: str | None = None
    date_to: str | None = None
    period_label: str = ""
    count: int = 0
    items: list[SocialDigestItemOut] = Field(default_factory=list)
    skeleton_text: str = ""
    cover_photo_urls: list[str] = Field(default_factory=list)
    max_cars: int = 10
    max_list: int = 200
    vk_configured: bool = False
    vk_user_configured: bool = False
    vk_user_expired: bool = False


class SocialDigestAiDraftIn(BaseModel):
    date_from: str | None = None
    date_to: str | None = None
    car_ids: list[int] | None = None
    revision: str | None = Field(default=None, max_length=4000)


class SocialDigestAiDraftOut(BaseModel):
    ok: bool
    text: str | None = None
    detail: str | None = None
    compose: SocialDigestComposeOut | None = None


class SocialDigestPublishIn(BaseModel):
    text: str = Field(..., min_length=1, max_length=12000)
    car_ids: list[int] = Field(default_factory=list)
    channel_tg: bool = True
    channel_vk: bool = True
    channel_max: bool = True


class SocialDigestPublishOut(BaseModel):
    ok: bool
    detail: str | None = None
    parts: list[str] = Field(default_factory=list)


class AvitoStatusOut(BaseModel):
    ok: bool
    detail: str | None = None
    publication_status: str | None = None
    avito_item_id: int | None = None
    avito_url: str | None = None
    last_error: str | None = None
    item_status: str | None = None
    errors: list[str] = Field(default_factory=list)


class RegisterIn(BaseModel):
    email: str
    phone: str
    full_name: str = ""
    pd_consent: bool = False
    terms_accepted: bool = False
    consent_version: str = ""


class LoginIn(BaseModel):
    """Поле email: адрес почты или номер телефона (цифры; маска допускается)."""

    email: str
    password: str
    device_name: str | None = None


class LoginOtpStartIn(BaseModel):
    email: str = Field(max_length=255)
    pd_consent: bool = Field(default=False, strict=True)
    consent_version: str = ""


class LoginOtpVerifyIn(BaseModel):
    email: str = Field(max_length=255)
    terms_accepted: bool = Field(default=False, strict=True)
    code: str = Field(pattern=r"^[0-9]{6}$")
    device_name: str | None = None


class OtpProfileRequired(BaseModel):
    profile_required: Literal[True] = True
    setup_token: str


class OtpProfileIn(BaseModel):
    setup_token: str = Field(min_length=32, max_length=128)
    full_name: str = Field(max_length=128)
    phone: str = Field(max_length=32)
    pd_consent: bool = Field(strict=True)
    consent_version: str = ""
    device_name: str | None = None


class TokenOut(BaseModel):
    access_token: str
    refresh_token: str | None = None
    token_type: str = "bearer"


class MeOut(BaseModel):
    id: int
    email: str
    phone: str | None = None
    full_name: str
    display_name: str = ""
    company_name: str | None = None
    role: str
    email_verified: bool = True
    must_change_password: bool = False


class RegisterVerifyIn(BaseModel):
    email: str
    code: str


class RegisterStartOut(BaseModel):
    ok: bool
    message: str
    access_token: str | None = None
    refresh_token: str | None = None
    token_type: str = "bearer"


class RefreshTokenIn(BaseModel):
    refresh_token: str
    device_name: str | None = None


class LogoutSessionIn(BaseModel):
    refresh_token: str | None = None


class WebAuthnOptionsIn(BaseModel):
    device_name: str | None = None


class WebAuthnVerifyIn(BaseModel):
    credential: dict
    challenge_id: str
    device_name: str | None = None


class ProfileUpdateIn(BaseModel):
    full_name: str | None = None
    phone: str | None = None
    display_name: str | None = None
    company_name: str | None = None


class DealerPublicProfileOut(BaseModel):
    user_id: int
    display_name: str = ""
    company_name: str | None = None
    headline: str
    listings_total: int
    cars: list[CarOut]


class PasswordChangeIn(BaseModel):
    old_password: str
    new_password: str


class PasswordResetStartIn(BaseModel):
    email: str


class PasswordResetConfirmIn(BaseModel):
    token: str
    new_password: str


class ChatOut(BaseModel):
    id: int
    chat_type: str = "dealer"
    request_id: int | None = None
    user_id: int | None = None
    guest_token: str | None = None
    dealer_user_id: int | None = None
    status: str
    created_at: datetime

    class Config:
        from_attributes = True


class ChatListItemOut(BaseModel):
    """Элемент списка чатов: превью, собеседник, непрочитанные (как в мессенджерах)."""

    id: int
    chat_type: str = "dealer"
    request_id: int | None = None
    user_id: int | None = None
    dealer_user_id: int | None = None
    status: str
    created_at: datetime
    title: str
    peer_role: str
    peer_display: str
    last_message_text: str | None = None
    last_message_at: datetime | None = None
    unread_count: int = 0
    priority_service: bool = False


class ChatMessageOut(BaseModel):
    id: int
    chat_id: int
    sender_user_id: int | None = None
    message_type: str
    text: str | None
    attachment_url: str | None = None
    attachment_original_name: str | None = None
    reply_to_message_id: int | None = None
    reply_quote_text: str | None = None
    is_deleted: bool = False
    created_at: datetime

    class Config:
        from_attributes = True


class GuestChatSendIn(BaseModel):
    guest_token: str | None = None
    text: str = ""
    pd_consent: bool = False
    consent_version: str = ""
    reply_to_message_id: int | None = None


class GuestChatSessionOut(BaseModel):
    guest_token: str
    chat_id: int
    message: ChatMessageOut


class ChatMessageCreateIn(BaseModel):
    text: str = ""


class FaqItemOut(BaseModel):
    id: int
    question: str
    answer: str
    section: str
    sort_order: int
    is_published: bool
    updated_at: datetime | None = None

    class Config:
        from_attributes = True


class FaqItemCreateIn(BaseModel):
    question: str = Field(..., min_length=1, max_length=512)
    answer: str = Field(..., min_length=1)
    section: str = "general"
    sort_order: int | None = None
    is_published: bool = True


class FaqItemUpdateIn(BaseModel):
    question: str | None = Field(default=None, min_length=1, max_length=512)
    answer: str | None = Field(default=None, min_length=1)
    section: str | None = None
    sort_order: int | None = None
    is_published: bool | None = None


class PushDeviceRegisterIn(BaseModel):
    platform: str = Field(..., min_length=2, max_length=16)
    push_token: str = Field(..., min_length=8, max_length=512)
    device_name: str | None = None


class OkOut(BaseModel):
    ok: bool = True
