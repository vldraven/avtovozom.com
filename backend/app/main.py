import os
import secrets
import hashlib
import base64
import json
from typing import Any
import shutil
import time
import uuid
import zlib

from .admin_request_chat import (
    ensure_platform_chat as _ensure_platform_chat_row,
    extract_emails_from_contact,
    find_platform_chat_id,
    link_request_to_client_user,
    platform_chat_mentions_request,
    resolve_request_client_user,
)
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo
from pathlib import Path
from threading import Lock
from urllib.parse import unquote, urlparse

import httpx
from fastapi import (
    BackgroundTasks,
    Depends,
    FastAPI,
    File,
    Form,
    HTTPException,
    Query,
    Request,
    UploadFile,
    status,
)
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import OAuth2PasswordBearer
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from sqlalchemy import and_, case, delete, distinct, func, or_, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload, selectinload
from sqlalchemy.orm.attributes import set_committed_value

from .db import Base, engine, get_db, SessionLocal
from .models import (
    CalculationRequest,
    Car,
    CarBrand,
    CarGeneration,
    CarModel,
    CarPhoto,
    CarTrim,
    Chat,
    ChatMessage,
    DealerOffer,
    FaqItem,
    ImportPlan,
    ImportPlanItem,
    ModelWhitelist,
    CustomsCalcSettings,
    ParseJob,
    Role,
    User,
    OtpRegistration,
    UserFavorite,
    UserPushDevice,
    UserSession,
    UserWebAuthnCredential,
)
from .che168_parser import (
    che168_detail_url_from_source_listing_id,
    enrich_parsed_from_global_carinfo,
    fetch_autohome_spec_id_from_detail_url,
    http_referer_for_request_url,
    marketplace_from_detail_url,
    normalize_import_detail_url,
    parse_che168_detail,
)
from .avito_feed import AvitoComposeOverrides, MAX_AVITO_PHOTOS
from .avito_publish import (
    build_avito_compose_response,
    generate_feed_xml,
    get_publication,
    publish_to_avito,
    refresh_avito_status,
    verify_feed_secret,
)
from .vk_publish import (
    build_vk_compose_response,
    get_vk_publication,
    publish_car_to_vk,
)
from .max_publish import (
    build_max_compose_response,
    get_max_publication,
    max_integration_status,
    publish_car_to_max,
)
from .max_client import MaxApiError, list_bot_chats, load_max_config_from_env
from .listing_compose import build_listing_marketing_compose
from .listing_copy_ru import basic_neutral_description_ru, pick_listing_title, russian_listing_title
from .model_resolver import resolve_model_id_for_listing
from .import_plan_logic import (
    IMPORT_PLAN_MAX_RETRIES,
    ensure_import_plan,
    request_stop_import_plan,
    start_import_plan,
)
from .parser_cancellation import request_cancel
from .parser_logic import run_parser_job
from .indexnow import submit_urls as _indexnow_submit_urls
from .fuel_types import (
    drive_type_from_car_trim,
    fuel_from_car_trim,
    horsepower_from_car_trim,
    normalize_fuel_type_ru,
)
from .transmission_types import normalize_transmission_ru, transmission_from_trim_sections
from .translator_ru import translate_to_ru
from .trim_catalog import migrate_legacy_trim_specs, rebuild_trim_spec_from_source, resolve_trim_for_listing
from .trim_spec_storage import TrimSpecDocument, load_trim_spec_from_row, parse_trim_spec_document, save_trim_spec_to_row
from .trim_display import (
    filter_param_sections_for_card,
    normalize_spec_heading,
    sanitize_config_sections_for_display,
    sanitize_trim_name_ru,
)
from .email_utils import EmailSendError, send_email, smtp_probe
from .faq_sections import normalize_faq_section
from .media_storage import (
    delete_brand_logo_files,
    delete_car_photo_files,
    delete_chat_attachment_dir,
    save_brand_logo,
    save_chat_attachment,
    save_uploaded_car_photos,
)
from .car_pricing import build_cbr_snapshot, build_pricing_guide, rub_china_for_car
from .car_list_filters import (
    apply_fuel_type_filter,
    apply_transmission_filter,
)
from .body_colors import BODY_COLOR_OPTIONS, label_for_slug, slug_from_form
from .catalog_slug import build_catalog_slug_maps, slug_for_generation_url, slugs_for_car
from .engine_volume_util import normalize_passenger_engine_volume_cc
from .customs_calc import ensure_settings_row, run_estimate, validate_config_yaml
from .car_estimates import (
    car_age_group_for_calc as _car_age_group_for_calc,
    car_engine_type_for_calc as _car_engine_type_for_calc,
    clear_stored_estimates,
    compute_estimated_total_rub as _compute_estimated_total_rub,
    ensure_active_estimates_fresh,
    estimate_freshness_key,
    get_etc_customs_rubs as _get_etc_customs_rubs,
    invalidate_etc_estimate_caches as _invalidate_etc_estimate_caches,
    refresh_car_stored_estimate,
    stored_estimate_if_fresh,
    to_rub as _to_rub,
)
from .additional_expenses import (
    default_additional_expenses_json,
    parse_additional_expenses_json,
    validate_additional_expenses_json,
)
from .customs_util_json import (
    build_default_util_json_company,
    build_default_util_json_individual,
    validate_util_company_json,
    validate_util_individual_json,
)
from .schemas import (
    AdminCalculationRequestOut,
    AdminPasswordResetOut,
    AdminUserCreateIn,
    AdminUserCreateResultOut,
    AdminUserOut,
    AdminUserUpdateIn,
    CalculationRequestDealerOut,
    CalculationRequestMyOut,
    CalculationRequestOut,
    ChatMessageOut,
    ChatListItemOut,
    CarBrandBriefOut,
    CarModelBriefOut,
    CatalogBrandOut,
    CatalogModelOut,
    CatalogTreeBrandOut,
    CatalogTreeGenerationOut,
    CatalogTreeModelOut,
    CarBrandCreateIn,
    CarBrandUpdateIn,
    BodyColorOptionOut,
    CarGenerationCreateIn,
    CarModelCreateIn,
    CarModelUpdateIn,
    CarPriceBreakdownItemOut,
    CarPriceBreakdownOut,
    AdminTrimSpecUpdateIn,
    CarTrimBriefOut,
    CarTrimOut,
    CbrSnapshot,
    CarOut,
    CarsListOut,
    CreateRequestIn,
    DealerOfferCreateIn,
    DealerPublicProfileOut,
    FavoriteActionOut,
    FavoriteIdsOut,
    FaqItemCreateIn,
    FaqItemOut,
    FaqItemUpdateIn,
    CustomsCalcConfigIn,
    CustomsCalcConfigOut,
    FreeformRequestLeadIn,
    FreeformRequestLeadOut,
    GuestChatSendIn,
    GuestChatSessionOut,
    UtilCoeffDefaultsOut,
    CustomsCalcEstimateIn,
    CustomsCalcEstimateOut,
    DealerOfferOut,
    LoginIn,
    LoginOtpStartIn,
    LoginOtpVerifyIn,
    OtpProfileIn,
    OtpProfileRequired,
    LogoutSessionIn,
    OpenChatOut,
    OkOut,
    MeOut,
    CarModelCatalogIn,
    ModelWhitelistItem,
    ImportPlanItemIn,
    ImportPlanOut,
    ImportPlanPutIn,
    ParseJobOut,
    ParserImportListingIn,
    PasswordChangeIn,
    AvitoComposeOut,
    AvitoPublishIn,
    AvitoPublishOut,
    AvitoStatusOut,
    TelegramAiDraftIn,
    TelegramAiDraftOut,
    TelegramComposeOut,
    TelegramComposePhotoOut,
    TelegramPublishIn,
    TelegramPublishOut,
    VkComposeOut,
    VkPublishIn,
    VkPublishOut,
    MaxChatsListOut,
    MaxChatOut,
    MaxComposeOut,
    MaxIntegrationStatusOut,
    MaxPublishIn,
    MaxPublishOut,
    SocialDigestAiDraftIn,
    SocialDigestAiDraftOut,
    SocialDigestComposeOut,
    SocialDigestPublishIn,
    SocialDigestPublishOut,
    VkOAuthStartIn,
    VkOAuthStartOut,
    VkUserTokenIn,
    VkUserTokenSaveOut,
    VkUserTokenStatusOut,
    PasswordResetConfirmIn,
    PasswordResetStartIn,
    ProfileUpdateIn,
    PushDeviceRegisterIn,
    PublicRequestLeadIn,
    PublicRequestLeadOut,
    RegisterIn,
    RegisterStartOut,
    RegisterVerifyIn,
    RefreshTokenIn,
    TokenOut,
    WebAuthnOptionsIn,
    WebAuthnVerifyIn,
)
from .security import create_access_token, decode_access_token, hash_password, verify_password
from .seed import seed_initial_data
from .n8n_bot_integration import (
    N8nBotCreateRequestIn,
    N8nBotCreateRequestOut,
    N8nGuestReplyIn,
    N8nGuestReplyOut,
    create_bot_calculation_request,
    post_guest_bot_reply,
    verify_n8n_bot_api_secret,
)
from .agent_api import router as agent_api_router
from .social_agent import router as social_agent_router
from .blog import router as blog_router
from . import login_otp
from .pd_consent import (
    client_ip,
    record_consent,
    router as pd_consent_router,
    validate_processing_consent,
)
from .site_mode import (
    assert_public_intake_open,
    assert_user_allowed,
    router as site_mode_router,
)
from .promo import router as promo_router, ensure_promo_seed
from .n8n_client import (
    guest_chat_ai_webhook_configured,
    n8n_webhook_post,
    trigger_guest_chat_ai,
)
from .push_notify import (
    chat_message_recipient_user_id,
    notify_chat_message,
    notify_new_offer,
)
from .chat_email_notify import (
    schedule_chat_email_notification,
    start_chat_email_notify_worker,
)
from .telegram_notify import (
    notify_calculation_request,
    notify_guest_chat_message,
    notify_guest_chat_started,
    notify_new_calculation_request,
    notify_platform_chat_message,
)

try:
    from webauthn import (
        generate_authentication_options,
        generate_registration_options,
        verify_authentication_response,
        verify_registration_response,
    )
    from webauthn.helpers.structs import (
        AuthenticatorSelectionCriteria,
        AuthenticationCredential,
        PublicKeyCredentialDescriptor,
        RegistrationCredential,
        ResidentKeyRequirement,
        UserVerificationRequirement,
    )
    from webauthn.helpers import options_to_json
    from webauthn.helpers.parse_authentication_credential_json import (
        parse_authentication_credential_json,
    )
    from webauthn.helpers.parse_registration_credential_json import (
        parse_registration_credential_json,
    )
except Exception:  # pragma: no cover - dependency may be absent in local dev until installed.
    generate_authentication_options = None
    generate_registration_options = None
    verify_authentication_response = None
    verify_registration_response = None
    AuthenticatorSelectionCriteria = None
    AuthenticationCredential = None
    PublicKeyCredentialDescriptor = None
    RegistrationCredential = None
    ResidentKeyRequirement = None
    UserVerificationRequirement = None
    options_to_json = None
    parse_registration_credential_json = None
    parse_authentication_credential_json = None

app = FastAPI(title="Avtovozom API", version="0.1.0")
app.include_router(agent_api_router)
app.include_router(social_agent_router)
app.include_router(blog_router)
app.include_router(pd_consent_router)
app.include_router(site_mode_router)
app.include_router(promo_router)
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/auth/login")

origins = os.getenv("CORS_ORIGINS", "http://localhost:3000").split(",")
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

MEDIA_ROOT = Path(os.getenv("MEDIA_ROOT", "/app/media"))
MEDIA_ROOT.mkdir(parents=True, exist_ok=True)

_slug_maps_lock = Lock()
_slug_maps_cached_at = 0.0
_slug_maps_cached: tuple[dict[int, str], dict[tuple[int, int], str]] | None = None
_SLUG_MAPS_TTL_SECONDS = 120.0

# Публичная навигация каталога (brands/tree): один расчёт на воркер, TTL как у Cache-Control.
_catalog_meta_lock = Lock()
_catalog_brands_cached_at = 0.0
_catalog_brands_cached: list[CatalogBrandOut] | None = None
_catalog_tree_cached_at = 0.0
_catalog_tree_cached: list[CatalogTreeBrandOut] | None = None
_CATALOG_META_TTL_SECONDS = 120.0

def _get_cached_slug_maps(db: Session) -> tuple[dict[int, str], dict[tuple[int, int], str]]:
    global _slug_maps_cached_at, _slug_maps_cached
    now = time.monotonic()
    with _slug_maps_lock:
        if _slug_maps_cached is not None and (now - _slug_maps_cached_at) <= _SLUG_MAPS_TTL_SECONDS:
            return _slug_maps_cached
    fresh = build_catalog_slug_maps(db)
    with _slug_maps_lock:
        _slug_maps_cached = fresh
        _slug_maps_cached_at = now
    return fresh


def _invalidate_slug_maps_cache() -> None:
    global _slug_maps_cached, _catalog_brands_cached, _catalog_tree_cached
    with _slug_maps_lock:
        _slug_maps_cached = None
    with _catalog_meta_lock:
        _catalog_brands_cached = None
        _catalog_tree_cached = None


def _invalidate_catalog_meta_cache() -> None:
    """Сброс brands/tree (счётчики лотов) без обязательного сброса slug maps."""
    global _catalog_brands_cached, _catalog_tree_cached
    with _catalog_meta_lock:
        _catalog_brands_cached = None
        _catalog_tree_cached = None


def _build_car_price_breakdown(
    car: Car,
    *,
    row: CustomsCalcSettings,
    cbr: CbrSnapshot | None,
) -> CarPriceBreakdownOut | None:
    if cbr is None:
        return None

    rub_china = float(rub_china_for_car(car, cbr))
    engine_type = _car_engine_type_for_calc(car)
    age_group = _car_age_group_for_calc(car)

    rubs = _get_etc_customs_rubs(car, row)
    if rubs is None:
        return None
    clearance, duty, excise, vat, util = rubs

    extras = parse_additional_expenses_json(row.additional_expenses_json)
    export_raw = extras["export_expenses"]
    russia_raw = extras["russia_expenses"]
    bank_raw = extras["bank_commission"]
    company_raw = extras["company_commission"]

    export_rub = _to_rub(float(export_raw["amount"]), str(export_raw["currency"]), cbr.rub_per_cny)
    russia_rub = _to_rub(float(russia_raw["amount"]), str(russia_raw["currency"]), cbr.rub_per_cny)
    company_rub = _to_rub(float(company_raw["amount"]), str(company_raw["currency"]), cbr.rub_per_cny)
    bank_rub = rub_china * (float(bank_raw["percent"]) / 100.0)

    items = [
        CarPriceBreakdownItemOut(
            key="china_price",
            label="Стоимость в Китае по курсу",
            amount_rub=round(rub_china, 2),
            description=f"{float(car.price_cny):,.0f} ¥ по расчётному курсу".replace(",", " "),
        ),
        CarPriceBreakdownItemOut(
            key="clearance_fee",
            label="Таможенное оформление",
            amount_rub=round(clearance, 2),
            description="Таможенный сбор за оформление.",
        ),
        CarPriceBreakdownItemOut(
            key="duty",
            label="Таможенная пошлина",
            amount_rub=round(duty, 2),
            description="Расчет по параметрам автомобиля и возрастной группе.",
        ),
        *(
            [
                CarPriceBreakdownItemOut(
                    key="excise",
                    label="Акциз",
                    amount_rub=round(excise, 2),
                    description="Ст. 193 НК РФ, по 30-минутной мощности электромотора.",
                )
            ]
            if excise > 0
            else []
        ),
        *(
            [
                CarPriceBreakdownItemOut(
                    key="vat",
                    label="НДС",
                    amount_rub=round(vat, 2),
                    description="22% от таможенной стоимости, пошлины и акциза.",
                )
            ]
            if vat > 0
            else []
        ),
        CarPriceBreakdownItemOut(
            key="utilization_fee",
            label="Утилизационный сбор",
            amount_rub=round(util, 2),
            description="По таблицам коэффициентов, заданным в админке.",
        ),
        CarPriceBreakdownItemOut(
            key="export_expenses",
            label="Расходы в стране экспорта",
            amount_rub=round(export_rub, 2),
            description=str(export_raw["description"]),
        ),
        CarPriceBreakdownItemOut(
            key="russia_expenses",
            label="Расходы в России",
            amount_rub=round(russia_rub, 2),
            description=str(russia_raw["description"]),
        ),
        CarPriceBreakdownItemOut(
            key="bank_commission",
            label="Комиссия банка за перевод",
            amount_rub=round(bank_rub, 2),
            description=str(bank_raw["description"]),
        ),
        CarPriceBreakdownItemOut(
            key="company_commission",
            label="Комиссия компании",
            amount_rub=round(company_rub, 2),
            description=str(company_raw["description"]),
        ),
    ]
    total_rub = sum(float(i.amount_rub) for i in items)
    return CarPriceBreakdownOut(
        total_rub=round(total_rub, 2),
        owner_type="individual",
        age_group=age_group,
        engine_type_calc=engine_type,
        components=items,
    )


def _trim_to_out(trim: CarTrim | None) -> CarTrimOut | None:
    if trim is None:
        return None
    doc = load_trim_spec_from_row(trim)
    sections = sanitize_config_sections_for_display(doc.sections)
    param_sections = filter_param_sections_for_card(doc.param_sections)
    return CarTrimOut(
        id=trim.id,
        name_ru=sanitize_trim_name_ru(trim.name_ru or ""),
        sections=sections,
        param_sections=param_sections,
    )


def _resolve_transmission_out(car: Car, *, include_trim: bool) -> str | None:
    """КПП для API: без иероглифов-мусора; при пустом — из комплектации."""
    t = normalize_transmission_ru(getattr(car, "transmission", None))
    if t:
        return t
    if not include_trim:
        return None
    trim = getattr(car, "trim", None)
    if trim is None:
        return None
    doc = load_trim_spec_from_row(trim)
    return transmission_from_trim_sections(doc.sections, doc.param_sections)


def _optional_special_offer_rub(raw: str | None) -> float | None:
    """Пустая строка → сброс акции; иначе положительное число ₽ «под ключ»."""
    if raw is None:
        return None
    s = str(raw).strip().replace(" ", "").replace("\u00a0", "").replace(",", ".")
    if not s:
        return None
    try:
        value = float(s)
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Некорректная цена спецпредложения") from None
    if value <= 0:
        return None
    return value


def _effective_turnkey_rub_sql():
    """COALESCE(special_offer_rub, estimated_total_rub) для фильтров/сортировки."""
    return func.coalesce(
        case((Car.special_offer_rub > 0, Car.special_offer_rub), else_=None),
        Car.estimated_total_rub,
    )


def _display_turnkey_rub(car: Car, estimated: float | None) -> float | None:
    """Цена «под ключ» для карточки/публикации: акция, иначе расчёт."""
    special = getattr(car, "special_offer_rub", None)
    if special is not None and float(special) > 0:
        return float(special)
    if estimated is not None:
        return float(estimated)
    return None


def _attach_list_photos(
    db: Session,
    cars: list[Car],
    photo_limit: int | None,
) -> None:
    """Подгрузить фото только для страницы списка (не для всех кандидатов).

    При photo_limit — top-N по (sort_order, id) через ROW_NUMBER; иначе все фото
    этих car_id. Не помечает сессию dirty.
    """
    if not cars:
        return
    ids = [c.id for c in cars]
    if photo_limit is not None and photo_limit > 0:
        rn = (
            func.row_number()
            .over(
                partition_by=CarPhoto.car_id,
                order_by=(CarPhoto.sort_order.asc(), CarPhoto.id.asc()),
            )
            .label("rn")
        )
        ranked = (
            select(CarPhoto.id.label("photo_id"), rn)
            .where(CarPhoto.car_id.in_(ids))
            .subquery()
        )
        rows = (
            db.execute(
                select(CarPhoto)
                .join(ranked, CarPhoto.id == ranked.c.photo_id)
                .where(ranked.c.rn <= int(photo_limit))
                .order_by(CarPhoto.car_id, CarPhoto.sort_order, CarPhoto.id)
            )
            .scalars()
            .all()
        )
    else:
        rows = (
            db.execute(
                select(CarPhoto)
                .where(CarPhoto.car_id.in_(ids))
                .order_by(CarPhoto.car_id, CarPhoto.sort_order, CarPhoto.id)
            )
            .scalars()
            .all()
        )
    by_car: dict[int, list[CarPhoto]] = defaultdict(list)
    for photo in rows:
        by_car[photo.car_id].append(photo)
    for car in cars:
        set_committed_value(car, "photos", by_car.get(car.id, []))


def _car_to_out(
    car: Car,
    *,
    cbr: CbrSnapshot | None,
    full_import: bool = False,
    has_public_dealer_profile: bool = False,
    slug_maps: tuple[dict[int, str], dict[tuple[int, int], str]],
    price_breakdown: CarPriceBreakdownOut | None = None,
    estimated_total_rub: float | None = None,
    photo_limit: int | None = None,
    include_trim: bool = False,
    include_description: bool = True,
) -> CarOut:
    rub = round(rub_china_for_car(car, cbr), 2) if cbr is not None else None
    guide = build_pricing_guide(car, cbr) if full_import and cbr is not None else None
    brand_slug, model_slug = slugs_for_car(car, slug_maps[0], slug_maps[1])
    gen = getattr(car, "generation", None)
    gen_slug = (gen.slug if gen is not None else "") or ""
    est = estimated_total_rub
    if est is None and price_breakdown is not None:
        est = float(price_breakdown.total_rub)
    photos_out = car.photos
    if photo_limit is not None and photo_limit > 0 and photos_out:
        photos_out = sorted(photos_out, key=lambda p: (p.sort_order, p.id))[
            :photo_limit
        ]
    # Списки не рендерят description; оставляем текст только если нет horsepower
    # (фронт resolveHorsepower может вытащить л.с. из описания).
    description_out = car.description or ""
    if not include_description:
        hp = getattr(car, "horsepower", None)
        if hp is not None and int(hp) > 0:
            description_out = ""
    return CarOut(
        id=car.id,
        brand_id=car.brand_id,
        model_id=car.model_id,
        generation_id=car.generation_id,
        brand_slug=brand_slug,
        model_slug=model_slug,
        generation_slug=gen_slug,
        generation=(gen.name if gen is not None else None),
        title=car.title,
        description=description_out,
        year=car.year,
        mileage_km=car.mileage_km,
        engine_volume_cc=normalize_passenger_engine_volume_cc(car.engine_volume_cc),
        horsepower=car.horsepower,
        ice_power_hp=getattr(car, "ice_power_hp", None),
        electric_power_30min_hp=getattr(car, "electric_power_30min_hp", None),
        hybrid_layout=getattr(car, "hybrid_layout", None),
        fuel_type=car.fuel_type,
        transmission=_resolve_transmission_out(car, include_trim=include_trim),
        drive_type=getattr(car, "drive_type", None),
        body_color_slug=car.body_color_slug,
        body_color_label=label_for_slug(car.body_color_slug),
        location_city=car.location_city,
        price_cny=car.price_cny,
        registration_date=car.registration_date,
        production_date=car.production_date,
        brand=car.brand.name,
        model=car.model.name,
        created_by_user_id=car.created_by_user_id,
        has_public_dealer_profile=has_public_dealer_profile,
        photos=photos_out,
        rub_china=rub,
        pricing_guide=guide,
        price_breakdown=price_breakdown,
        estimated_total_rub=est,
        special_offer_rub=(
            float(car.special_offer_rub)
            if getattr(car, "special_offer_rub", None) is not None
            and float(car.special_offer_rub) > 0
            else None
        ),
        trim_id=car.trim_id,
        trim=_trim_to_out(getattr(car, "trim", None)) if include_trim else None,
        is_popular=bool(getattr(car, "is_popular", False)),
        is_new=bool(getattr(car, "is_new", False)),
        updated_at=getattr(car, "updated_at", None),
    )


_MEDIA_RESIZE_EXECUTOR = ThreadPoolExecutor(max_workers=2, thread_name_prefix="media-resize")

_MAX_PROXY_IMAGE_BYTES = 15 * 1024 * 1024
_PROXY_UA = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
)


def _allowed_image_proxy_host(host: str) -> bool:
    if not host:
        return False
    h = host.lower()
    if h.endswith(".che168.com") or h == "che168.com":
        return True
    if h.endswith(".autohome.com.cn") or h.endswith("autohome.com.cn"):
        return True
    if "2scimg" in h or "escimg" in h:
        return True
    if "dongchedi" in h or h.endswith(".byteimg.com") or "pstatp.com" in h or "dcarstatic.com" in h:
        return True
    return False


@app.get("/media-proxy")
def media_proxy(url: str = Query(..., max_length=4096)):
    """
    Прокси картинок с che168/autohome: браузер не может загрузить CDN напрямую (hotlink),
    сервер запрашивает изображение с нужным Referer.
    """
    raw = unquote(url).strip()
    parsed = urlparse(raw)
    if parsed.scheme not in ("http", "https"):
        raise HTTPException(status_code=400, detail="Invalid URL scheme")
    if not _allowed_image_proxy_host(parsed.hostname or ""):
        raise HTTPException(status_code=400, detail="Host not allowed for image proxy")
    headers = {
        "User-Agent": _PROXY_UA,
        "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
        "Referer": http_referer_for_request_url(raw),
        "Accept-Language": "zh-CN,zh;q=0.9",
    }
    try:
        with httpx.Client(timeout=60.0, follow_redirects=True, headers=headers) as client:
            r = client.get(raw)
            r.raise_for_status()
            body = r.content
            ct_raw = r.headers.get("content-type") or "image/jpeg"
    except httpx.HTTPError as e:
        raise HTTPException(status_code=502, detail=f"Upstream image error: {e!s}") from e
    if len(body) > _MAX_PROXY_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Image too large")
    ct = ct_raw.split(";")[0].strip()
    if "text/html" in ct or "text/" in ct:
        raise HTTPException(status_code=400, detail="URL did not return an image")
    return Response(
        content=body,
        media_type=ct,
        headers={"Cache-Control": "public, max-age=86400"},
    )


@app.get("/media-img")
async def media_img(
    path: str = Query(..., max_length=1024, description="Локальный путь /media/..."),
    w: int = Query(..., ge=1, le=2000, description="Целевая ширина (белый список)"),
):
    """
    Уменьшенная копия локального файла из MEDIA_ROOT.
    Дисковый кэш: MEDIA_ROOT/.cache/w{W}/…
    Cache-hit отдаём FileResponse без занятия общего threadpool;
    cold resize — в отдельном пуле (max 2), чтобы не блокировать /cars и SSR.
    """
    import asyncio

    from .media_resize import (
        ALLOWED_WIDTHS,
        resize_local_image,
        resolve_local_media_path,
        warm_cache_file,
    )

    if w not in ALLOWED_WIDTHS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported width; allowed: {sorted(ALLOWED_WIDTHS)}",
        )
    raw = unquote(path).strip()
    src = resolve_local_media_path(raw)
    if src is None:
        raise HTTPException(status_code=404, detail="Media not found")

    cache_headers = {"Cache-Control": "public, max-age=2592000"}
    cached = warm_cache_file(src, w)
    if cached is not None:
        return FileResponse(cached, media_type="image/jpeg", headers=cache_headers)

    loop = asyncio.get_running_loop()
    try:
        body, media_type = await asyncio.wait_for(
            loop.run_in_executor(_MEDIA_RESIZE_EXECUTOR, resize_local_image, src, w),
            timeout=20.0,
        )
    except asyncio.TimeoutError as e:
        raise HTTPException(status_code=504, detail="Resize timed out") from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Resize failed: {e!s}") from e
    return Response(content=body, media_type=media_type, headers=cache_headers)


@app.middleware("http")
async def media_cache_control(request, call_next):
    """Долгий кэш для статичных /media/* (оригиналы на диске)."""
    response = await call_next(request)
    path = request.url.path or ""
    if path.startswith("/media/") and not path.startswith("/media-img"):
        # Без immutable: staff может заменить файл по тому же URL.
        response.headers.setdefault("Cache-Control", "public, max-age=604800")
    return response


app.mount("/media", StaticFiles(directory=str(MEDIA_ROOT)), name="media")


@app.on_event("startup")
def startup() -> None:
    Base.metadata.create_all(bind=engine)
    with engine.begin() as conn:
        conn.execute(
            text(
                "ALTER TABLE calculation_requests "
                "ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES users(id)"
            )
        )
        conn.execute(
            text("ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS view_count INTEGER NOT NULL DEFAULT 0")
        )
        conn.execute(
            text("ALTER TABLE car_models ADD COLUMN IF NOT EXISTS che168_url VARCHAR(512)")
        )
        conn.execute(
            text("ALTER TABLE cars ADD COLUMN IF NOT EXISTS mileage_km INTEGER")
        )
        conn.execute(
            text("ALTER TABLE cars ADD COLUMN IF NOT EXISTS fuel_type VARCHAR(64)")
        )
        conn.execute(
            text("ALTER TABLE cars ADD COLUMN IF NOT EXISTS transmission VARCHAR(64)")
        )
        conn.execute(
            text("ALTER TABLE cars ADD COLUMN IF NOT EXISTS drive_type VARCHAR(64)")
        )
        conn.execute(
            text("ALTER TABLE cars ADD COLUMN IF NOT EXISTS location_city VARCHAR(128)")
        )
        conn.execute(
            text("ALTER TABLE cars ADD COLUMN IF NOT EXISTS registration_date VARCHAR(32)")
        )
        conn.execute(
            text("ALTER TABLE cars ADD COLUMN IF NOT EXISTS production_date VARCHAR(32)")
        )
        conn.execute(
            text(
                "ALTER TABLE cars ADD COLUMN IF NOT EXISTS created_by_user_id "
                "INTEGER REFERENCES users(id)"
            )
        )
        conn.execute(
            text(
                "ALTER TABLE cars ADD COLUMN IF NOT EXISTS generation_id "
                "INTEGER REFERENCES car_generations(id)"
            )
        )
        conn.execute(
            text("CREATE INDEX IF NOT EXISTS ix_cars_generation_id ON cars (generation_id)")
        )
        conn.execute(
            text("ALTER TABLE cars ADD COLUMN IF NOT EXISTS body_color_slug VARCHAR(32)")
        )
        conn.execute(text("ALTER TABLE users ADD COLUMN IF NOT EXISTS phone VARCHAR(32)"))
        conn.execute(text("ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified BOOLEAN DEFAULT TRUE"))
        conn.execute(
            text("ALTER TABLE users ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN DEFAULT FALSE")
        )
        conn.execute(text("ALTER TABLE users ADD COLUMN IF NOT EXISTS verification_code VARCHAR(16)"))
        conn.execute(
            text("ALTER TABLE users ADD COLUMN IF NOT EXISTS verification_expires_at TIMESTAMP NULL")
        )
        conn.execute(
            text("ALTER TABLE users ADD COLUMN IF NOT EXISTS password_reset_token_hash VARCHAR(64)")
        )
        conn.execute(
            text("ALTER TABLE users ADD COLUMN IF NOT EXISTS password_reset_expires_at TIMESTAMP NULL")
        )
        conn.execute(text("UPDATE users SET email_verified = TRUE WHERE email_verified IS NULL"))
        conn.execute(text("UPDATE users SET must_change_password = FALSE WHERE must_change_password IS NULL"))
        conn.execute(
            text(
                "ALTER TABLE calculation_requests "
                "ADD COLUMN IF NOT EXISTS offers_seen_at TIMESTAMP NULL"
            )
        )
        conn.execute(
            text("ALTER TABLE calculation_requests ALTER COLUMN car_id DROP NOT NULL")
        )
        conn.execute(
            text(
                "ALTER TABLE calculation_requests "
                "ADD COLUMN IF NOT EXISTS source VARCHAR(32) DEFAULT 'website'"
            )
        )
        conn.execute(
            text(
                "ALTER TABLE calculation_requests "
                "ADD COLUMN IF NOT EXISTS promo_code VARCHAR(64) DEFAULT ''"
            )
        )
        conn.execute(
            text(
                "UPDATE calculation_requests SET source = 'website' "
                "WHERE source IS NULL OR source = ''"
            )
        )
        conn.execute(
            text(
                """
                UPDATE calculation_requests cr
                SET offers_seen_at = sub.last_offer
                FROM (
                    SELECT request_id, MAX(created_at) AS last_offer
                    FROM dealer_offers
                    GROUP BY request_id
                ) sub
                WHERE cr.id = sub.request_id AND cr.offers_seen_at IS NULL
                """
            )
        )
        conn.execute(text("ALTER TABLE car_generations ADD COLUMN IF NOT EXISTS year_from INTEGER"))
        conn.execute(text("ALTER TABLE car_generations ADD COLUMN IF NOT EXISTS year_to INTEGER"))
        conn.execute(
            text(
                "ALTER TABLE parse_jobs ADD COLUMN IF NOT EXISTS import_model_id INTEGER REFERENCES car_models(id)"
            )
        )
        conn.execute(
            text(
                "ALTER TABLE parse_jobs ADD COLUMN IF NOT EXISTS import_detail_url VARCHAR(2048)"
            )
        )
        conn.execute(
            text(
                "ALTER TABLE parse_jobs ADD COLUMN IF NOT EXISTS import_generation_id "
                "INTEGER REFERENCES car_generations(id)"
            )
        )
        conn.execute(
            text(
                "ALTER TABLE parse_jobs ADD COLUMN IF NOT EXISTS cancel_requested BOOLEAN DEFAULT FALSE"
            )
        )
        conn.execute(
            text(
                """
                CREATE TABLE IF NOT EXISTS import_plans (
                    id SERIAL PRIMARY KEY,
                    status VARCHAR(32) NOT NULL DEFAULT 'idle',
                    stop_requested BOOLEAN NOT NULL DEFAULT FALSE,
                    banner VARCHAR(512) NOT NULL DEFAULT '',
                    error VARCHAR(512) NOT NULL DEFAULT '',
                    updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW()
                )
                """
            )
        )
        conn.execute(
            text(
                """
                CREATE TABLE IF NOT EXISTS import_plan_items (
                    id SERIAL PRIMARY KEY,
                    plan_id INTEGER NOT NULL REFERENCES import_plans(id) ON DELETE CASCADE,
                    client_key VARCHAR(64) NOT NULL DEFAULT '',
                    sort_order INTEGER NOT NULL DEFAULT 0,
                    marketplace VARCHAR(32) NOT NULL DEFAULT 'che168',
                    brand_id INTEGER NULL,
                    brand_name VARCHAR(128) NOT NULL DEFAULT '',
                    model_id INTEGER NULL,
                    model_name VARCHAR(128) NOT NULL DEFAULT '',
                    generation_id INTEGER NULL,
                    generation_name VARCHAR(128) NOT NULL DEFAULT '',
                    url VARCHAR(2048) NOT NULL DEFAULT '',
                    status VARCHAR(32) NOT NULL DEFAULT 'pending',
                    attempts INTEGER NOT NULL DEFAULT 0,
                    message VARCHAR(512) NOT NULL DEFAULT '',
                    parse_job_id INTEGER NULL REFERENCES parse_jobs(id)
                )
                """
            )
        )
        conn.execute(
            text(
                "CREATE INDEX IF NOT EXISTS ix_import_plan_items_plan_id "
                "ON import_plan_items (plan_id)"
            )
        )
        conn.execute(
            text(
                "INSERT INTO import_plans (id, status, stop_requested, banner, error) "
                "SELECT 1, 'idle', FALSE, '', '' "
                "WHERE NOT EXISTS (SELECT 1 FROM import_plans WHERE id = 1)"
            )
        )
        conn.execute(
            text(
                "ALTER TABLE customs_calc_settings ADD COLUMN IF NOT EXISTS "
                "util_coefficients_individual TEXT"
            )
        )
        conn.execute(
            text(
                "ALTER TABLE customs_calc_settings ADD COLUMN IF NOT EXISTS "
                "util_coefficients_company TEXT"
            )
        )
        conn.execute(
            text(
                "ALTER TABLE customs_calc_settings ADD COLUMN IF NOT EXISTS "
                "additional_expenses_json TEXT"
            )
        )
        conn.execute(
            text("ALTER TABLE car_brands ADD COLUMN IF NOT EXISTS logo_storage_url VARCHAR(512)")
        )
        conn.execute(
            text("ALTER TABLE car_brands ADD COLUMN IF NOT EXISTS quick_filter_rank INTEGER")
        )
        conn.execute(
            text(
                "ALTER TABLE car_brands ADD COLUMN IF NOT EXISTS is_popular "
                "BOOLEAN NOT NULL DEFAULT FALSE"
            )
        )
        conn.execute(
            text(
                "ALTER TABLE car_models ADD COLUMN IF NOT EXISTS is_popular "
                "BOOLEAN NOT NULL DEFAULT FALSE"
            )
        )
        conn.execute(
            text(
                "ALTER TABLE cars ADD COLUMN IF NOT EXISTS is_popular "
                "BOOLEAN NOT NULL DEFAULT FALSE"
            )
        )
        conn.execute(
            text(
                "CREATE INDEX IF NOT EXISTS ix_cars_is_popular ON cars (is_popular) "
                "WHERE is_popular IS TRUE"
            )
        )
        conn.execute(text("ALTER TABLE cars ADD COLUMN IF NOT EXISTS is_new BOOLEAN NOT NULL DEFAULT FALSE"))
        conn.execute(text(
            "CREATE INDEX IF NOT EXISTS ix_cars_active_new_created "
            "ON cars (created_at DESC, id DESC) WHERE is_active IS TRUE AND is_new IS TRUE"
        ))
        conn.execute(
            text(
                "ALTER TABLE cars ADD COLUMN IF NOT EXISTS estimated_total_rub DOUBLE PRECISION"
            )
        )
        conn.execute(
            text(
                "ALTER TABLE cars ADD COLUMN IF NOT EXISTS electric_power_30min_hp INTEGER"
            )
        )
        conn.execute(
            text(
                "ALTER TABLE cars ADD COLUMN IF NOT EXISTS ice_power_hp INTEGER"
            )
        )
        conn.execute(
            text(
                "ALTER TABLE cars ADD COLUMN IF NOT EXISTS hybrid_layout VARCHAR(32)"
            )
        )
        conn.execute(
            text(
                "ALTER TABLE cars ADD COLUMN IF NOT EXISTS estimate_cbr_date VARCHAR(64)"
            )
        )
        # Было VARCHAR(32): ключ свежести теперь «дата|курс».
        conn.execute(
            text("ALTER TABLE cars ALTER COLUMN estimate_cbr_date TYPE VARCHAR(64)")
        )
        conn.execute(
            text(
                "CREATE INDEX IF NOT EXISTS ix_cars_active_estimated_total_rub "
                "ON cars (estimated_total_rub ASC NULLS LAST, id DESC) "
                "WHERE is_active IS TRUE AND estimated_total_rub IS NOT NULL"
            )
        )
        conn.execute(
            text(
                "ALTER TABLE cars ADD COLUMN IF NOT EXISTS special_offer_rub DOUBLE PRECISION"
            )
        )
        conn.execute(
            text(
                "CREATE INDEX IF NOT EXISTS ix_cars_active_special_offer_rub "
                "ON cars (special_offer_rub ASC NULLS LAST, id DESC) "
                "WHERE is_active IS TRUE AND special_offer_rub IS NOT NULL"
            )
        )
        conn.execute(
            text(
                "ALTER TABLE faq_items ADD COLUMN IF NOT EXISTS section VARCHAR(32) "
                "NOT NULL DEFAULT 'general'"
            )
        )
        conn.execute(
            text("CREATE INDEX IF NOT EXISTS ix_faq_items_section ON faq_items (section)")
        )
        # One-shot backfill only while every row is still on the default section.
        conn.execute(
            text(
                """
                UPDATE faq_items
                SET section = CASE
                  WHEN question ~* 'китай|китае|китая|юан|che168|cny|из китая'
                    OR answer ~* 'китай|китае|китая|юан|che168|cny|из китая' THEN 'china'
                  WHEN question ~* 'коре|hyundai|kia|genesis|из кореи'
                    OR answer ~* 'коре|hyundai|kia|genesis|из кореи' THEN 'korea'
                  WHEN question ~* 'тамож|растамож|утиль|эптс|брокер|пошлин'
                    OR answer ~* 'тамож|растамож|утиль|эптс|брокер|пошлин' THEN 'customs'
                  WHEN question ~* 'оплат|договор|предоплат|реквизит|валют|счёт|счет'
                    OR answer ~* 'оплат|договор|предоплат|реквизит|валют|счёт|счет' THEN 'payment'
                  WHEN question ~* 'гарант|сервис|битый|проверк|осмотр|диагност|отчёт|отчет'
                    OR answer ~* 'гарант|сервис|битый|проверк|осмотр|диагност|отчёт|отчет' THEN 'warranty'
                  ELSE 'general'
                END
                WHERE section = 'general'
                  AND NOT EXISTS (
                    SELECT 1 FROM faq_items fi2 WHERE fi2.section IS DISTINCT FROM 'general'
                  )
                """
            )
        )
        conn.execute(
            text(
                "CREATE INDEX IF NOT EXISTS ix_cars_active_created_at "
                "ON cars (created_at DESC, id DESC) WHERE is_active IS TRUE"
            )
        )
        conn.execute(
            text(
                "CREATE INDEX IF NOT EXISTS ix_cars_active_brand_created "
                "ON cars (brand_id, created_at DESC, id DESC) WHERE is_active IS TRUE"
            )
        )
        conn.execute(
            text(
                "CREATE INDEX IF NOT EXISTS ix_cars_active_model_created "
                "ON cars (model_id, created_at DESC, id DESC) WHERE is_active IS TRUE"
            )
        )
        conn.execute(
            text(
                "CREATE INDEX IF NOT EXISTS ix_cars_active_popular_created "
                "ON cars (created_at DESC, id DESC) "
                "WHERE is_active IS TRUE AND is_popular IS TRUE"
            )
        )
        conn.execute(
            text(
                "CREATE INDEX IF NOT EXISTS ix_car_photos_car_id_sort "
                "ON car_photos (car_id, sort_order, id)"
            )
        )
        conn.execute(
            text(
                """
                CREATE TABLE IF NOT EXISTS car_trims (
                    id SERIAL PRIMARY KEY,
                    model_id INTEGER NOT NULL REFERENCES car_models(id) ON DELETE CASCADE,
                    generation_id INTEGER REFERENCES car_generations(id) ON DELETE SET NULL,
                    autohome_spec_id INTEGER NOT NULL,
                    name_zh VARCHAR(256) NOT NULL DEFAULT '',
                    name_normalized VARCHAR(256) NOT NULL DEFAULT '',
                    name_ru VARCHAR(256) NOT NULL DEFAULT '',
                    spec_fingerprint VARCHAR(64) NOT NULL DEFAULT '',
                    spec_json TEXT NOT NULL DEFAULT '[]',
                    spec_json_ru TEXT NOT NULL DEFAULT '[]',
                    source VARCHAR(32) NOT NULL DEFAULT 'autohome',
                    created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT (NOW() AT TIME ZONE 'utc'),
                    updated_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT (NOW() AT TIME ZONE 'utc'),
                    CONSTRAINT uq_car_trims_autohome_spec UNIQUE (autohome_spec_id),
                    CONSTRAINT uq_car_trims_model_gen_fp UNIQUE (model_id, generation_id, spec_fingerprint)
                )
                """
            )
        )
        conn.execute(text("CREATE INDEX IF NOT EXISTS ix_car_trims_model_id ON car_trims (model_id)"))
        conn.execute(
            text("CREATE INDEX IF NOT EXISTS ix_car_trims_generation_id ON car_trims (generation_id)")
        )
        conn.execute(
            text(
                "CREATE INDEX IF NOT EXISTS ix_car_trims_name_normalized "
                "ON car_trims (model_id, generation_id, name_normalized)"
            )
        )
        conn.execute(
            text(
                "ALTER TABLE cars ADD COLUMN IF NOT EXISTS trim_id "
                "INTEGER REFERENCES car_trims(id) ON DELETE SET NULL"
            )
        )
        conn.execute(text("CREATE INDEX IF NOT EXISTS ix_cars_trim_id ON cars (trim_id)"))
        conn.execute(text("ALTER TABLE car_trims ADD COLUMN IF NOT EXISTS spec_sections TEXT"))
        conn.execute(text("ALTER TABLE car_trims ADD COLUMN IF NOT EXISTS source_spec_json TEXT"))
        conn.execute(
            text(
                "UPDATE car_trims SET source_spec_json = spec_json "
                "WHERE source_spec_json IS NULL AND spec_json IS NOT NULL AND spec_json <> '[]'"
            )
        )
        conn.execute(
            text(
                "UPDATE car_trims SET spec_sections = spec_json_ru "
                "WHERE (spec_sections IS NULL OR spec_sections = '' OR spec_sections = '[]') "
                "AND spec_json_ru IS NOT NULL AND spec_json_ru <> '[]'"
            )
        )
        conn.execute(text("ALTER TABLE car_trims ALTER COLUMN autohome_spec_id DROP NOT NULL"))
        conn.execute(text("ALTER TABLE chats ADD COLUMN IF NOT EXISTS chat_type VARCHAR(16) NOT NULL DEFAULT 'dealer'"))
        conn.execute(text("ALTER TABLE chats ALTER COLUMN request_id DROP NOT NULL"))
        conn.execute(text("ALTER TABLE chats ALTER COLUMN dealer_user_id DROP NOT NULL"))
        conn.execute(text("ALTER TABLE chats ADD COLUMN IF NOT EXISTS guest_token VARCHAR(64) NULL"))
        conn.execute(text("ALTER TABLE chats ALTER COLUMN user_id DROP NOT NULL"))
        conn.execute(text("ALTER TABLE chat_messages ALTER COLUMN sender_user_id DROP NOT NULL"))
        conn.execute(
            text(
                "ALTER TABLE chat_messages "
                "ADD COLUMN IF NOT EXISTS reply_to_message_id INTEGER"
            )
        )
        conn.execute(
            text(
                "ALTER TABLE chat_messages "
                "ADD COLUMN IF NOT EXISTS reply_quote_text VARCHAR(280)"
            )
        )
        conn.execute(
            text(
                "ALTER TABLE chat_messages "
                "ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITHOUT TIME ZONE"
            )
        )
        conn.execute(
            text(
                "CREATE INDEX IF NOT EXISTS ix_chat_messages_reply_to_message_id "
                "ON chat_messages (reply_to_message_id)"
            )
        )
        conn.execute(
            text(
                "CREATE INDEX IF NOT EXISTS ix_chat_messages_chat_id_deleted_at "
                "ON chat_messages (chat_id, deleted_at)"
            )
        )
        conn.execute(
            text(
                "CREATE UNIQUE INDEX IF NOT EXISTS uq_chat_platform_user "
                "ON chats (user_id) WHERE chat_type = 'platform'"
            )
        )
        conn.execute(
            text(
                "CREATE UNIQUE INDEX IF NOT EXISTS uq_chat_guest_token "
                "ON chats (guest_token) WHERE guest_token IS NOT NULL"
            )
        )
        conn.execute(
            text(
                """
                CREATE TABLE IF NOT EXISTS car_external_publications (
                    id SERIAL PRIMARY KEY,
                    car_id INTEGER NOT NULL REFERENCES cars(id) ON DELETE CASCADE,
                    channel VARCHAR(32) NOT NULL DEFAULT 'avito',
                    feed_ad_id VARCHAR(128) NOT NULL,
                    avito_item_id BIGINT NULL,
                    avito_url VARCHAR(512) NULL,
                    status VARCHAR(32) NOT NULL DEFAULT 'draft',
                    last_upload_id VARCHAR(64) NULL,
                    last_error TEXT NULL,
                    compose_snapshot_json TEXT NOT NULL DEFAULT '{}',
                    published_at TIMESTAMP NULL,
                    created_at TIMESTAMP NOT NULL DEFAULT (NOW() AT TIME ZONE 'utc'),
                    updated_at TIMESTAMP NOT NULL DEFAULT (NOW() AT TIME ZONE 'utc'),
                    CONSTRAINT uq_car_external_publication_car_channel UNIQUE (car_id, channel)
                )
                """
            )
        )
        conn.execute(
            text(
                "CREATE INDEX IF NOT EXISTS ix_car_external_publications_feed_ad_id "
                "ON car_external_publications (feed_ad_id)"
            )
        )
        conn.execute(
            text(
                """
                CREATE TABLE IF NOT EXISTS avito_field_mappings (
                    id SERIAL PRIMARY KEY,
                    entity_type VARCHAR(32) NOT NULL,
                    local_value VARCHAR(256) NOT NULL,
                    avito_value VARCHAR(256) NOT NULL,
                    CONSTRAINT uq_avito_field_mapping UNIQUE (entity_type, local_value)
                )
                """
            )
        )
        conn.execute(
            text(
                "CREATE INDEX IF NOT EXISTS ix_avito_field_mappings_entity_type "
                "ON avito_field_mappings (entity_type)"
            )
        )
        # Agent sourcing (profiles / candidates / memory / approval sessions)
        conn.execute(
            text(
                """
                CREATE TABLE IF NOT EXISTS search_profiles (
                    id SERIAL PRIMARY KEY,
                    name VARCHAR(128) NOT NULL DEFAULT '',
                    enabled BOOLEAN NOT NULL DEFAULT TRUE,
                    criteria JSONB NOT NULL DEFAULT '{}'::jsonb,
                    brief TEXT NOT NULL DEFAULT '',
                    max_select INTEGER NOT NULL DEFAULT 20,
                    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW(),
                    updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW()
                )
                """
            )
        )
        conn.execute(
            text(
                """
                CREATE TABLE IF NOT EXISTS import_candidates (
                    id SERIAL PRIMARY KEY,
                    profile_id INTEGER NOT NULL REFERENCES search_profiles(id) ON DELETE CASCADE,
                    url VARCHAR(2048) NOT NULL DEFAULT '',
                    listing_id VARCHAR(128) NOT NULL DEFAULT '',
                    marketplace VARCHAR(32) NOT NULL DEFAULT 'che168',
                    brand_id INTEGER NULL,
                    brand_name VARCHAR(128) NOT NULL DEFAULT '',
                    model_id INTEGER NULL,
                    model_name VARCHAR(128) NOT NULL DEFAULT '',
                    generation_id INTEGER NULL,
                    generation_name VARCHAR(128) NOT NULL DEFAULT '',
                    year INTEGER NULL,
                    price_cny DOUBLE PRECISION NULL,
                    mileage_km INTEGER NULL,
                    title VARCHAR(512) NOT NULL DEFAULT '',
                    score DOUBLE PRECISION NULL,
                    reasons JSONB NOT NULL DEFAULT '[]'::jsonb,
                    status VARCHAR(32) NOT NULL DEFAULT 'new',
                    filter_reasons JSONB NOT NULL DEFAULT '[]'::jsonb,
                    selected_at TIMESTAMP WITHOUT TIME ZONE NULL,
                    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW(),
                    updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW()
                )
                """
            )
        )
        conn.execute(
            text(
                "CREATE UNIQUE INDEX IF NOT EXISTS uq_import_candidates_profile_listing "
                "ON import_candidates (profile_id, listing_id) WHERE listing_id <> ''"
            )
        )
        conn.execute(
            text(
                "CREATE INDEX IF NOT EXISTS ix_import_candidates_profile_id "
                "ON import_candidates (profile_id)"
            )
        )
        conn.execute(
            text(
                "CREATE INDEX IF NOT EXISTS ix_import_candidates_status "
                "ON import_candidates (status)"
            )
        )
        conn.execute(
            text(
                """
                CREATE TABLE IF NOT EXISTS agent_memories (
                    id SERIAL PRIMARY KEY,
                    agent_key VARCHAR(64) NOT NULL DEFAULT 'sourcing',
                    kind VARCHAR(32) NOT NULL DEFAULT 'lesson',
                    content TEXT NOT NULL DEFAULT '',
                    source VARCHAR(32) NOT NULL DEFAULT 'manual',
                    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW()
                )
                """
            )
        )
        conn.execute(
            text(
                "CREATE INDEX IF NOT EXISTS ix_agent_memories_agent_key "
                "ON agent_memories (agent_key)"
            )
        )
        conn.execute(
            text(
                """
                CREATE TABLE IF NOT EXISTS sourcing_approval_sessions (
                    id SERIAL PRIMARY KEY,
                    profile_id INTEGER NOT NULL REFERENCES search_profiles(id) ON DELETE CASCADE,
                    status VARCHAR(32) NOT NULL DEFAULT 'pending',
                    candidate_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
                    telegram_chat_id VARCHAR(64) NOT NULL DEFAULT '',
                    telegram_message_id VARCHAR(64) NOT NULL DEFAULT '',
                    summary TEXT NOT NULL DEFAULT '',
                    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW(),
                    updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW()
                )
                """
            )
        )
        conn.execute(
            text(
                """
                ALTER TABLE search_profiles
                  ALTER COLUMN created_at SET DEFAULT NOW(),
                  ALTER COLUMN updated_at SET DEFAULT NOW()
                """
            )
        )
        conn.execute(
            text(
                """
                ALTER TABLE import_candidates
                  ALTER COLUMN created_at SET DEFAULT NOW(),
                  ALTER COLUMN updated_at SET DEFAULT NOW()
                """
            )
        )
        conn.execute(
            text(
                """
                ALTER TABLE import_candidates
                  ADD COLUMN IF NOT EXISTS registration_date VARCHAR(32) NULL
                """
            )
        )
        conn.execute(
            text(
                """
                ALTER TABLE import_candidates
                  ADD COLUMN IF NOT EXISTS horsepower INTEGER NULL
                """
            )
        )
        conn.execute(
            text(
                """
                ALTER TABLE agent_memories
                  ALTER COLUMN created_at SET DEFAULT NOW()
                """
            )
        )
        conn.execute(
            text(
                """
                ALTER TABLE sourcing_approval_sessions
                  ALTER COLUMN created_at SET DEFAULT NOW(),
                  ALTER COLUMN updated_at SET DEFAULT NOW()
                """
            )
        )
        conn.execute(
            text(
                """
                INSERT INTO search_profiles (name, enabled, criteria, brief, max_select, created_at, updated_at)
                SELECT
                    'Ежедневный отбор',
                    TRUE,
                    '{"series_urls": [], "mileage_max": 50000, "reg_age_years_min": 3, "reg_age_years_max": 5, "price_band": "mid_upper", "marketplaces": ["che168"]}'::jsonb,
                    'Ищи наиболее востребованные и ликвидные варианты под заказ из Китая на рынок РФ. Учитывай спрос, ликвидность перепродажи, адекватность цены. Предпочти пробег до 50 тыс. км, возраст по регистрации 3–5 лет, внутри модели — средний и верхний ценовой сегмент. Не выдумывай URL. Источник объявлений — series_urls профиля.',
                    20,
                    NOW(),
                    NOW()
                WHERE NOT EXISTS (
                    SELECT 1 FROM search_profiles WHERE name = 'Ежедневный отбор'
                )
                """
            )
        )
        conn.execute(
            text(
                """
                CREATE TABLE IF NOT EXISTS chat_email_notifications (
                    id SERIAL PRIMARY KEY,
                    user_id INTEGER NOT NULL REFERENCES users(id),
                    chat_id INTEGER NOT NULL REFERENCES chats(id),
                    status VARCHAR(16) NOT NULL DEFAULT 'pending',
                    target_message_id INTEGER NOT NULL,
                    preview VARCHAR(512) NOT NULL DEFAULT '',
                    send_after TIMESTAMP WITHOUT TIME ZONE NOT NULL,
                    sent_at TIMESTAMP WITHOUT TIME ZONE NULL,
                    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW(),
                    updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW()
                )
                """
            )
        )
        conn.execute(
            text(
                "CREATE INDEX IF NOT EXISTS ix_chat_email_notifications_user_id "
                "ON chat_email_notifications (user_id)"
            )
        )
        conn.execute(
            text(
                "CREATE INDEX IF NOT EXISTS ix_chat_email_notifications_chat_id "
                "ON chat_email_notifications (chat_id)"
            )
        )
        conn.execute(
            text(
                "CREATE INDEX IF NOT EXISTS ix_chat_email_notifications_status "
                "ON chat_email_notifications (status)"
            )
        )
        conn.execute(
            text(
                "CREATE INDEX IF NOT EXISTS ix_chat_email_notifications_send_after "
                "ON chat_email_notifications (send_after)"
            )
        )
        conn.execute(
            text(
                "CREATE INDEX IF NOT EXISTS ix_chat_email_notifications_pending_due "
                "ON chat_email_notifications (status, send_after)"
            )
        )
    db = next(get_db())
    try:
        seed_initial_data(db)
        ensure_settings_row(db)
        migrate_legacy_trim_specs(db)
        from .models import SearchProfile
        from .sourcing_defaults import (
            DEFAULT_SOURCING_BRIEF,
            DEFAULT_SOURCING_CRITERIA,
            DEFAULT_SOURCING_SERIES_URLS,
        )

        profile = db.execute(
            select(SearchProfile)
            .where(SearchProfile.name == "Ежедневный отбор")
            .order_by(SearchProfile.id)
        ).scalars().first()
        if profile:
            criteria = dict(profile.criteria or {})
            urls = criteria.get("series_urls")
            if not isinstance(urls, list) or not urls:
                criteria["series_urls"] = list(DEFAULT_SOURCING_SERIES_URLS)
            for key, value in DEFAULT_SOURCING_CRITERIA.items():
                if key == "series_urls":
                    continue
                if key not in criteria or criteria.get(key) in (None, "", []):
                    criteria[key] = value
            profile.criteria = criteria
            if not (profile.brief or "").strip():
                profile.brief = DEFAULT_SOURCING_BRIEF
            profile.updated_at = datetime.utcnow()
            db.commit()
    finally:
        db.close()

    start_chat_email_notify_worker()
    try:
        db = SessionLocal()
        try:
            ensure_promo_seed(db)
        finally:
            db.close()
    except Exception:
        pass


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/faq", response_model=list[FaqItemOut])
def public_faq_list(db: Session = Depends(get_db)):
    rows = (
        db.execute(
            select(FaqItem)
            .where(FaqItem.is_published.is_(True))
            .order_by(FaqItem.sort_order.asc(), FaqItem.id.asc())
        )
        .scalars()
        .all()
    )
    return rows


@app.post("/public/customs-calculator/estimate", response_model=CustomsCalcEstimateOut)
def public_customs_calculator_estimate(payload: CustomsCalcEstimateIn, db: Session = Depends(get_db)):
    row = ensure_settings_row(db)
    try:
        out = run_estimate(
            row.config_yaml,
            payload,
            util_individual_json=row.util_coefficients_individual,
            util_company_json=row.util_coefficients_company,
        )
        return out
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Ошибка расчёта: {e}") from e


def _build_catalog_brands(db: Session) -> list[CatalogBrandOut]:
    brands = db.execute(select(CarBrand).order_by(CarBrand.name)).scalars().all()
    bmap, _ = _get_cached_slug_maps(db)
    car_counts = {
        row[0]: row[1]
        for row in db.execute(
            select(Car.brand_id, func.count(Car.id))
            .where(Car.is_active.is_(True))
            .group_by(Car.brand_id)
        ).all()
    }
    model_counts = {
        row[0]: row[1]
        for row in db.execute(
            select(Car.brand_id, func.count(distinct(Car.model_id)))
            .where(Car.is_active.is_(True))
            .group_by(Car.brand_id)
        ).all()
    }
    items = [
        CatalogBrandOut(
            id=b.id,
            name=b.name,
            slug=bmap.get(b.id, ""),
            listings_count=car_counts.get(b.id, 0),
            models_with_listings=model_counts.get(b.id, 0),
            logo_storage_url=b.logo_storage_url,
            quick_filter_rank=b.quick_filter_rank,
            is_popular=bool(b.is_popular),
        )
        for b in brands
    ]
    items.sort(key=lambda x: (-x.listings_count, x.name.lower()))
    return items


def _get_cached_catalog_brands(db: Session) -> list[CatalogBrandOut]:
    global _catalog_brands_cached_at, _catalog_brands_cached
    now = time.monotonic()
    with _catalog_meta_lock:
        if (
            _catalog_brands_cached is not None
            and (now - _catalog_brands_cached_at) <= _CATALOG_META_TTL_SECONDS
        ):
            return _catalog_brands_cached
    fresh = _build_catalog_brands(db)
    with _catalog_meta_lock:
        _catalog_brands_cached = fresh
        _catalog_brands_cached_at = now
    return fresh


@app.get("/catalog/brands", response_model=list[CatalogBrandOut])
def public_catalog_brands(response: Response, db: Session = Depends(get_db)):
    """Публичный список марок с числом объявлений (главная страница, сценарий как на auto.ru)."""
    items = _get_cached_catalog_brands(db)
    response.headers["Cache-Control"] = "public, max-age=120, stale-while-revalidate=300"
    return items


@app.get("/catalog/body-colors", response_model=list[BodyColorOptionOut])
def public_catalog_body_colors():
    """Список цветов кузова для форм создания и редактирования объявлений."""
    return [BodyColorOptionOut(slug=s, label=lab) for s, lab in BODY_COLOR_OPTIONS]


@app.get("/catalog/models", response_model=list[CatalogModelOut])
def public_catalog_models(
    response: Response,
    brand_id: int = Query(...),
    db: Session = Depends(get_db),
):
    brand = db.execute(select(CarBrand).where(CarBrand.id == brand_id)).scalar_one_or_none()
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    models = (
        db.execute(
            select(CarModel)
            .where(CarModel.brand_id == brand_id)
            .order_by(CarModel.name)
        )
        .scalars()
        .all()
    )
    _, mmap = _get_cached_slug_maps(db)
    counts = {
        row[0]: row[1]
        for row in db.execute(
            select(Car.model_id, func.count(Car.id))
            .where(Car.is_active.is_(True), Car.brand_id == brand_id)
            .group_by(Car.model_id)
        ).all()
    }
    response.headers["Cache-Control"] = "public, max-age=120, stale-while-revalidate=300"
    return [
        CatalogModelOut(
            id=m.id,
            brand_id=m.brand_id,
            name=m.name,
            slug=mmap.get((brand_id, m.id), ""),
            listings_count=counts.get(m.id, 0),
            is_popular=bool(m.is_popular),
        )
        for m in models
    ]


def _build_catalog_tree(db: Session) -> list[CatalogTreeBrandOut]:
    brands = db.execute(select(CarBrand).order_by(CarBrand.name)).scalars().all()
    # Bulk-load: без N+1 на каждую марку/модель (форма ответа прежняя).
    all_models = db.execute(select(CarModel).order_by(CarModel.name)).scalars().all()
    all_generations = (
        db.execute(select(CarGeneration).order_by(CarGeneration.name)).scalars().all()
    )
    models_by_brand: dict[int, list] = {}
    for m in all_models:
        models_by_brand.setdefault(m.brand_id, []).append(m)
    gens_by_model: dict[int, list] = {}
    for g in all_generations:
        gens_by_model.setdefault(g.model_id, []).append(g)

    bmap, mmap = _get_cached_slug_maps(db)
    car_counts = {
        row[0]: row[1]
        for row in db.execute(
            select(Car.brand_id, func.count(Car.id))
            .where(Car.is_active.is_(True))
            .group_by(Car.brand_id)
        ).all()
    }
    model_distinct = {
        row[0]: row[1]
        for row in db.execute(
            select(Car.brand_id, func.count(distinct(Car.model_id)))
            .where(Car.is_active.is_(True))
            .group_by(Car.brand_id)
        ).all()
    }
    listing_per_model = {
        (row[0], row[1]): row[2]
        for row in db.execute(
            select(Car.brand_id, Car.model_id, func.count(Car.id))
            .where(Car.is_active.is_(True))
            .group_by(Car.brand_id, Car.model_id)
        ).all()
    }
    listing_per_generation = {
        row[0]: row[1]
        for row in db.execute(
            select(Car.generation_id, func.count(Car.id))
            .where(Car.is_active.is_(True), Car.generation_id.isnot(None))
            .group_by(Car.generation_id)
        ).all()
    }
    out: list[CatalogTreeBrandOut] = []
    for b in brands:
        model_items: list[CatalogTreeModelOut] = []
        for m in models_by_brand.get(b.id, []):
            gen_items = [
                CatalogTreeGenerationOut(
                    id=g.id,
                    name=g.name,
                    slug=g.slug,
                    listings_count=listing_per_generation.get(g.id, 0),
                )
                for g in gens_by_model.get(m.id, [])
            ]
            model_items.append(
                CatalogTreeModelOut(
                    id=m.id,
                    name=m.name,
                    slug=mmap.get((b.id, m.id), ""),
                    listings_count=listing_per_model.get((b.id, m.id), 0),
                    is_popular=bool(m.is_popular),
                    generations=gen_items,
                )
            )
        out.append(
            CatalogTreeBrandOut(
                id=b.id,
                name=b.name,
                slug=bmap.get(b.id, ""),
                listings_count=car_counts.get(b.id, 0),
                models_with_listings=model_distinct.get(b.id, 0),
                is_popular=bool(b.is_popular),
                models=model_items,
            )
        )
    out.sort(key=lambda x: (-x.listings_count, x.name.lower()))
    return out


def _get_cached_catalog_tree(db: Session) -> list[CatalogTreeBrandOut]:
    global _catalog_tree_cached_at, _catalog_tree_cached
    now = time.monotonic()
    with _catalog_meta_lock:
        if (
            _catalog_tree_cached is not None
            and (now - _catalog_tree_cached_at) <= _CATALOG_META_TTL_SECONDS
        ):
            return _catalog_tree_cached
    fresh = _build_catalog_tree(db)
    with _catalog_meta_lock:
        _catalog_tree_cached = fresh
        _catalog_tree_cached_at = now
    return fresh


@app.get("/catalog/tree", response_model=list[CatalogTreeBrandOut])
def public_catalog_tree(response: Response, db: Session = Depends(get_db)):
    """Дерево марок и моделей с ЧПУ-слагами для навигации /catalog/…"""
    out = _get_cached_catalog_tree(db)
    response.headers["Cache-Control"] = "public, max-age=120, stale-while-revalidate=300"
    return out


def get_current_user(
    token: str = Depends(oauth2_scheme), db: Session = Depends(get_db)
) -> User:
    user_id_str = decode_access_token(token)
    if not user_id_str:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
        )
    user = (
        db.execute(
            select(User).where(User.id == int(user_id_str)).options(joinedload(User.role))
        )
        .unique()
        .scalar_one_or_none()
    )
    if not user or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User is not active",
        )
    assert_user_allowed(db, user)
    return user


def require_roles(*allowed_roles: str):
    def _checker(current_user: User = Depends(get_current_user)) -> User:
        if current_user.role.code not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions"
            )
        return current_user

    return _checker


def _upsert_unverified_user_send_code(
    db: Session,
    *,
    email: str,
    phone: str,
    full_name: str,
    email_subject: str,
    email_body: str,
    verified_exists_detail: str = "Этот email уже зарегистрирован. Войдите в аккаунт.",
) -> User:
    """
    Создаёт или обновляет пользователя, ожидающего подтверждения email, и отправляет код.
    email_body должен содержать плейсхолдер {code}.
    """
    exists = db.execute(select(User).where(User.email == email).with_for_update()).scalar_one_or_none()
    if exists and exists.email_verified:
        raise HTTPException(status_code=400, detail=verified_exists_detail)
    if exists and not exists.verification_code:
        raise HTTPException(403, "Регистрация для этого адреса недоступна.")
    user_role = db.execute(select(Role).where(Role.code == "user")).scalar_one()
    code = f"{secrets.randbelow(900000) + 100000}"
    expires = datetime.now(timezone.utc) + timedelta(minutes=15)
    if exists:
        exists.phone = phone or exists.phone
        exists.full_name = full_name or exists.full_name
        exists.role_id = user_role.id
        exists.is_active = False
        exists.email_verified = False
        exists.verification_code = code
        exists.verification_expires_at = expires
    else:
        db.add(
            User(
                email=email,
                phone=phone or None,
                password_hash=hash_password(secrets.token_urlsafe(10)),
                full_name=full_name or "",
                role_id=user_role.id,
                is_active=False,
                email_verified=False,
                must_change_password=True,
                verification_code=code,
                verification_expires_at=expires,
            )
        )
    db.commit()
    send_email(email, email_subject, email_body.format(code=code))
    return db.execute(select(User).where(User.email == email)).scalar_one()


def _password_reset_hash(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _public_web_origin() -> str:
    return (os.getenv("PUBLIC_WEB_ORIGIN") or os.getenv("NEXT_PUBLIC_SITE_URL") or "http://localhost:3000").rstrip("/")


def _public_api_origin() -> str:
    """Публичный origin backend для абсолютных URL медиа (Telegram скачивает по HTTPS)."""
    raw = (os.getenv("PUBLIC_API_ORIGIN") or "").strip().rstrip("/")
    if raw:
        return raw
    return "http://localhost:8000"


def _absolute_public_asset_url(storage_url: str) -> str:
    u = (storage_url or "").strip()
    if not u:
        return ""
    if u.startswith(("http://", "https://")):
        return u
    base = _public_api_origin()
    return f"{base}{u}" if u.startswith("/") else f"{base}/{u}"


def _admin_listing_pricing(car: Car, db: Session) -> tuple[float | None, float | None]:
    snap, _ = build_cbr_snapshot()
    settings_row = ensure_settings_row(db)
    rub: float | None = None
    if snap is not None:
        try:
            rub = round(float(rub_china_for_car(car, snap)), 2)
        except Exception:
            rub = None
    est: float | None = None
    try:
        pb = _build_car_price_breakdown(car, row=settings_row, cbr=snap)
    except Exception:
        pb = None
    if pb is not None:
        est = float(pb.total_rub)
    elif snap is not None:
        try:
            est = _compute_estimated_total_rub(car, settings_row, snap)
        except Exception:
            est = None
    return rub, est


def _admin_build_listing_compose(car: Car, db: Session):
    slug_maps = _get_cached_slug_maps(db)
    rub, est = _admin_listing_pricing(car, db)
    return build_listing_marketing_compose(
        car,
        public_web_origin=_public_web_origin(),
        slug_maps=slug_maps,
        absolute_url_fn=_absolute_public_asset_url,
        rub_china=rub,
        estimated_total_rub=_display_turnkey_rub(car, est),
    )


def _canonical_catalog_path_for_car(
    car: Car, slug_maps: tuple[dict[int, str], dict[tuple[int, int], str]]
) -> str:
    brand_slug, model_slug = slugs_for_car(car, slug_maps[0], slug_maps[1])
    if brand_slug and model_slug:
        return f"/catalog/{brand_slug}/{model_slug}/{car.id}"
    return f"/cars/{car.id}"


def _ping_indexnow_for_car(db: Session, car: Car) -> None:
    """Best-effort пинг IndexNow по каноническому URL объявления (создание/обновление/снятие).

    Никогда не бросает исключений: используем уже закешированные slug-карты, а сама
    отправка уходит в фоновый поток внутри indexnow.submit_urls.
    """
    try:
        origin = _public_web_origin()
        if not origin.startswith("http"):
            return
        path = _canonical_catalog_path_for_car(car, _get_cached_slug_maps(db))
        _indexnow_submit_urls([f"{origin}{path}"])
    except Exception:  # noqa: BLE001 — SEO-уведомление не должно влиять на ответ API; ошибки логируются в indexnow
        pass


REFRESH_TOKEN_EXPIRE_DAYS = int(os.getenv("REFRESH_TOKEN_EXPIRE_DAYS", "30"))
_webauthn_challenges: dict[str, dict[str, Any]] = {}


def _refresh_token_hash(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _issue_session_tokens(db: Session, user: User, device_name: str | None = None) -> TokenOut:
    refresh_token = secrets.token_urlsafe(48)
    now = datetime.utcnow()
    db.add(
        UserSession(
            user_id=user.id,
            token_hash=_refresh_token_hash(refresh_token),
            device_name=(device_name or "")[:128],
            last_used_at=now,
            expires_at=now + timedelta(days=REFRESH_TOKEN_EXPIRE_DAYS),
        )
    )
    db.commit()
    return TokenOut(access_token=create_access_token(str(user.id)), refresh_token=refresh_token)


def _find_active_session(db: Session, refresh_token: str) -> UserSession:
    token_hash = _refresh_token_hash(refresh_token.strip())
    sess = db.execute(select(UserSession).where(UserSession.token_hash == token_hash)).scalar_one_or_none()
    now = datetime.utcnow()
    if not sess or sess.revoked_at is not None or sess.expires_at <= now:
        raise HTTPException(status_code=401, detail="Invalid or expired session")
    return sess


def _reissue_from_session(
    db: Session, sess: UserSession, device_name: str | None = None
) -> TokenOut:
    """Выдать новый access JWT, не отзывая refresh.

    Тот же refresh остаётся действительным до истечения срока сессии — это нужно,
    чтобы клиентский ПИН (зашифрованный refresh в IndexedDB) не ломался после
    каждого фонового /auth/refresh.
    """
    user = db.execute(
        select(User).options(joinedload(User.role)).where(User.id == sess.user_id)
    ).scalar_one_or_none()
    if not user or not user.is_active:
        raise HTTPException(status_code=401, detail="User is not active")
    assert_user_allowed(db, user)
    now = datetime.utcnow()
    sess.last_used_at = now
    if device_name and device_name.strip():
        sess.device_name = device_name[:128]
    db.commit()
    return TokenOut(access_token=create_access_token(str(user.id)), refresh_token=None)


def _webauthn_rp_id() -> str:
    parsed = urlparse(_public_web_origin())
    return os.getenv("WEBAUTHN_RP_ID") or parsed.hostname or "localhost"


def _webauthn_origin() -> str:
    return os.getenv("WEBAUTHN_ORIGIN") or _public_web_origin()


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_to_bytes(value: str) -> bytes:
    padding = "=" * (-len(value) % 4)
    return base64.urlsafe_b64decode((value + padding).encode("ascii"))


def _json_b64(data: bytes) -> str:
    return _b64url(data)


def _json_b64_to_bytes(value: str) -> bytes:
    return _b64url_to_bytes(value)


def _webauthn_options_payload(options: Any, kind: str, user_id: int) -> dict[str, Any]:
    challenge_id = secrets.token_urlsafe(24)
    payload = json.loads(options_to_json(options))
    _webauthn_challenges[challenge_id] = {
        "challenge": options.challenge,
        "kind": kind,
        "user_id": user_id,
        "expires_at": time.time() + 300,
    }
    payload["challenge_id"] = challenge_id
    return payload


def _consume_webauthn_challenge(challenge_id: str, kind: str, user_id: int | None = None) -> bytes:
    row = _webauthn_challenges.pop(challenge_id, None)
    if not row or row.get("kind") != kind or row.get("expires_at", 0) < time.time():
        raise HTTPException(status_code=400, detail="WebAuthn challenge expired")
    if user_id is not None and row.get("user_id") != user_id:
        raise HTTPException(status_code=400, detail="WebAuthn challenge mismatch")
    return row["challenge"]


def _credential_from_payload(cls: Any, payload: dict[str, Any]) -> Any:
    if cls is RegistrationCredential and parse_registration_credential_json is not None:
        return parse_registration_credential_json(payload)
    if cls is AuthenticationCredential and parse_authentication_credential_json is not None:
        return parse_authentication_credential_json(payload)
    raw = json.dumps(payload)
    if hasattr(cls, "model_validate_json"):
        return cls.model_validate_json(raw)
    if hasattr(cls, "parse_raw"):
        return cls.parse_raw(raw)
    raise TypeError(f"Unsupported WebAuthn credential payload for {cls!r}")


@app.post("/auth/register", response_model=TokenOut)
def register(payload: RegisterIn, request: Request, db: Session = Depends(get_db)):
    assert_public_intake_open(db)
    validate_processing_consent(
        pd_consent=payload.pd_consent,
        consent_version=payload.consent_version,
        terms_accepted=payload.terms_accepted,
        require_terms=True,
    )
    record_consent(
        db,
        request,
        form_code="register",
        email=payload.email,
        phone=payload.phone,
    )
    # Backward-compatible one-step registration for integrations.
    exists = db.execute(select(User).where(User.email == payload.email.lower()).with_for_update()).scalar_one_or_none()
    if exists and exists.email_verified:
        raise HTTPException(status_code=400, detail="Email already registered")
    if exists and not exists.verification_code:
        raise HTTPException(403, "Регистрация для этого адреса недоступна.")
    user_role = db.execute(select(Role).where(Role.code == "user")).scalar_one()
    generated_password = secrets.token_urlsafe(8)
    code = f"{secrets.randbelow(900000) + 100000}"
    expires = datetime.now(timezone.utc) + timedelta(minutes=15)
    if exists:
        exists.phone = payload.phone
        exists.full_name = payload.full_name or exists.full_name
        exists.password_hash = hash_password(generated_password)
        exists.role_id = user_role.id
        exists.is_active = False
        exists.email_verified = False
        exists.must_change_password = True
        exists.verification_code = code
        exists.verification_expires_at = expires
        db.commit()
        db.refresh(exists)
        send_email(
            exists.email,
            "Код подтверждения avtovozom",
            f"Ваш код подтверждения: {code}\nСрок действия: 15 минут.",
        )
        raise HTTPException(
            status_code=202,
            detail="Код подтверждения отправлен на email. Подтвердите регистрацию.",
        )
    user = User(
        email=payload.email.lower(),
        phone=payload.phone,
        password_hash=hash_password(generated_password),
        full_name=payload.full_name,
        role_id=user_role.id,
        is_active=False,
        email_verified=False,
        must_change_password=True,
        verification_code=code,
        verification_expires_at=expires,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    send_email(
        user.email,
        "Код подтверждения avtovozom",
        f"Ваш код подтверждения: {code}\nСрок действия: 15 минут.",
    )
    raise HTTPException(
        status_code=202,
        detail="Код подтверждения отправлен на email. Подтвердите регистрацию.",
    )


@app.post("/auth/register/start", response_model=RegisterStartOut)
def register_start(payload: RegisterIn, request: Request, db: Session = Depends(get_db)):
    assert_public_intake_open(db)
    validate_processing_consent(
        pd_consent=payload.pd_consent,
        consent_version=payload.consent_version,
        terms_accepted=payload.terms_accepted,
        require_terms=True,
    )
    record_consent(
        db,
        request,
        form_code="register",
        email=payload.email,
        phone=payload.phone,
    )
    _upsert_unverified_user_send_code(
        db,
        email=payload.email.lower(),
        phone=payload.phone.strip(),
        full_name=payload.full_name or "",
        email_subject="Код подтверждения avtovozom",
        email_body="Ваш код подтверждения: {code}\nСрок действия: 15 минут.",
        verified_exists_detail="Этот email уже зарегистрирован.",
    )
    return RegisterStartOut(ok=True, message="Код отправлен на email")


@app.post("/auth/register/verify", response_model=RegisterStartOut)
def register_verify(payload: RegisterVerifyIn, db: Session = Depends(get_db)):
    assert_public_intake_open(db)
    user = db.execute(select(User).where(User.email == payload.email.lower()).with_for_update()).scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if user.email_verified and not user.is_active:
        raise HTTPException(403, "Вход недоступен. Проверьте, завершена ли регистрация.")
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    code_in = (payload.code or "").strip()
    if not user.email_verified:
        if not user.verification_code or user.verification_code != code_in:
            raise HTTPException(status_code=400, detail="Неверный код подтверждения")
        if not user.verification_expires_at or user.verification_expires_at < now:
            raise HTTPException(status_code=400, detail="Код подтверждения истек")
        temp_password = secrets.token_urlsafe(8)
        user.password_hash = hash_password(temp_password)
        user.email_verified = True
        user.is_active = True
        user.must_change_password = True
        user.verification_code = None
        user.verification_expires_at = None
        db.commit()
        send_email(
            user.email,
            "Временный пароль avtovozom",
            "Ваш email подтвержден.\n"
            f"Временный пароль для входа: {temp_password}\n"
            "После входа смените пароль в профиле.",
        )
        tokens = _issue_session_tokens(db, user, "Регистрация")
        return RegisterStartOut(
            ok=True,
            message=(
                "Email подтвержден. Временный пароль отправлен на почту. "
                "Вы автоматически вошли в аккаунт."
            ),
            access_token=tokens.access_token,
            refresh_token=tokens.refresh_token,
        )
    if not user.verification_code:
        return RegisterStartOut(ok=True, message="Email уже подтвержден")
    if not user.verification_expires_at or user.verification_expires_at < now:
        user.verification_code = None
        user.verification_expires_at = None
        db.commit()
        raise HTTPException(status_code=400, detail="Код подтверждения истек")
    if user.verification_code != code_in:
        raise HTTPException(status_code=400, detail="Неверный код подтверждения")
    user.verification_code = None
    user.verification_expires_at = None
    db.commit()
    tokens = _issue_session_tokens(db, user, "Email подтверждение")
    return RegisterStartOut(
        ok=True,
        message="Код подтверждён. Вы вошли в аккаунт.",
        access_token=tokens.access_token,
        refresh_token=tokens.refresh_token,
    )


@app.post("/auth/login/otp/start", response_model=OkOut)
def login_otp_start(
    payload: LoginOtpStartIn, request: Request, background_tasks: BackgroundTasks, db: Session = Depends(get_db)
):
    assert_public_intake_open(db)
    host = request.client.host if request.client else ""
    if os.getenv("OTP_BEHIND_CADDY") == "1":
        host = client_ip(request)
    login_otp.limit_requests(host or "unknown")
    login_otp.request_code(db, payload, request, background_tasks)
    return OkOut(ok=True)


@app.post("/auth/login/otp/verify", response_model=TokenOut | OtpProfileRequired)
def login_otp_verify(payload: LoginOtpVerifyIn, db: Session = Depends(get_db)):
    assert_public_intake_open(db)
    user = login_otp.consume_code(db, payload)
    if isinstance(user, OtpProfileRequired):
        return user
    return _issue_session_tokens(db, user, payload.device_name)


@app.post("/auth/login/otp/profile", response_model=TokenOut)
def login_otp_profile(payload: OtpProfileIn, request: Request, db: Session = Depends(get_db)):
    assert_public_intake_open(db)
    user = login_otp.complete_profile(db, payload, request)
    return _issue_session_tokens(db, user, payload.device_name)


@app.post("/auth/login", response_model=TokenOut)
def login(payload: LoginIn, db: Session = Depends(get_db)):
    raw = payload.email.strip()
    if "@" in raw:
        candidates = db.scalars(select(User).where(User.email == raw.lower())).all()
    else:
        digits = "".join(c for c in raw if c.isdigit())
        candidates = []
        if digits:
            phone_norm = func.regexp_replace(User.phone, "[^0-9]", "", "g")
            # A contact number isn't a unique account identifier. Bound password checks.
            candidates = db.scalars(
                select(User).where(User.phone.isnot(None), phone_norm == digits).limit(4)
            ).all()
    if len(candidates) > 3:
        raise HTTPException(409, "Для входа укажите email вместо телефона.")
    matches = [u for u in candidates if verify_password(payload.password, u.password_hash)]
    if not matches:
        raise HTTPException(status_code=401, detail="Invalid credentials")
    if len(matches) != 1:
        raise HTTPException(409, "Для входа укажите email вместо телефона.")
    user = matches[0]
    if not user.email_verified:
        raise HTTPException(status_code=403, detail="Email is not verified")
    if not user.is_active:
        raise HTTPException(status_code=403, detail="User is not active")
    assert_user_allowed(db, user)
    return _issue_session_tokens(db, user, payload.device_name)


@app.post("/auth/refresh", response_model=TokenOut)
def refresh_auth_session(payload: RefreshTokenIn, db: Session = Depends(get_db)):
    sess = _find_active_session(db, payload.refresh_token)
    return _reissue_from_session(db, sess, payload.device_name)


@app.post("/auth/logout-session")
def logout_auth_session(payload: LogoutSessionIn, db: Session = Depends(get_db)):
    if payload.refresh_token:
        try:
            sess = _find_active_session(db, payload.refresh_token)
            sess.revoked_at = datetime.utcnow()
            db.commit()
        except HTTPException:
            pass
    return {"ok": True}


@app.post("/auth/password-reset/start", response_model=RegisterStartOut)
def password_reset_start(payload: PasswordResetStartIn, db: Session = Depends(get_db)):
    assert_public_intake_open(db)
    email = payload.email.strip().lower()
    if not email or "@" not in email:
        raise HTTPException(status_code=400, detail="Укажите корректный email")
    user = db.execute(select(User).where(User.email == email)).scalar_one_or_none()
    # Не раскрываем наличие аккаунта по email.
    generic = RegisterStartOut(
        ok=True,
        message="Если такой email зарегистрирован, мы отправили ссылку для восстановления пароля.",
    )
    if not user or not user.email_verified or not user.is_active:
        return generic

    token = secrets.token_urlsafe(32)
    user.password_reset_token_hash = _password_reset_hash(token)
    user.password_reset_expires_at = datetime.now(timezone.utc).replace(tzinfo=None) + timedelta(minutes=30)
    reset_url = f"{_public_web_origin()}/reset-password?token={token}"
    text_body = (
        "Вы запросили восстановление пароля.\n\n"
        "Перейдите по ссылке, чтобы задать новый пароль:\n"
        f"{reset_url}\n\n"
        "Ссылка действует 30 минут. Если вы не запрашивали восстановление, просто проигнорируйте письмо."
    )
    html_body = (
        "<p>Вы запросили восстановление пароля.</p>"
        "<p><a href=\""
        f"{reset_url}"
        "\">Задать новый пароль</a></p>"
        "<p>Ссылка действует 30 минут. Если вы не запрашивали восстановление, просто проигнорируйте письмо.</p>"
    )
    try:
        # Сначала письмо — иначе при сбое SMTP в БД остаётся «живой» токен, а пользователь видит ошибку.
        send_email(
            user.email,
            "Восстановление пароля avtovozom",
            text_body,
            html_body=html_body,
        )
    except EmailSendError as exc:
        db.rollback()
        raise HTTPException(
            status_code=503,
            detail=(
                "Не удалось отправить письмо через почтовый сервер. "
                "Попробуйте позже. Если вы администратор — проверьте SMTP_* в .env "
                "или GET /admin/smtp-status."
            ),
        ) from exc
    db.commit()
    return generic


@app.post("/auth/password-reset/confirm", response_model=RegisterStartOut)
def password_reset_confirm(payload: PasswordResetConfirmIn, db: Session = Depends(get_db)):
    assert_public_intake_open(db)
    token = payload.token.strip()
    new_password = payload.new_password
    if len(new_password) < 8:
        raise HTTPException(status_code=400, detail="Пароль должен быть не короче 8 символов")
    token_hash = _password_reset_hash(token)
    user = db.execute(
        select(User).where(User.password_reset_token_hash == token_hash)
    ).scalar_one_or_none()
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    expires_at = user.password_reset_expires_at if user else None
    if expires_at is not None and getattr(expires_at, "tzinfo", None) is not None:
        expires_at = expires_at.astimezone(timezone.utc).replace(tzinfo=None)
    if not user or not expires_at or expires_at < now:
        raise HTTPException(status_code=400, detail="Ссылка недействительна или устарела")
    user.password_hash = hash_password(new_password)
    user.must_change_password = False
    user.password_reset_token_hash = None
    user.password_reset_expires_at = None
    db.commit()
    return RegisterStartOut(ok=True, message="Пароль обновлён. Теперь можно войти.")


@app.get("/auth/me", response_model=MeOut)
def me(current_user: User = Depends(get_current_user)):
    return MeOut(
        id=current_user.id,
        email=current_user.email,
        phone=current_user.phone,
        full_name=current_user.full_name,
        display_name=current_user.display_name or "",
        company_name=current_user.company_name,
        role=current_user.role.code,
        email_verified=current_user.email_verified,
        must_change_password=current_user.must_change_password,
    )


@app.post("/devices/register", response_model=OkOut)
def register_push_device(
    payload: PushDeviceRegisterIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    platform = (payload.platform or "").strip().lower()[:16] or "android"
    token = (payload.push_token or "").strip()
    if not token:
        raise HTTPException(status_code=400, detail="push_token required")
    device_name = (payload.device_name or "").strip()[:128]
    # One installation can change owners after an offline logout. Serialize claims
    # even when the token has no row yet (the existing unique key includes user_id).
    if db.get_bind().dialect.name == "postgresql":
        db.execute(
            text("SELECT pg_advisory_xact_lock(12687, hashtext(:token))"),
            {"token": token},
        )
    db.execute(
        delete(UserPushDevice).where(
            UserPushDevice.push_token == token,
            UserPushDevice.user_id != current_user.id,
        )
    )
    row = db.execute(
        select(UserPushDevice).where(
            UserPushDevice.user_id == current_user.id,
            UserPushDevice.push_token == token,
        )
    ).scalar_one_or_none()
    if row:
        row.platform = platform
        row.device_name = device_name
        row.updated_at = datetime.utcnow()
    else:
        db.add(
            UserPushDevice(
                user_id=current_user.id,
                platform=platform,
                push_token=token,
                device_name=device_name,
            )
        )
    db.commit()
    return OkOut(ok=True)


@app.delete("/devices/{push_token:path}", response_model=OkOut)
def unregister_push_device(
    push_token: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    token = (push_token or "").strip()
    if not token:
        raise HTTPException(status_code=400, detail="push_token required")
    row = db.execute(
        select(UserPushDevice).where(
            UserPushDevice.user_id == current_user.id,
            UserPushDevice.push_token == token,
        )
    ).scalar_one_or_none()
    if row:
        db.delete(row)
        db.commit()
    return OkOut(ok=True)


def _favorite_car_ids(db: Session, user_id: int) -> list[int]:
    return list(
        db.execute(select(UserFavorite.car_id).where(UserFavorite.user_id == user_id))
        .scalars()
        .all()
    )


def _get_active_car_or_404(db: Session, car_id: int) -> Car:
    car = db.execute(
        select(Car).where(Car.id == car_id, Car.is_active.is_(True))
    ).scalar_one_or_none()
    if not car:
        raise HTTPException(status_code=404, detail="Car not found")
    return car


@app.get("/favorites/ids", response_model=FavoriteIdsOut)
def favorites_ids(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return FavoriteIdsOut(car_ids=_favorite_car_ids(db, current_user.id))


@app.get("/favorites", response_model=CarsListOut)
def list_favorites(
    page: int = Query(1, ge=1),
    limit: int = Query(24, ge=1, le=100),
    include_breakdown: bool = Query(default=False),
    photo_limit: int | None = Query(default=6, ge=1, le=30),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    base = (
        select(Car)
        .join(UserFavorite, UserFavorite.car_id == Car.id)
        .where(UserFavorite.user_id == current_user.id, Car.is_active.is_(True))
        .options(
            joinedload(Car.brand),
            joinedload(Car.model),
            joinedload(Car.generation),
        )
    )
    total = db.scalar(select(func.count()).select_from(base.subquery())) or 0
    cars = (
        db.execute(
            base.order_by(UserFavorite.created_at.desc(), Car.id.desc())
            .offset((page - 1) * limit)
            .limit(limit)
        )
        .unique()
        .scalars()
        .all()
    )
    _attach_list_photos(db, list(cars), photo_limit)

    snap, cbr_err = build_cbr_snapshot()
    slug_maps = _get_cached_slug_maps(db)
    settings_row = ensure_settings_row(db)
    extras_for_est: dict[str, Any] | None = None
    if snap is not None:
        extras_for_est = parse_additional_expenses_json(
            settings_row.additional_expenses_json
        )
    items: list[CarOut] = []
    for car in cars:
        pb = None
        if include_breakdown:
            try:
                pb = _build_car_price_breakdown(car, row=settings_row, cbr=snap)
            except Exception:
                pb = None
        est: float | None = None
        if pb is not None:
            est = float(pb.total_rub)
        elif snap is not None:
            try:
                est = _compute_estimated_total_rub(
                    car, settings_row, snap, extras=extras_for_est
                )
            except Exception:
                est = None
        items.append(
            _car_to_out(
                car,
                cbr=snap,
                full_import=False,
                slug_maps=slug_maps,
                price_breakdown=pb,
                estimated_total_rub=est,
                photo_limit=photo_limit,
                include_description=False,
            )
        )
    return CarsListOut(items=items, total=total, cbr=snap, cbr_error=cbr_err)


@app.post("/favorites/{car_id}", response_model=FavoriteActionOut)
def add_favorite(
    car_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _get_active_car_or_404(db, car_id)
    existing = db.execute(
        select(UserFavorite).where(
            UserFavorite.user_id == current_user.id,
            UserFavorite.car_id == car_id,
        )
    ).scalar_one_or_none()
    if not existing:
        db.add(UserFavorite(user_id=current_user.id, car_id=car_id))
        try:
            db.commit()
        except IntegrityError:
            db.rollback()
    return FavoriteActionOut(favorited=True)


@app.delete("/favorites/{car_id}", response_model=FavoriteActionOut)
def remove_favorite(
    car_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    db.execute(
        delete(UserFavorite).where(
            UserFavorite.user_id == current_user.id,
            UserFavorite.car_id == car_id,
        )
    )
    db.commit()
    return FavoriteActionOut(favorited=False)


@app.post("/auth/webauthn/register/options")
def webauthn_register_options(
    payload: WebAuthnOptionsIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if generate_registration_options is None:
        raise HTTPException(status_code=503, detail="WebAuthn support is not installed")
    existing = db.execute(
        select(UserWebAuthnCredential).where(UserWebAuthnCredential.user_id == current_user.id)
    ).scalars().all()
    exclude = [
        PublicKeyCredentialDescriptor(id=_b64url_to_bytes(c.credential_id))
        for c in existing
    ]
    options = generate_registration_options(
        rp_id=_webauthn_rp_id(),
        rp_name="avtovozom",
        user_id=str(current_user.id).encode("utf-8"),
        user_name=current_user.email,
        user_display_name=current_user.display_name or current_user.full_name or current_user.email,
        exclude_credentials=exclude,
        authenticator_selection=AuthenticatorSelectionCriteria(
            resident_key=ResidentKeyRequirement.PREFERRED,
            user_verification=UserVerificationRequirement.REQUIRED,
        ),
    )
    return _webauthn_options_payload(options, "register", current_user.id)


@app.post("/auth/webauthn/register/verify")
def webauthn_register_verify(
    payload: WebAuthnVerifyIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if verify_registration_response is None:
        raise HTTPException(status_code=503, detail="WebAuthn support is not installed")
    expected_challenge = _consume_webauthn_challenge(
        payload.challenge_id, "register", current_user.id
    )
    try:
        verification = verify_registration_response(
            credential=_credential_from_payload(RegistrationCredential, payload.credential),
            expected_challenge=expected_challenge,
            expected_origin=_webauthn_origin(),
            expected_rp_id=_webauthn_rp_id(),
            require_user_verification=True,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"WebAuthn registration failed: {exc}") from exc
    credential_id = _b64url(verification.credential_id)
    exists = db.execute(
        select(UserWebAuthnCredential).where(
            UserWebAuthnCredential.credential_id == credential_id
        )
    ).scalar_one_or_none()
    transports = ",".join(payload.credential.get("response", {}).get("transports", []) or [])
    if exists:
        exists.user_id = current_user.id
        exists.public_key = _json_b64(verification.credential_public_key)
        exists.sign_count = verification.sign_count
        exists.transports = transports
    else:
        db.add(
            UserWebAuthnCredential(
                user_id=current_user.id,
                credential_id=credential_id,
                public_key=_json_b64(verification.credential_public_key),
                sign_count=verification.sign_count,
                transports=transports,
            )
        )
    db.commit()
    return {"ok": True}


@app.post("/auth/webauthn/login/options")
def webauthn_login_options(payload: WebAuthnOptionsIn, db: Session = Depends(get_db)):
    if generate_authentication_options is None:
        raise HTTPException(status_code=503, detail="WebAuthn support is not installed")
    credentials = db.execute(select(UserWebAuthnCredential)).scalars().all()
    allow_credentials = [
        PublicKeyCredentialDescriptor(id=_b64url_to_bytes(c.credential_id))
        for c in credentials
    ]
    options = generate_authentication_options(
        rp_id=_webauthn_rp_id(),
        allow_credentials=allow_credentials,
        user_verification=UserVerificationRequirement.REQUIRED,
    )
    return _webauthn_options_payload(options, "login", 0)


@app.post("/auth/webauthn/login/verify", response_model=TokenOut)
def webauthn_login_verify(payload: WebAuthnVerifyIn, db: Session = Depends(get_db)):
    if verify_authentication_response is None:
        raise HTTPException(status_code=503, detail="WebAuthn support is not installed")
    expected_challenge = _consume_webauthn_challenge(payload.challenge_id, "login")
    credential_id = payload.credential.get("id") or payload.credential.get("rawId")
    stored = None
    if credential_id:
        # Browsers send `id` as base64url; rawId may be equivalent depending on the wrapper.
        stored = db.execute(
            select(UserWebAuthnCredential).where(
                UserWebAuthnCredential.credential_id == credential_id
            )
        ).scalar_one_or_none()
    if not stored:
        raise HTTPException(status_code=401, detail="Unknown WebAuthn credential")
    try:
        verification = verify_authentication_response(
            credential=_credential_from_payload(AuthenticationCredential, payload.credential),
            expected_challenge=expected_challenge,
            expected_origin=_webauthn_origin(),
            expected_rp_id=_webauthn_rp_id(),
            credential_public_key=_json_b64_to_bytes(stored.public_key),
            credential_current_sign_count=stored.sign_count,
            require_user_verification=True,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"WebAuthn authentication failed: {exc}") from exc
    stored.sign_count = verification.new_sign_count
    stored.last_used_at = datetime.utcnow()
    user = db.execute(
        select(User).options(joinedload(User.role)).where(User.id == stored.user_id)
    ).scalar_one_or_none()
    if not user or not user.is_active:
        raise HTTPException(status_code=401, detail="User is not active")
    return _issue_session_tokens(db, user, payload.device_name or "Passkey")


@app.patch("/profile", response_model=MeOut)
def update_profile(
    payload: ProfileUpdateIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if payload.full_name is not None:
        current_user.full_name = payload.full_name.strip()
    if payload.phone is not None:
        current_user.phone = payload.phone.strip() or None
    if payload.display_name is not None:
        current_user.display_name = payload.display_name.strip()[:128]
    if payload.company_name is not None:
        if current_user.role.code != "dealer":
            raise HTTPException(
                status_code=400,
                detail="Название компании доступно только для роли «дилер».",
            )
        s = payload.company_name.strip()
        current_user.company_name = s[:255] if s else None
    db.commit()
    db.refresh(current_user)
    return MeOut(
        id=current_user.id,
        email=current_user.email,
        phone=current_user.phone,
        full_name=current_user.full_name,
        display_name=current_user.display_name or "",
        company_name=current_user.company_name,
        role=current_user.role.code,
        email_verified=current_user.email_verified,
        must_change_password=current_user.must_change_password,
    )


@app.post("/profile/password")
def change_profile_password(
    payload: PasswordChangeIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    old_password = (payload.old_password or "").strip()
    new_password = (payload.new_password or "").strip()
    if not old_password:
        raise HTTPException(status_code=400, detail="Введите текущий пароль")
    if not verify_password(old_password, current_user.password_hash):
        raise HTTPException(status_code=400, detail="Неверный текущий пароль")
    if len(new_password) < 8:
        raise HTTPException(status_code=400, detail="Новый пароль должен быть не короче 8 символов")
    if new_password == old_password:
        raise HTTPException(status_code=400, detail="Новый пароль должен отличаться от текущего")
    current_user.password_hash = hash_password(new_password)
    current_user.must_change_password = False
    db.commit()
    return {"ok": True}


@app.get("/cars", response_model=CarsListOut)
def list_cars(
    q: str | None = Query(default=None),
    brand_id: int | None = None,
    model_id: int | None = None,
    generation_id: int | None = None,
    year_from: int | None = None,
    year_to: int | None = None,
    engine_from: int | None = None,
    engine_to: int | None = None,
    hp_from: int | None = None,
    hp_to: int | None = None,
    cny_from: float | None = None,
    cny_to: float | None = None,
    mileage_to: int | None = None,
    transmission: str | None = Query(
        default=None,
        description="КПП: at|amt|cvt|mt|auto|manual",
    ),
    fuel_type: str | None = Query(
        default=None,
        description="Тип топлива: gasoline|hybrid|electric",
    ),
    rub_from: float | None = None,
    rub_to: float | None = None,
    exclude_id: int | None = None,
    manufacturer: str | None = None,
    sort: str | None = Query(
        default="date_desc",
        description="date_desc|date_asc|price_asc|price_desc|relevance|year_desc|year_asc|mileage_asc|power_desc",
    ),
    include_breakdown: bool = Query(
        default=False,
        description="Если true — считать ориентировочную детализацию итоговой цены (тяжелее).",
    ),
    photo_limit: int | None = Query(
        default=None,
        ge=1,
        le=30,
        description="Ограничить число фото в каждом объявлении (меньше ответ для списков).",
    ),
    is_popular: bool | None = Query(
        default=None,
        description="Если true — только объявления с флагом витрины «Популярные модели».",
    ),
    is_new: bool | None = Query(
        default=None, description="Состояние: true — новые, false — с пробегом, без параметра — все.",
    ),
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
):
    stmt = (
        select(Car)
        .where(Car.is_active.is_(True))
    )
    qs = (q or "").strip()
    man = (manufacturer or "").strip()

    if qs:
        stmt = (
            stmt.join(CarBrand, Car.brand_id == CarBrand.id)
            .join(CarModel, Car.model_id == CarModel.id)
            .where(
                or_(
                    Car.title.ilike(f"%{qs}%"),
                    Car.description.ilike(f"%{qs}%"),
                    CarBrand.name.ilike(f"%{qs}%"),
                    CarModel.name.ilike(f"%{qs}%"),
                )
            )
        )
    elif man:
        stmt = stmt.join(CarBrand, Car.brand_id == CarBrand.id).where(
            CarBrand.name.ilike(f"%{man}%")
        )

    if brand_id is not None:
        stmt = stmt.where(Car.brand_id == brand_id)
    if model_id is not None:
        stmt = stmt.where(Car.model_id == model_id)
    if generation_id is not None:
        stmt = stmt.where(Car.generation_id == generation_id)
    if is_popular is True:
        stmt = stmt.where(Car.is_popular.is_(True))
    if is_new is not None:
        stmt = stmt.where(Car.is_new.is_(is_new))

    # Фильтр rub_from/rub_to — по цене «под ключ» (акция или estimated_total_rub), не по CNY.
    filter_by_turnkey = (
        (rub_from is not None or rub_to is not None)
        and cny_from is None
        and cny_to is None
    )

    if year_from is not None:
        stmt = stmt.where(Car.year >= year_from)
    if year_to is not None:
        stmt = stmt.where(Car.year <= year_to)
    if engine_from is not None:
        stmt = stmt.where(Car.engine_volume_cc >= engine_from)
    if engine_to is not None:
        stmt = stmt.where(Car.engine_volume_cc <= engine_to)
    if hp_from is not None:
        stmt = stmt.where(Car.horsepower >= hp_from)
    if hp_to is not None:
        stmt = stmt.where(Car.horsepower <= hp_to)
    if cny_from is not None:
        stmt = stmt.where(Car.price_cny >= cny_from)
    if cny_to is not None:
        stmt = stmt.where(Car.price_cny <= cny_to)
    if mileage_to is not None:
        stmt = stmt.where(Car.mileage_km.isnot(None), Car.mileage_km <= mileage_to)
    stmt = apply_transmission_filter(stmt, transmission)
    stmt = apply_fuel_type_filter(stmt, fuel_type)
    if exclude_id is not None:
        stmt = stmt.where(Car.id != exclude_id)

    snap, cbr_err = build_cbr_snapshot()
    slug_maps = _get_cached_slug_maps(db)
    settings_row = ensure_settings_row(db)
    extras_for_est: dict[str, Any] | None = None
    if snap is not None:
        extras_for_est = parse_additional_expenses_json(
            settings_row.additional_expenses_json
        )

    s = (sort or "date_desc").strip().lower()
    est_by_id: dict[int, float] = {}
    list_load_opts = (
        joinedload(Car.brand),
        joinedload(Car.model),
        joinedload(Car.generation),
    )
    effective_rub = _effective_turnkey_rub_sql()

    if filter_by_turnkey and snap is not None:
        # Денормализованный estimated_total_rub / special_offer_rub → фильтр/сорт в SQL.
        ensure_active_estimates_fresh(
            db, snap=snap, settings_row=settings_row, extras=extras_for_est
        )
        freshness = estimate_freshness_key(snap)
        turnkey_stmt = stmt.where(
            or_(
                and_(Car.special_offer_rub.isnot(None), Car.special_offer_rub > 0),
                and_(
                    Car.estimated_total_rub.isnot(None),
                    Car.estimate_cbr_date == freshness,
                ),
            )
        )
        if rub_from is not None:
            turnkey_stmt = turnkey_stmt.where(effective_rub >= float(rub_from))
        if rub_to is not None:
            turnkey_stmt = turnkey_stmt.where(effective_rub <= float(rub_to))
        total = db.scalar(select(func.count()).select_from(turnkey_stmt.subquery())) or 0
        if s == "price_asc":
            order = (effective_rub.asc().nulls_last(), Car.id.desc())
        elif s == "price_desc":
            order = (effective_rub.desc().nulls_last(), Car.id.desc())
        elif s == "date_asc":
            order = (Car.created_at.asc(), Car.id.asc())
        elif s == "year_desc":
            order = (Car.year.desc().nulls_last(), Car.id.desc())
        elif s == "year_asc":
            order = (Car.year.asc().nulls_last(), Car.id.desc())
        elif s == "mileage_asc":
            order = (Car.mileage_km.asc().nulls_last(), Car.id.desc())
        elif s == "power_desc":
            order = (Car.horsepower.desc().nulls_last(), Car.id.desc())
        elif s == "relevance":
            order = (Car.is_popular.desc(), Car.created_at.desc(), Car.id.desc())
        else:
            order = (Car.created_at.desc(), Car.id.desc())
        cars = list(
            db.execute(
                turnkey_stmt.options(*list_load_opts)
                .order_by(*order)
                .offset((page - 1) * limit)
                .limit(limit)
            )
            .unique()
            .scalars()
            .all()
        )
        for c in cars:
            if c.estimated_total_rub is not None:
                est_by_id[c.id] = float(c.estimated_total_rub)
    elif filter_by_turnkey:
        # Нет курса ЦБ — пустой результат по «под ключ».
        total = 0
        cars = []
    else:
        total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
        if s == "price_asc":
            order = (Car.price_cny.asc(), Car.id.desc())
        elif s == "price_desc":
            order = (Car.price_cny.desc(), Car.id.desc())
        elif s == "date_asc":
            order = (Car.created_at.asc(), Car.id.asc())
        elif s == "year_desc":
            order = (Car.year.desc().nulls_last(), Car.id.desc())
        elif s == "year_asc":
            order = (Car.year.asc().nulls_last(), Car.id.desc())
        elif s == "mileage_asc":
            order = (Car.mileage_km.asc().nulls_last(), Car.id.desc())
        elif s == "power_desc":
            order = (Car.horsepower.desc().nulls_last(), Car.id.desc())
        elif s == "relevance":
            order = (Car.is_popular.desc(), Car.created_at.desc(), Car.id.desc())
        else:
            order = (Car.created_at.desc(), Car.id.desc())
        cars = list(
            db.execute(
                stmt.options(*list_load_opts)
                .order_by(*order)
                .offset((page - 1) * limit)
                .limit(limit)
            )
            .unique()
            .scalars()
            .all()
        )

    _attach_list_photos(db, list(cars), photo_limit)

    items: list[CarOut] = []
    for car in cars:
        pb = None
        if include_breakdown:
            try:
                pb = _build_car_price_breakdown(car, row=settings_row, cbr=snap)
            except Exception:
                pb = None
        est: float | None = est_by_id.get(car.id)
        if est is None:
            if pb is not None:
                est = float(pb.total_rub)
            elif snap is not None:
                est = stored_estimate_if_fresh(car, estimate_freshness_key(snap))
                if est is None:
                    try:
                        est = refresh_car_stored_estimate(
                            db,
                            car,
                            snap=snap,
                            settings_row=settings_row,
                            extras=extras_for_est,
                            commit=False,
                        )
                    except Exception:
                        est = None
        items.append(
            _car_to_out(
                car,
                cbr=snap,
                full_import=False,
                slug_maps=slug_maps,
                price_breakdown=pb,
                estimated_total_rub=est,
                photo_limit=photo_limit,
                include_description=False,
            )
        )
    if snap is not None and cars:
        try:
            db.commit()
        except Exception:
            db.rollback()
    return CarsListOut(items=items, total=total, cbr=snap, cbr_error=cbr_err)


@app.get("/cars/{car_id}", response_model=CarOut)
def get_car(car_id: int, db: Session = Depends(get_db)):
    car = db.execute(
        select(Car)
        .options(
            joinedload(Car.brand),
            joinedload(Car.model),
            joinedload(Car.generation),
            joinedload(Car.trim),
            joinedload(Car.photos),
        )
        .where(Car.id == car_id, Car.is_active.is_(True))
    ).unique().scalar_one_or_none()
    if not car:
        raise HTTPException(status_code=404, detail="Car not found")
    has_pub = False
    if car.created_by_user_id is not None:
        seller = (
            db.execute(
                select(User)
                .where(User.id == car.created_by_user_id)
                .options(joinedload(User.role))
            )
            .unique()
            .scalar_one_or_none()
        )
        has_pub = bool(seller and seller.role and seller.role.code == "dealer")
    snap, _ = build_cbr_snapshot()
    settings_row = ensure_settings_row(db)
    price_breakdown = None
    try:
        price_breakdown = _build_car_price_breakdown(car, row=settings_row, cbr=snap)
    except Exception:
        price_breakdown = None
    est: float | None = None
    if price_breakdown is not None:
        est = float(price_breakdown.total_rub)
    elif snap is not None:
        try:
            est = _compute_estimated_total_rub(car, settings_row, snap)
        except Exception:
            est = None
    slug_maps = _get_cached_slug_maps(db)
    return _car_to_out(
        car,
        cbr=snap,
        full_import=bool(snap),
        has_public_dealer_profile=has_pub,
        slug_maps=slug_maps,
        price_breakdown=price_breakdown,
        estimated_total_rub=est,
        include_trim=True,
    )


@app.get("/public/dealers/{user_id}", response_model=DealerPublicProfileOut)
def public_dealer_profile(user_id: int, db: Session = Depends(get_db)):
    user = (
        db.execute(select(User).where(User.id == user_id).options(joinedload(User.role)))
        .unique()
        .scalar_one_or_none()
    )
    if not user or not user.is_active or user.role.code != "dealer":
        raise HTTPException(status_code=404, detail="Dealer not found")

    stmt = (
        select(Car)
        .options(
            joinedload(Car.brand),
            joinedload(Car.model),
            joinedload(Car.generation),
        )
        .where(Car.created_by_user_id == user_id, Car.is_active.is_(True))
        .order_by(Car.updated_at.desc())
        .limit(100)
    )
    cars = db.execute(stmt).unique().scalars().all()
    _attach_list_photos(db, list(cars), 8)
    snap, _ = build_cbr_snapshot()
    slug_maps = _get_cached_slug_maps(db)
    settings_row = ensure_settings_row(db)
    extras_est: dict[str, Any] | None = None
    if snap is not None:
        extras_est = parse_additional_expenses_json(
            settings_row.additional_expenses_json
        )
    items: list[CarOut] = []
    for c in cars:
        est: float | None = None
        if snap is not None:
            try:
                est = _compute_estimated_total_rub(
                    c, settings_row, snap, extras=extras_est
                )
            except Exception:
                est = None
        items.append(
            _car_to_out(
                c,
                cbr=snap,
                full_import=False,
                slug_maps=slug_maps,
                price_breakdown=None,
                estimated_total_rub=est,
                include_description=False,
                photo_limit=4,
            )
        )
    co = (user.company_name or "").strip()
    dn = (user.display_name or "").strip()
    fn = (user.full_name or "").strip()
    headline = co or dn or fn or user.email
    return DealerPublicProfileOut(
        user_id=user.id,
        display_name=user.display_name or "",
        company_name=user.company_name,
        headline=headline,
        listings_total=len(items),
        cars=items,
    )


_MAX_STAFF_UPLOAD_BYTES = 10 * 1024 * 1024


def _optional_mileage(mileage_km_raw: str | None) -> int | None:
    if mileage_km_raw is None:
        return None
    s = str(mileage_km_raw).strip()
    if not s:
        return None
    try:
        return int(s)
    except ValueError:
        raise HTTPException(
            status_code=400, detail="mileage_km must be an integer"
        ) from None


def _optional_positive_int_form(raw: str | None, *, field: str) -> int | None:
    if raw is None:
        return None
    s = str(raw).strip()
    if not s:
        return None
    try:
        value = int(s)
    except ValueError:
        raise HTTPException(
            status_code=400, detail=f"{field} must be an integer"
        ) from None
    if value <= 0:
        return None
    return value


def _normalize_ev_hybrid_form_fields(
    fuel_type: str | None,
    electric_power_30min_hp: str | None,
    hybrid_layout: str | None,
    ice_power_hp: str | None = None,
) -> tuple[int | None, str | None, int | None]:
    """Очищает поля таможни EV/гибрида, если топливо не требует их.

    Returns: (electric_power_30min_hp, hybrid_layout, ice_power_hp).
    """
    from .car_estimates import engine_type_from_fuel_type, normalize_car_hybrid_layout

    engine = engine_type_from_fuel_type((fuel_type or "").strip() or None)
    power_30 = _optional_positive_int_form(
        electric_power_30min_hp, field="electric_power_30min_hp"
    )
    layout = normalize_car_hybrid_layout(hybrid_layout)
    ice = _optional_positive_int_form(ice_power_hp, field="ice_power_hp")
    if engine == "electric":
        return power_30, None, None
    if engine == "hybrid":
        # Мощность ДВС нужна только параллельной схеме.
        return power_30, layout, ice if layout == "parallel" else None
    return None, None, None


def _validated_body_color_slug_form(raw: str | None) -> str | None:
    if raw is None:
        return None
    s = str(raw).strip()
    if not s:
        return None
    sl = slug_from_form(s)
    if sl is None:
        raise HTTPException(status_code=400, detail="Некорректный цвет кузова")
    return sl


def _optional_generation_id_form(raw: str | None) -> int | None:
    if raw is None:
        return None
    s = str(raw).strip()
    if not s:
        return None
    try:
        return int(s)
    except ValueError:
        raise HTTPException(
            status_code=400, detail="generation_id must be an integer"
        ) from None


def _optional_bool_form(raw: str | None) -> bool | None:
    """Form-поле чекбокса: '1'/'true'/'on' → True, '0'/'false' → False, пусто → None."""
    if raw is None:
        return None
    s = str(raw).strip().lower()
    if not s:
        return None
    if s in ("1", "true", "yes", "on"):
        return True
    if s in ("0", "false", "no", "off"):
        return False
    raise HTTPException(status_code=400, detail="Invalid boolean form value")


def _assert_generation_belongs_to_model(
    db: Session, generation_id: int | None, model_id: int
) -> None:
    if generation_id is None:
        return
    g = db.execute(
        select(CarGeneration).where(CarGeneration.id == generation_id)
    ).scalar_one_or_none()
    if not g or g.model_id != model_id:
        raise HTTPException(
            status_code=400, detail="generation_id does not match model_id"
        )


def _optional_trim_id_form(raw: str | None) -> int | None:
    if raw is None:
        return None
    s = str(raw).strip()
    if not s:
        return None
    try:
        return int(s)
    except ValueError:
        raise HTTPException(status_code=400, detail="trim_id must be an integer") from None


def _trim_brief_name(trim: CarTrim) -> str:
    return (trim.name_ru or trim.name_normalized or trim.name_zh or "Комплектация").strip()


def _assert_trim_belongs_to_car(
    db: Session,
    trim_id: int,
    *,
    model_id: int,
    generation_id: int | None,
) -> None:
    trim = db.get(CarTrim, trim_id)
    if not trim:
        raise HTTPException(status_code=400, detail="trim_id not found")
    if trim.model_id != model_id:
        raise HTTPException(status_code=400, detail="trim_id does not match model_id")
    if trim.generation_id is not None and trim.generation_id != generation_id:
        raise HTTPException(
            status_code=400, detail="trim_id does not match generation_id"
        )


def _allocate_generation_slug(db: Session, model_id: int, display_name: str) -> str:
    base = slug_for_generation_url(display_name)
    used = set(
        db.execute(
            select(CarGeneration.slug).where(CarGeneration.model_id == model_id)
        ).scalars().all()
    )
    cand = base
    n = 0
    while cand in used:
        n += 1
        cand = f"{base}-{n}"
    return cand


async def _update_car_from_multipart(
    db: Session,
    car: Car,
    car_id: int,
    *,
    brand_id: int,
    model_id: int,
    generation_id: int | None,
    title: str,
    description: str,
    year: int,
    mileage_km: str | None,
    engine_volume_cc: int,
    horsepower: int,
    fuel_type: str | None,
    electric_power_30min_hp: str | None = None,
    hybrid_layout: str | None = None,
    ice_power_hp: str | None = None,
    transmission: str | None,
    drive_type: str | None,
    location_city: str | None,
    price_cny: float,
    special_offer_rub: str | None = None,
    registration_date: str | None,
    production_date: str | None,
    body_color_slug: str | None,
    photos: list[UploadFile] | None,
    remove_photo_ids: str | None = None,
    trim_id: int | None = None,
    is_popular: bool | None = None,
    is_new: bool | None = None,
) -> CarOut:
    model_row = db.execute(
        select(CarModel).where(CarModel.id == model_id)
    ).scalar_one_or_none()
    if not model_row or model_row.brand_id != brand_id:
        raise HTTPException(
            status_code=400, detail="model_id does not match brand_id"
        )
    _assert_generation_belongs_to_model(db, generation_id, model_id)
    if trim_id is not None:
        _assert_trim_belongs_to_car(
            db, trim_id, model_id=model_id, generation_id=generation_id
        )

    upload_list = list(photos or [])
    if len(upload_list) > 15:
        raise HTTPException(status_code=400, detail="Too many photos (max 15)")

    blobs: list[bytes] = []
    for uf in upload_list:
        data = await uf.read()
        if len(data) > _MAX_STAFF_UPLOAD_BYTES:
            raise HTTPException(
                status_code=400, detail="Each photo must be at most 10 MB"
            )
        blobs.append(data)

    car.brand_id = brand_id
    car.model_id = model_id
    car.generation_id = generation_id
    car.title = title.strip() or "Без названия"
    car.description = (description or "").strip()
    car.year = year
    car.mileage_km = _optional_mileage(mileage_km)
    car.engine_volume_cc = engine_volume_cc
    car.horsepower = horsepower
    fuel_clean = (fuel_type or "").strip() or None
    car.fuel_type = fuel_clean
    power_30, layout, ice = _normalize_ev_hybrid_form_fields(
        fuel_clean, electric_power_30min_hp, hybrid_layout, ice_power_hp
    )
    car.electric_power_30min_hp = power_30
    car.hybrid_layout = layout
    car.ice_power_hp = ice
    car.transmission = normalize_transmission_ru(transmission)
    car.drive_type = (drive_type or "").strip() or None
    car.location_city = (location_city or "").strip() or None
    car.price_cny = float(price_cny)
    car.special_offer_rub = _optional_special_offer_rub(special_offer_rub)
    car.registration_date = (registration_date or "").strip() or None
    car.production_date = (production_date or "").strip() or None
    car.body_color_slug = _validated_body_color_slug_form(body_color_slug)
    if trim_id is not None:
        car.trim_id = trim_id
    if is_popular is not None:
        car.is_popular = bool(is_popular)
    if is_new is not None:
        car.is_new = is_new

    raw_rm = (remove_photo_ids or "").strip()
    if raw_rm:
        id_list: list[int] = []
        for part in raw_rm.split(","):
            part = part.strip()
            if part.isdigit():
                id_list.append(int(part))
        if id_list:
            ph_rows = (
                db.execute(
                    select(CarPhoto).where(
                        CarPhoto.car_id == car.id,
                        CarPhoto.id.in_(id_list),
                    )
                )
                .scalars()
                .all()
            )
            urls_rm = [p.storage_url for p in ph_rows]
            for p in ph_rows:
                db.delete(p)
            db.flush()
            delete_car_photo_files(car_id, urls_rm)

    if blobs:
        db.execute(delete(CarPhoto).where(CarPhoto.car_id == car.id))
        db.commit()
        car_dir = MEDIA_ROOT / "cars" / str(car_id)
        if car_dir.is_dir():
            try:
                shutil.rmtree(car_dir)
            except OSError:
                pass
        paths = save_uploaded_car_photos(car.id, blobs)
        if not paths:
            raise HTTPException(
                status_code=400,
                detail="No valid image files (use JPEG, PNG, WebP, or GIF)",
            )
        for i, url in enumerate(paths):
            db.add(CarPhoto(car_id=car.id, storage_url=url, sort_order=i))
        db.commit()
    else:
        db.commit()

    car = (
        db.execute(
            select(Car)
            .options(
                joinedload(Car.brand),
                joinedload(Car.model),
                joinedload(Car.generation),
                joinedload(Car.photos),
            )
            .where(Car.id == car_id)
        )
        .unique()
        .scalar_one()
    )
    _ping_indexnow_for_car(db, car)
    snap, _ = build_cbr_snapshot()
    try:
        refresh_car_stored_estimate(db, car, snap=snap, commit=True)
    except Exception:
        pass
    slug_maps = _get_cached_slug_maps(db)
    return _car_to_out(car, cbr=snap, full_import=bool(snap), slug_maps=slug_maps)


@app.get("/staff/catalog/brands", response_model=list[CarBrandBriefOut])
def staff_catalog_brands(
    response: Response,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin", "moderator", "dealer")),
):
    response.headers["Cache-Control"] = "no-store"
    return db.execute(select(CarBrand).order_by(CarBrand.name)).scalars().all()


@app.get("/staff/catalog/models", response_model=list[CarModelBriefOut])
def staff_catalog_models(
    response: Response,
    brand_id: int = Query(...),
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin", "moderator", "dealer")),
):
    response.headers["Cache-Control"] = "no-store"
    return (
        db.execute(
            select(CarModel)
            .where(CarModel.brand_id == brand_id)
            .order_by(CarModel.name)
        )
        .scalars()
        .all()
    )


@app.get(
    "/staff/catalog/generations",
    response_model=list[CatalogTreeGenerationOut],
)
def staff_catalog_generations(
    response: Response,
    model_id: int = Query(...),
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin", "moderator", "dealer")),
):
    listing_per_generation = {
        row[0]: row[1]
        for row in db.execute(
            select(Car.generation_id, func.count(Car.id))
            .where(Car.is_active.is_(True), Car.generation_id.isnot(None))
            .group_by(Car.generation_id)
        ).all()
    }
    gens = (
        db.execute(
            select(CarGeneration)
            .where(CarGeneration.model_id == model_id)
            .order_by(CarGeneration.name)
        )
        .scalars()
        .all()
    )
    response.headers["Cache-Control"] = "no-store"
    return [
        CatalogTreeGenerationOut(
            id=g.id,
            name=g.name,
            slug=g.slug,
            listings_count=listing_per_generation.get(g.id, 0),
        )
        for g in gens
    ]


@app.get(
    "/staff/catalog/trims",
    response_model=list[CarTrimBriefOut],
)
def staff_catalog_trims(
    response: Response,
    model_id: int = Query(...),
    generation_id: str | None = Query(None),
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin", "moderator", "dealer")),
):
    """Комплектации модели для формы редактирования объявления."""
    gid = None
    if generation_id is not None and str(generation_id).strip():
        gid = _optional_generation_id_form(generation_id)
        _assert_generation_belongs_to_model(db, gid, model_id)

    q = (
        select(CarTrim)
        .options(joinedload(CarTrim.generation))
        .where(CarTrim.model_id == model_id)
    )
    if gid is None:
        q = q.where(CarTrim.generation_id.is_(None))
    else:
        q = q.where(
            or_(CarTrim.generation_id == gid, CarTrim.generation_id.is_(None))
        )
    trims = (
        db.execute(q.order_by(CarTrim.name_ru.asc(), CarTrim.id.asc()))
        .scalars()
        .unique()
        .all()
    )
    response.headers["Cache-Control"] = "no-store"
    return [
        CarTrimBriefOut(
            id=t.id,
            name_ru=_trim_brief_name(t),
            generation_id=t.generation_id,
            generation_name=(t.generation.name if t.generation is not None else None),
        )
        for t in trims
    ]


@app.get("/admin/car-brands", response_model=list[CarBrandBriefOut])
def admin_list_car_brands(
    response: Response,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin")),
):
    response.headers["Cache-Control"] = "no-store"
    return (
        db.execute(select(CarBrand).order_by(CarBrand.name.asc()))
        .scalars()
        .all()
    )


@app.get("/admin/faq", response_model=list[FaqItemOut])
def admin_faq_list(
    response: Response,
    section: str | None = None,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin")),
):
    response.headers["Cache-Control"] = "no-store"
    q = select(FaqItem).order_by(FaqItem.sort_order.asc(), FaqItem.id.asc())
    if section:
        q = q.where(FaqItem.section == normalize_faq_section(section))
    rows = db.execute(q).scalars().all()
    return rows


@app.post("/admin/faq", response_model=FaqItemOut, status_code=status.HTTP_201_CREATED)
def admin_faq_create(
    payload: FaqItemCreateIn,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin")),
):
    sort_order = payload.sort_order
    if sort_order is None:
        max_order = db.scalar(select(func.max(FaqItem.sort_order))) or 0
        sort_order = max_order + 10
    row = FaqItem(
        question=payload.question.strip(),
        answer=payload.answer.strip(),
        section=normalize_faq_section(payload.section),
        sort_order=sort_order,
        is_published=payload.is_published,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return row


@app.patch("/admin/faq/{item_id}", response_model=FaqItemOut)
def admin_faq_update(
    item_id: int,
    payload: FaqItemUpdateIn,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin")),
):
    row = db.execute(select(FaqItem).where(FaqItem.id == item_id)).scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=404, detail="FAQ item not found")
    data = payload.model_dump(exclude_unset=True)
    if "question" in data and data["question"] is not None:
        row.question = data["question"].strip()
    if "answer" in data and data["answer"] is not None:
        row.answer = data["answer"].strip()
    if "section" in data and data["section"] is not None:
        row.section = normalize_faq_section(data["section"])
    if "sort_order" in data and data["sort_order"] is not None:
        row.sort_order = data["sort_order"]
    if "is_published" in data and data["is_published"] is not None:
        row.is_published = data["is_published"]
    db.commit()
    db.refresh(row)
    return row


@app.delete("/admin/faq/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
def admin_faq_delete(
    item_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin")),
):
    row = db.execute(select(FaqItem).where(FaqItem.id == item_id)).scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=404, detail="FAQ item not found")
    db.delete(row)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@app.patch("/admin/car-brands/{brand_id}", response_model=CarBrandBriefOut)
def admin_patch_car_brand(
    brand_id: int,
    payload: CarBrandUpdateIn,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin")),
):
    row = db.get(CarBrand, brand_id)
    if not row:
        raise HTTPException(status_code=404, detail="Марка не найдена")
    data = payload.model_dump(exclude_unset=True)
    if "name" in data and data["name"] is not None:
        name = str(data["name"]).strip()
        if not name:
            raise HTTPException(status_code=400, detail="Пустое название")
        dup = db.execute(
            select(CarBrand).where(
                func.lower(CarBrand.name) == name.lower(),
                CarBrand.id != brand_id,
            )
        ).scalar_one_or_none()
        if dup:
            raise HTTPException(status_code=400, detail="Такая марка уже есть в справочнике")
        row.name = name
    if "quick_filter_rank" in data:
        row.quick_filter_rank = data["quick_filter_rank"]
    if "is_popular" in data and data["is_popular"] is not None:
        row.is_popular = bool(data["is_popular"])
    db.commit()
    db.refresh(row)
    _invalidate_slug_maps_cache()
    return row


@app.get("/admin/car-brands/{brand_id}/models", response_model=list[CarModelBriefOut])
def admin_list_car_models(
    brand_id: int,
    response: Response,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin")),
):
    response.headers["Cache-Control"] = "no-store"
    if not db.get(CarBrand, brand_id):
        raise HTTPException(status_code=404, detail="Марка не найдена")
    return (
        db.execute(
            select(CarModel)
            .where(CarModel.brand_id == brand_id)
            .order_by(CarModel.name.asc())
        )
        .scalars()
        .all()
    )


@app.patch("/admin/car-models/{model_id}", response_model=CarModelBriefOut)
def admin_patch_car_model(
    model_id: int,
    payload: CarModelUpdateIn,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin")),
):
    row = db.get(CarModel, model_id)
    if not row:
        raise HTTPException(status_code=404, detail="Модель не найдена")
    data = payload.model_dump(exclude_unset=True)
    if "name" in data and data["name"] is not None:
        name = str(data["name"]).strip()
        if not name:
            raise HTTPException(status_code=400, detail="Пустое название")
        dup = db.execute(
            select(CarModel).where(
                CarModel.brand_id == row.brand_id,
                func.lower(CarModel.name) == name.lower(),
                CarModel.id != model_id,
            )
        ).scalar_one_or_none()
        if dup:
            raise HTTPException(status_code=400, detail="Такая модель уже есть у этой марки")
        row.name = name
    if "is_popular" in data and data["is_popular"] is not None:
        row.is_popular = bool(data["is_popular"])
    db.commit()
    db.refresh(row)
    return row


@app.post("/admin/car-brands/{brand_id}/logo", response_model=CarBrandBriefOut)
async def admin_upload_car_brand_logo(
    brand_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin")),
):
    row = db.get(CarBrand, brand_id)
    if not row:
        raise HTTPException(status_code=404, detail="Марка не найдена")
    data = await file.read()
    if len(data) > 2 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Файл не больше 2 МБ")
    old = row.logo_storage_url
    try:
        path = save_brand_logo(brand_id, data)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    if not path:
        raise HTTPException(
            status_code=400,
            detail="Недопустимый формат (нужен JPEG, PNG, WebP или GIF)",
        )
    if old and old != path:
        delete_brand_logo_files(brand_id, [old])
    row.logo_storage_url = path
    db.commit()
    db.refresh(row)
    return row


@app.delete("/admin/car-brands/{brand_id}/logo", response_model=CarBrandBriefOut)
def admin_delete_car_brand_logo(
    brand_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin")),
):
    row = db.get(CarBrand, brand_id)
    if not row:
        raise HTTPException(status_code=404, detail="Марка не найдена")
    if row.logo_storage_url:
        delete_brand_logo_files(brand_id, [row.logo_storage_url])
        row.logo_storage_url = None
        db.commit()
        db.refresh(row)
    return row


@app.post("/admin/car-brands", response_model=CarBrandBriefOut)
def admin_create_car_brand(
    payload: CarBrandCreateIn,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin")),
):
    name = payload.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Укажите название марки")
    dup = db.execute(
        select(CarBrand).where(func.lower(CarBrand.name) == name.lower())
    ).scalar_one_or_none()
    if dup:
        raise HTTPException(status_code=400, detail="Такая марка уже есть в справочнике")
    row = CarBrand(name=name)
    db.add(row)
    try:
        db.commit()
        db.refresh(row)
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=400, detail="Такая марка уже есть в справочнике"
        ) from None
    _invalidate_slug_maps_cache()
    return row


@app.post("/admin/car-brands/{brand_id}/models", response_model=CarModelBriefOut)
def admin_create_car_model(
    brand_id: int,
    payload: CarModelCreateIn,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin")),
):
    if not db.get(CarBrand, brand_id):
        raise HTTPException(status_code=404, detail="Марка не найдена")
    name = payload.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Укажите название модели")
    dup = db.execute(
        select(CarModel).where(
            CarModel.brand_id == brand_id,
            func.lower(CarModel.name) == name.lower(),
        )
    ).scalar_one_or_none()
    if dup:
        raise HTTPException(
            status_code=400, detail="Такая модель уже есть у этой марки"
        )
    row = CarModel(brand_id=brand_id, name=name, is_active=True)
    db.add(row)
    try:
        db.commit()
        db.refresh(row)
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=400, detail="Такая модель уже есть у этой марки"
        ) from None
    return row


@app.post(
    "/admin/car-models/{model_id}/generations",
    response_model=CatalogTreeGenerationOut,
)
def admin_create_car_generation(
    model_id: int,
    payload: CarGenerationCreateIn,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin")),
):
    m = db.execute(select(CarModel).where(CarModel.id == model_id)).scalar_one_or_none()
    if not m:
        raise HTTPException(status_code=404, detail="Model not found")
    name = payload.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="name is required")
    slug = _allocate_generation_slug(db, model_id, name)
    g = CarGeneration(model_id=model_id, name=name, slug=slug)
    db.add(g)
    db.commit()
    db.refresh(g)
    return CatalogTreeGenerationOut(
        id=g.id, name=g.name, slug=g.slug, listings_count=0
    )


@app.get("/staff/my-cars", response_model=list[CarOut])
def staff_my_posted_cars(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "moderator", "dealer")),
):
    cars = (
        db.execute(
            select(Car)
            .options(
                joinedload(Car.brand),
                joinedload(Car.model),
                joinedload(Car.generation),
                selectinload(Car.photos),
            )
            .where(
                Car.created_by_user_id == current_user.id,
                Car.is_active.is_(True),
            )
            .order_by(Car.id.desc())
        )
        .unique()
        .scalars()
        .all()
    )
    snap, _ = build_cbr_snapshot()
    slug_maps = _get_cached_slug_maps(db)
    return [
        _car_to_out(
            c, cbr=snap, full_import=False, slug_maps=slug_maps, include_description=False
        )
        for c in cars
    ]


@app.post("/staff/cars", response_model=CarOut)
async def staff_create_car(
    is_new: bool = Form(False),
    brand_id: int = Form(),
    model_id: int = Form(),
    generation_id: str | None = Form(None),
    title: str = Form(),
    description: str = Form(""),
    year: int = Form(),
    mileage_km: str | None = Form(None),
    engine_volume_cc: int = Form(),
    horsepower: int = Form(),
    fuel_type: str | None = Form(None),
    electric_power_30min_hp: str | None = Form(None),
    hybrid_layout: str | None = Form(None),
    ice_power_hp: str | None = Form(None),
    transmission: str | None = Form(None),
    drive_type: str | None = Form(None),
    location_city: str | None = Form(None),
    price_cny: float = Form(),
    special_offer_rub: str | None = Form(None),
    registration_date: str | None = Form(None),
    production_date: str | None = Form(None),
    body_color_slug: str | None = Form(None),
    photos: list[UploadFile] | None = File(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "moderator", "dealer")),
):
    model_row = db.execute(
        select(CarModel).where(CarModel.id == model_id)
    ).scalar_one_or_none()
    if not model_row or model_row.brand_id != brand_id:
        raise HTTPException(
            status_code=400, detail="model_id does not match brand_id"
        )
    gid = _optional_generation_id_form(generation_id)
    _assert_generation_belongs_to_model(db, gid, model_id)

    upload_list = list(photos or [])
    if len(upload_list) > 15:
        raise HTTPException(status_code=400, detail="Too many photos (max 15)")
    blobs: list[bytes] = []
    for uf in upload_list:
        data = await uf.read()
        if len(data) > _MAX_STAFF_UPLOAD_BYTES:
            raise HTTPException(
                status_code=400, detail="Each photo must be at most 10 MB"
            )
        blobs.append(data)
    if not blobs:
        raise HTTPException(status_code=400, detail="Upload at least one photo")

    listing_id = f"manual-{uuid.uuid4().hex}"
    while (
        db.execute(select(Car).where(Car.source_listing_id == listing_id))
        .scalar_one_or_none()
    ):
        listing_id = f"manual-{uuid.uuid4().hex}"

    fuel_clean = (fuel_type or "").strip() or None
    power_30, layout, ice = _normalize_ev_hybrid_form_fields(
        fuel_clean, electric_power_30min_hp, hybrid_layout, ice_power_hp
    )
    car = Car(
        source="manual",
        source_listing_id=listing_id,
        is_new=is_new,
        brand_id=brand_id,
        model_id=model_id,
        generation_id=gid,
        title=title.strip() or "Без названия",
        description=(description or "").strip(),
        year=year,
        mileage_km=_optional_mileage(mileage_km),
        engine_volume_cc=engine_volume_cc,
        horsepower=horsepower,
        fuel_type=fuel_clean,
        ice_power_hp=ice,
        electric_power_30min_hp=power_30,
        hybrid_layout=layout,
        transmission=(transmission or "").strip() or None,
        drive_type=(drive_type or "").strip() or None,
        location_city=(location_city or "").strip() or None,
        body_color_slug=_validated_body_color_slug_form(body_color_slug),
        price_cny=float(price_cny),
        special_offer_rub=_optional_special_offer_rub(special_offer_rub),
        registration_date=(registration_date or "").strip() or None,
        production_date=(production_date or "").strip() or None,
        created_by_user_id=current_user.id,
    )
    db.add(car)
    db.commit()
    db.refresh(car)

    paths = save_uploaded_car_photos(car.id, blobs)
    if not paths:
        car_id_bad = car.id
        db.delete(car)
        db.commit()
        car_dir = MEDIA_ROOT / "cars" / str(car_id_bad)
        if car_dir.is_dir():
            try:
                shutil.rmtree(car_dir)
            except OSError:
                pass
        raise HTTPException(
            status_code=400,
            detail="No valid image files (use JPEG, PNG, WebP, or GIF)",
        )
    for i, url in enumerate(paths):
        db.add(CarPhoto(car_id=car.id, storage_url=url, sort_order=i))
    db.commit()
    _invalidate_catalog_meta_cache()

    car = (
        db.execute(
            select(Car)
            .options(
                joinedload(Car.brand),
                joinedload(Car.model),
                joinedload(Car.generation),
                joinedload(Car.photos),
            )
            .where(Car.id == car.id)
        )
        .unique()
        .scalar_one()
    )
    _ping_indexnow_for_car(db, car)
    snap, _ = build_cbr_snapshot()
    try:
        refresh_car_stored_estimate(db, car, snap=snap, commit=True)
    except Exception:
        pass
    slug_maps = _get_cached_slug_maps(db)
    return _car_to_out(car, cbr=snap, full_import=False, slug_maps=slug_maps)


@app.get("/staff/cars/{car_id}", response_model=CarOut)
def staff_get_own_car(
    car_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "moderator", "dealer")),
):
    """Карточка для редактирования: только если объявление создано этим пользователем и активно."""
    car = (
        db.execute(
            select(Car)
            .options(
                joinedload(Car.brand),
                joinedload(Car.model),
                joinedload(Car.generation),
                joinedload(Car.photos),
            )
            .where(
                Car.id == car_id,
                Car.created_by_user_id == current_user.id,
                Car.is_active.is_(True),
            )
        )
        .unique()
        .scalar_one_or_none()
    )
    if not car:
        raise HTTPException(status_code=404, detail="Car not found")
    snap, _ = build_cbr_snapshot()
    slug_maps = _get_cached_slug_maps(db)
    return _car_to_out(car, cbr=snap, full_import=bool(snap), slug_maps=slug_maps)


@app.put("/staff/cars/{car_id}", response_model=CarOut)
async def staff_update_own_car(
    car_id: int,
    brand_id: int = Form(),
    model_id: int = Form(),
    generation_id: str | None = Form(None),
    title: str = Form(),
    description: str = Form(""),
    year: int = Form(),
    mileage_km: str | None = Form(None),
    engine_volume_cc: int = Form(),
    horsepower: int = Form(),
    fuel_type: str | None = Form(None),
    electric_power_30min_hp: str | None = Form(None),
    hybrid_layout: str | None = Form(None),
    ice_power_hp: str | None = Form(None),
    transmission: str | None = Form(None),
    drive_type: str | None = Form(None),
    location_city: str | None = Form(None),
    price_cny: float = Form(),
    special_offer_rub: str | None = Form(None),
    registration_date: str | None = Form(None),
    production_date: str | None = Form(None),
    body_color_slug: str | None = Form(None),
    photos: list[UploadFile] | None = File(None),
    remove_photo_ids: str | None = Form(None),
    trim_id: str | None = Form(None),
    is_popular: str | None = Form(None),
    is_new: bool | None = Form(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "moderator", "dealer")),
):
    """
    Обновить объявление, созданное текущим пользователем (дилер / модератор / админ — только свои посты).
    Фото: как у PUT /admin/cars/{id}.
    """
    car = (
        db.execute(
            select(Car)
            .options(joinedload(Car.photos))
            .where(
                Car.id == car_id,
                Car.created_by_user_id == current_user.id,
                Car.is_active.is_(True),
            )
        )
        .unique()
        .scalar_one_or_none()
    )
    if not car:
        raise HTTPException(status_code=404, detail="Car not found")
    gid = _optional_generation_id_form(generation_id)
    tid = _optional_trim_id_form(trim_id)
    return await _update_car_from_multipart(
        db,
        car,
        car_id,
        brand_id=brand_id,
        model_id=model_id,
        generation_id=gid,
        title=title,
        description=description,
        year=year,
        mileage_km=mileage_km,
        engine_volume_cc=engine_volume_cc,
        horsepower=horsepower,
        fuel_type=fuel_type,
        electric_power_30min_hp=electric_power_30min_hp,
        hybrid_layout=hybrid_layout,
        ice_power_hp=ice_power_hp,
        transmission=transmission,
        drive_type=drive_type,
        location_city=location_city,
        price_cny=price_cny,
        special_offer_rub=special_offer_rub,
        registration_date=registration_date,
        production_date=production_date,
        body_color_slug=body_color_slug,
        photos=photos,
        remove_photo_ids=remove_photo_ids,
        trim_id=tid,
        is_popular=_optional_bool_form(is_popular),
        is_new=is_new,
    )


@app.delete("/staff/cars/{car_id}")
def staff_delete_own_car(
    car_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("dealer", "admin", "moderator")),
):
    """Снять с публикации только объявление, созданное этим пользователем (дилер / свои ручные посты)."""
    car = db.execute(select(Car).where(Car.id == car_id)).scalar_one_or_none()
    if not car:
        raise HTTPException(status_code=404, detail="Car not found")
    if car.created_by_user_id != current_user.id:
        raise HTTPException(
            status_code=403,
            detail="Можно снять только свои объявления",
        )
    if not car.is_active:
        return {"ok": True}
    car.is_active = False
    db.commit()
    _invalidate_catalog_meta_cache()
    # Снятое объявление вернёт 404 на каноническом URL — просим поисковики перепроверить и выкинуть из индекса.
    _ping_indexnow_for_car(db, car)
    car_dir = MEDIA_ROOT / "cars" / str(car_id)
    if car_dir.is_dir():
        try:
            shutil.rmtree(car_dir)
        except OSError:
            pass
    return {"ok": True}


# Register static /admin/cars/* routes before /admin/cars/{car_id} (avoids 405 on e.g. regenerate-listing-copy).
@app.post("/admin/cars/batch-rematch-models")
def admin_batch_rematch_models(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin", "moderator")),
    limit: int = Query(2000, ge=1, le=5000),
):
    """Пересчитать model_id у активных авто по title/description (без запросов к che168)."""
    stmt = (
        select(Car)
        .options(joinedload(Car.brand))
        .where(Car.is_active.is_(True))
        .order_by(Car.id.asc())
        .limit(limit)
    )
    cars = db.execute(stmt).unique().scalars().all()
    changed = 0
    for car in cars:
        if car.brand is None:
            continue
        new_id = resolve_model_id_for_listing(
            db,
            brand_name=car.brand.name,
            brand_id=car.brand_id,
            fallback_model_id=car.model_id,
            title=car.title,
            description=car.description,
            series_raw=None,
        )
        if new_id != car.model_id:
            car.model_id = new_id
            changed += 1
    db.commit()
    return {"ok": True, "scanned": len(cars), "model_id_changed": changed}


@app.post("/admin/cars/batch-refresh-from-che168")
def admin_batch_refresh_from_che168(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin", "moderator")),
    max_cars: int = Query(30, ge=1, le=80),
    offset: int = Query(0, ge=0),
):
    """
    Повторно скачать карточки с che168 и обновить модель, мощность, топливо, КПП, пробег и т.д.
    Ограничьте max_cars — запросы к сайту медленные и могут дать captcha.
    """
    stmt = (
        select(Car)
        .options(joinedload(Car.brand), joinedload(Car.model))
        .where(Car.is_active.is_(True), Car.source.in_(("che168", "global_che168")))
        .order_by(Car.id.asc())
        .offset(offset)
        .limit(max_cars)
    )
    cars = db.execute(stmt).unique().scalars().all()
    ok = 0
    errors: list[str] = []
    for car in cars:
        if car.brand is None:
            errors.append(f"id={car.id}: нет марки в БД")
            continue
        url = che168_detail_url_from_source_listing_id(car.source_listing_id)
        if not url:
            errors.append(f"id={car.id}: нет URL для source_listing_id")
            continue
        try:
            parsed = parse_che168_detail(url)
            parsed = enrich_parsed_from_global_carinfo(parsed, url)
        except Exception as e:
            errors.append(f"id={car.id}: {e!s}")
            continue
        resolved = resolve_model_id_for_listing(
            db,
            brand_name=car.brand.name,
            brand_id=car.brand_id,
            fallback_model_id=car.model_id,
            title=parsed.title,
            description=parsed.description,
            series_raw=parsed.series_raw,
        )
        car.model_id = resolved
        resolved_row = db.get(CarModel, resolved)
        mn = resolved_row.name if resolved_row else (car.model.name if car.model else "Авто")

        if parsed.year is not None:
            car.year = parsed.year
        if parsed.engine_volume_cc is not None:
            car.engine_volume_cc = parsed.engine_volume_cc
        if parsed.horsepower is not None and parsed.horsepower > 0:
            car.horsepower = parsed.horsepower
        if parsed.mileage_km is not None:
            car.mileage_km = parsed.mileage_km
        fuel = normalize_fuel_type_ru(parsed.fuel_type)
        if fuel:
            car.fuel_type = fuel
        if parsed.transmission:
            car.transmission = normalize_transmission_ru(parsed.transmission)
        if parsed.location_city:
            car.location_city = translate_to_ru(parsed.location_city) or parsed.location_city
        if parsed.price_cny is not None and parsed.price_cny > 0:
            car.price_cny = parsed.price_cny
        if parsed.registration_date:
            car.registration_date = parsed.registration_date
        if parsed.production_date:
            car.production_date = parsed.production_date
        if parsed.body_color_slug:
            car.body_color_slug = parsed.body_color_slug
        if getattr(parsed, "drive_type", None):
            car.drive_type = parsed.drive_type

        # Title: Brand Model Trim на латинице — без перевода на русский
        car.title = pick_listing_title(
            car.brand.name,
            mn,
            car.year,
            parsed.title,
            series_raw=parsed.series_raw,
        )
        car.description = basic_neutral_description_ru(
            car.brand.name,
            mn,
            car.year,
            car.mileage_km,
            car.engine_volume_cc,
            car.horsepower,
            car.fuel_type,
            car.transmission,
            car.location_city,
            body_color_label=label_for_slug(car.body_color_slug),
        )
        if parsed.autohome_spec_id:
            trim_id = resolve_trim_for_listing(
                db,
                model_id=car.model_id,
                year=car.year,
                autohome_spec_id=parsed.autohome_spec_id,
            )
            if trim_id:
                car.trim_id = trim_id
                trim = db.get(CarTrim, trim_id)
                if not car.fuel_type:
                    car.fuel_type = fuel_from_car_trim(trim)
                if not car.horsepower:
                    hp = horsepower_from_car_trim(trim)
                    if hp:
                        car.horsepower = hp
                if not car.drive_type:
                    drive = drive_type_from_car_trim(trim)
                    if drive:
                        car.drive_type = drive
        ok += 1
        db.commit()

    return {
        "ok": True,
        "processed_ok": ok,
        "attempted": len(cars),
        "errors_sample": errors[:15],
        "errors_total": len(errors),
    }


@app.post("/admin/cars/backfill-trims")
def admin_backfill_trims(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin", "moderator")),
    max_cars: int = Query(30, ge=1, le=80),
    offset: int = Query(0, ge=0),
):
    """
    Для объявлений без trim_id: HTTP-запрос карточки che168, specId → справочник Autohome.
    """
    stmt = (
        select(Car)
        .options(joinedload(Car.brand))
        .where(
            Car.is_active.is_(True),
            Car.trim_id.is_(None),
            Car.source.in_(("che168", "global_che168")),
        )
        .order_by(Car.id.asc())
        .offset(offset)
        .limit(max_cars)
    )
    cars = db.execute(stmt).unique().scalars().all()
    ok = 0
    skipped = 0
    errors: list[str] = []
    for car in cars:
        url = che168_detail_url_from_source_listing_id(car.source_listing_id)
        if not url:
            skipped += 1
            continue
        spec_id = fetch_autohome_spec_id_from_detail_url(url)
        if not spec_id:
            skipped += 1
            continue
        try:
            trim_id = resolve_trim_for_listing(
                db,
                model_id=car.model_id,
                year=car.year,
                autohome_spec_id=spec_id,
            )
        except Exception as e:
            errors.append(f"id={car.id}: {e!s}")
            continue
        if not trim_id:
            skipped += 1
            continue
        car.trim_id = trim_id
        ok += 1
        db.commit()

    return {
        "ok": True,
        "linked": ok,
        "skipped": skipped,
        "attempted": len(cars),
        "errors_sample": errors[:15],
        "errors_total": len(errors),
    }


@app.post("/admin/trims/rebuild-ui-cache")
def admin_rebuild_trim_ui_cache(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin", "moderator")),
    max_trims: int = Query(20, ge=1, le=100),
    force: bool = Query(False, description="Пересобрать даже если spec_sections уже заполнен"),
):
    """Пересобрать русский spec_sections из source_spec_json (Autohome и др.)."""
    trims = db.execute(select(CarTrim).order_by(CarTrim.id.asc()).limit(max_trims)).scalars().all()
    rebuilt = 0
    skipped = 0
    for trim in trims:
        if not force:
            doc = load_trim_spec_from_row(trim)
            if doc.sections and (doc.param_sections or len(doc.sections) >= 5):
                skipped += 1
                continue
        if rebuild_trim_spec_from_source(trim):
            trim.spec_json_ru = trim.spec_sections
            rebuilt += 1
        else:
            skipped += 1
    db.commit()
    return {"ok": True, "rebuilt": rebuilt, "skipped": skipped, "scanned": len(trims)}


@app.put("/admin/cars/{car_id}/trim-spec")
def admin_set_car_trim_spec(
    car_id: int,
    payload: AdminTrimSpecUpdateIn,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin", "moderator")),
):
    """Attach a manual specification without editing another listing's shared trim."""
    car = db.execute(select(Car).where(Car.id == car_id).with_for_update()).scalar_one_or_none()
    if car is None:
        raise HTTPException(status_code=404, detail="Автомобиль не найден")
    if payload.spec.version != 1:
        raise HTTPException(status_code=400, detail="Неподдерживаемая версия комплектации")
    doc = parse_trim_spec_document(payload.spec.model_dump_json())
    if doc is None or doc.is_empty:
        raise HTTPException(status_code=400, detail="Укажите характеристики или оснащение")
    name = normalize_spec_heading(payload.name_ru or car.title)[:256]
    if not name.strip():
        raise HTTPException(status_code=400, detail="Укажите название комплектации")
    # The car lock serializes retries. Content-addressed revisions never mutate a
    # shared trim, and repeating the same request reuses its original revision.
    fingerprint = hashlib.sha256(json.dumps(
        {"car_id": car.id, "name": name, "spec": json.loads(doc.to_json())},
        ensure_ascii=False, sort_keys=True,
    ).encode()).hexdigest()
    trim = db.execute(select(CarTrim).where(
        CarTrim.model_id == car.model_id,
        CarTrim.generation_id == car.generation_id,
        CarTrim.spec_fingerprint == fingerprint,
    )).scalar_one_or_none()
    if trim is not None and (
        trim.source != "manual" or trim.name_ru != name or trim.spec_sections != doc.to_json()
    ):
        raise HTTPException(status_code=409, detail="Сохранённая версия комплектации изменена отдельно")
    if trim is None:
        trim = CarTrim(model_id=car.model_id, generation_id=car.generation_id,
                       name_ru=name, name_normalized=name.casefold(),
                       source="manual", spec_fingerprint=fingerprint)
        save_trim_spec_to_row(trim, doc)
        trim.spec_json_ru = trim.spec_sections
        db.add(trim)
        db.flush()
    car.trim_id = trim.id
    db.commit()
    return {"ok": True, "car_id": car.id, "trim_id": trim.id}


@app.put("/admin/trims/{trim_id}/spec")
def admin_update_trim_spec(
    trim_id: int,
    payload: AdminTrimSpecUpdateIn,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin", "moderator")),
):
    """Ручное обновление комплектации на русском (без привязки к Autohome)."""
    trim = db.get(CarTrim, trim_id)
    if not trim:
        raise HTTPException(status_code=404, detail="Комплектация не найдена")
    doc = TrimSpecDocument(
        version=payload.spec.version,
        sections=[s.model_dump() for s in payload.spec.sections],
        param_sections=[s.model_dump() for s in payload.spec.param_sections],
    )
    save_trim_spec_to_row(trim, doc)
    trim.spec_json_ru = trim.spec_sections
    if payload.name_ru is not None:
        trim.name_ru = normalize_spec_heading(payload.name_ru)[:256]
    trim.source = (payload.source or "manual").strip()[:32] or "manual"
    db.commit()
    return {"ok": True, "trim_id": trim.id}


@app.post("/admin/cars/regenerate-listing-copy")
def admin_regenerate_listing_copy(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin", "moderator")),
    limit: int = Query(2000, ge=1, le=10000),
):
    """
    Русский заголовок (марка · модель · год) и нейтральное описание по полям БД — без che168.
    """
    stmt = (
        select(Car)
        .options(joinedload(Car.brand), joinedload(Car.model))
        .where(Car.is_active.is_(True))
        .order_by(Car.id.asc())
        .limit(limit)
    )
    cars = db.execute(stmt).unique().scalars().all()
    updated = 0
    for car in cars:
        if car.brand is None or car.model is None:
            continue
        car.title = russian_listing_title(car.brand.name, car.model.name, car.year)
        car.description = basic_neutral_description_ru(
            car.brand.name,
            car.model.name,
            car.year,
            car.mileage_km,
            car.engine_volume_cc,
            car.horsepower,
            car.fuel_type,
            car.transmission,
            car.location_city,
            body_color_label=label_for_slug(car.body_color_slug),
        )
        updated += 1
    db.commit()
    return {"ok": True, "updated": updated}


def _admin_require_active_catalog_car(db: Session, car_id: int) -> Car:
    car = (
        db.execute(
            select(Car)
            .options(
                joinedload(Car.brand),
                joinedload(Car.model),
                joinedload(Car.generation),
                joinedload(Car.photos),
            )
            .where(Car.id == car_id, Car.is_active.is_(True))
        )
        .unique()
        .scalar_one_or_none()
    )
    if not car or car.brand is None or car.model is None:
        raise HTTPException(status_code=404, detail="Car not found")
    return car


def _telegram_n8n_extract_text(data: Any) -> str:
    # n8n «Respond to Webhook» иногда отдаёт JSON-объект как JSON-строку (из-за JSON.stringify в теле ответа).
    if isinstance(data, str):
        s = data.strip()
        if not s:
            return ""
        if s.startswith("{") and s.endswith("}"):
            try:
                return _telegram_n8n_extract_text(json.loads(s))
            except json.JSONDecodeError:
                pass
        return ""

    if not isinstance(data, dict):
        return ""

    raw = data.get("text")
    if raw is None and isinstance(data.get("data"), dict):
        raw = data["data"].get("text")
    if raw is None and isinstance(data.get("body"), dict):
        raw = data["body"].get("text")
    # httpx смог распарсить не объект, а сохранили сырое тело в raw_text (n8n_client)
    if raw is None:
        rt = data.get("raw_text")
        if isinstance(rt, str) and rt.strip():
            return _telegram_n8n_extract_text(rt)

    return str(raw).strip() if raw is not None else ""


@app.get("/admin/cars/{car_id}/telegram-compose", response_model=TelegramComposeOut)
def admin_car_telegram_compose(
    car_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin")),
):
    car = _admin_require_active_catalog_car(db, car_id)
    compose = _admin_build_listing_compose(car, db)
    photos_out = [
        TelegramComposePhotoOut(
            id=p[0],
            storage_url=p[1],
            sort_order=p[2],
            absolute_url=p[3],
        )
        for p in compose.photos
    ]
    return TelegramComposeOut(
        car_id=compose.car_id,
        title=compose.title,
        brand=compose.brand,
        model=compose.model,
        generation=compose.generation,
        year=compose.year,
        mileage_km=compose.mileage_km,
        engine_volume_cc=compose.engine_volume_cc,
        horsepower=compose.horsepower,
        fuel_type=compose.fuel_type,
        transmission=compose.transmission,
        location_city=compose.location_city,
        price_cny=compose.price_cny,
        description=compose.description,
        rub_china=compose.rub_china,
        estimated_total_rub=compose.estimated_total_rub,
        canonical_path=compose.canonical_path,
        canonical_web_url=compose.canonical_web_url,
        photos=photos_out,
    )


@app.post("/admin/cars/{car_id}/telegram/ai-draft", response_model=TelegramAiDraftOut)
def admin_car_telegram_ai_draft(
    car_id: int,
    payload: TelegramAiDraftIn,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin")),
):
    car = _admin_require_active_catalog_car(db, car_id)
    webhook_url = os.getenv("N8N_TELEGRAM_AI_WEBHOOK_URL")
    webhook_secret = os.getenv("N8N_TELEGRAM_AI_WEBHOOK_SECRET")
    timeout = float(os.getenv("N8N_TELEGRAM_AI_TIMEOUT_SEC", "120"))

    slug_maps = _get_cached_slug_maps(db)
    path = _canonical_catalog_path_for_car(car, slug_maps)
    listing_web_url = f"{_public_web_origin()}{path}"

    snap, _ = build_cbr_snapshot()
    settings_row = ensure_settings_row(db)
    rub: float | None = None
    if snap is not None:
        try:
            rub = round(float(rub_china_for_car(car, snap)), 2)
        except Exception:
            rub = None
    est: float | None = None
    try:
        pb = _build_car_price_breakdown(car, row=settings_row, cbr=snap)
    except Exception:
        pb = None
    if pb is not None:
        est = float(pb.total_rub)
    elif snap is not None:
        try:
            est = _compute_estimated_total_rub(car, settings_row, snap)
        except Exception:
            est = None

    by_photo = {p.id: p for p in (car.photos or [])}
    selected_urls: list[str] = []
    for pid in payload.selected_photo_ids:
        p = by_photo.get(pid)
        if p:
            selected_urls.append(_absolute_public_asset_url(p.storage_url))

    gen = getattr(car, "generation", None)
    ai_body = {
        "event": "telegram_ai_draft",
        "car_id": car.id,
        "listing_web_url": listing_web_url,
        "canonical_path": path,
        "style_hint": (payload.style_hint or "").strip() or None,
        "selected_photo_absolute_urls": selected_urls,
        "car": {
            "title": car.title,
            "description": (car.description or "").strip(),
            "brand": car.brand.name,
            "model": car.model.name,
            "generation": (gen.name if gen is not None else None),
            "year": car.year,
            "mileage_km": car.mileage_km,
            "engine_volume_cc": car.engine_volume_cc,
            "horsepower": car.horsepower,
            "fuel_type": car.fuel_type,
            "transmission": car.transmission,
            "location_city": car.location_city,
            "price_cny": float(car.price_cny),
            "rub_china_estimate": rub,
            "estimated_total_rub": _display_turnkey_rub(car, est),
            "special_offer_rub": (
                float(car.special_offer_rub)
                if getattr(car, "special_offer_rub", None) is not None
                and float(car.special_offer_rub) > 0
                else None
            ),
        },
    }

    ok, data, err = n8n_webhook_post(
        url=webhook_url,
        secret=webhook_secret,
        payload=ai_body,
        timeout_sec=timeout,
    )
    if not ok:
        return TelegramAiDraftOut(ok=False, detail=err or "Ошибка вызова n8n")

    text = _telegram_n8n_extract_text(data)
    if not text:
        return TelegramAiDraftOut(
            ok=False,
            detail="n8n вернул пустой текст. Ожидается JSON с полем «text».",
        )
    return TelegramAiDraftOut(ok=True, text=text)


@app.post("/admin/cars/{car_id}/telegram/publish", response_model=TelegramPublishOut)
def admin_car_telegram_publish(
    car_id: int,
    payload: TelegramPublishIn,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin")),
):
    car = _admin_require_active_catalog_car(db, car_id)
    webhook_url = os.getenv("N8N_TELEGRAM_PUBLISH_WEBHOOK_URL")
    webhook_secret = os.getenv("N8N_TELEGRAM_PUBLISH_WEBHOOK_SECRET")
    timeout = float(os.getenv("N8N_TELEGRAM_PUBLISH_TIMEOUT_SEC", "45"))

    by_photo = {p.id: p for p in (car.photos or [])}
    seen: set[int] = set()
    photo_urls_ordered: list[str] = []
    for pid in payload.photo_ids:
        if pid in seen:
            continue
        seen.add(pid)
        row = by_photo.get(pid)
        if not row:
            raise HTTPException(
                status_code=400,
                detail=f"Фото id={pid} не принадлежит объявлению",
            )
        photo_urls_ordered.append(_absolute_public_asset_url(row.storage_url))

    slug_maps = _get_cached_slug_maps(db)
    path = _canonical_catalog_path_for_car(car, slug_maps)
    listing_web_url = f"{_public_web_origin()}{path}"

    publish_body = {
        "event": "telegram_publish",
        "car_id": car.id,
        "listing_web_url": listing_web_url,
        "text": payload.text,
        "photo_urls": photo_urls_ordered,
        "media_count": len(photo_urls_ordered),
    }

    ok, data, err = n8n_webhook_post(
        url=webhook_url,
        secret=webhook_secret,
        payload=publish_body,
        timeout_sec=timeout,
    )
    if not ok:
        return TelegramPublishOut(ok=False, detail=err or "Ошибка публикации через n8n", n8n=None)

    n8n_dict = data if isinstance(data, dict) else None
    if isinstance(data, dict) and data.get("ok") is False:
        return TelegramPublishOut(
            ok=False,
            detail=str(data.get("error") or data.get("detail") or "Отказ в n8n")[:600],
            n8n=n8n_dict,
        )
    from .social_publish import upsert_telegram_publication

    upsert_telegram_publication(db, car.id, status="published", text=payload.text)
    return TelegramPublishOut(ok=True, detail=None, n8n=n8n_dict)


@app.get("/admin/cars/{car_id}/avito-compose", response_model=AvitoComposeOut)
def admin_car_avito_compose(
    car_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin")),
):
    car = _admin_require_active_catalog_car(db, car_id)
    compose = _admin_build_listing_compose(car, db)
    publication = get_publication(db, car.id)
    data = build_avito_compose_response(compose, db=db, car=car, publication=publication)
    return AvitoComposeOut(**data)


@app.post("/admin/cars/{car_id}/avito/publish", response_model=AvitoPublishOut)
def admin_car_avito_publish(
    car_id: int,
    payload: AvitoPublishIn,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin")),
):
    car = _admin_require_active_catalog_car(db, car_id)
    compose = _admin_build_listing_compose(car, db)

    by_photo = {p[0]: p for p in compose.photos}
    photo_urls: list[str] = []
    for pid in payload.photo_ids:
        row = by_photo.get(pid)
        if not row:
            raise HTTPException(
                status_code=400,
                detail=f"Фото id={pid} не принадлежит объявлению",
            )
        photo_urls.append(row[3])

    description = payload.description.strip()
    if compose.canonical_web_url and compose.canonical_web_url not in description:
        from .avito_feed import build_description_footer

        description = f"{description}{build_description_footer(compose.canonical_web_url)}".strip()

    overrides = AvitoComposeOverrides(
        description=description,
        region=payload.region.strip(),
        car_type=payload.car_type.strip(),
        body_type=payload.body_type.strip(),
        drive_type=payload.drive_type.strip(),
        contact_phone=payload.contact_phone.strip(),
        make=payload.make.strip(),
        model=payload.model.strip(),
        photo_urls=photo_urls[:MAX_AVITO_PHOTOS],
        price_rub=payload.price_rub,
    )

    ok, detail, pub = publish_to_avito(
        db,
        car,
        overrides=overrides,
        estimated_total_rub=compose.estimated_total_rub,
        trigger_upload=True,
    )
    return AvitoPublishOut(
        ok=ok,
        detail=detail,
        feed_ad_id=pub.feed_ad_id,
        publication_status=pub.status,
    )


@app.get("/admin/cars/{car_id}/avito/status", response_model=AvitoStatusOut)
def admin_car_avito_status(
    car_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin")),
):
    _admin_require_active_catalog_car(db, car_id)
    pub, data = refresh_avito_status(db, car_id)
    if pub is None:
        return AvitoStatusOut(ok=False, detail=data.get("detail"))
    return AvitoStatusOut(**data)


@app.get("/admin/cars/{car_id}/vk-compose", response_model=VkComposeOut)
def admin_car_vk_compose(
    car_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin")),
):
    car = _admin_require_active_catalog_car(db, car_id)
    compose = _admin_build_listing_compose(car, db)
    publication = get_vk_publication(db, car.id)
    data = build_vk_compose_response(compose, publication=publication)
    return VkComposeOut(**data)


@app.get("/admin/integrations/vk", response_model=VkUserTokenStatusOut)
def admin_vk_integration_status(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin")),
):
    from .app_settings import vk_user_token_status
    from .vk_client import vk_is_configured

    st = vk_user_token_status(db)
    return VkUserTokenStatusOut(vk_group_configured=vk_is_configured(), **st)


@app.post("/admin/integrations/vk/oauth/start", response_model=VkOAuthStartOut)
def admin_vk_oauth_start(
    payload: VkOAuthStartIn,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin")),
):
    """Старт server-side OAuth: code обменивается на IP backend (не браузера)."""
    from .vk_oauth import VkOAuthError, begin_vk_oauth

    try:
        data = begin_vk_oauth(db, return_to=payload.return_to)
    except VkOAuthError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return VkOAuthStartOut(**data)


@app.get("/admin/integrations/vk/oauth/callback")
def admin_vk_oauth_callback(
    db: Session = Depends(get_db),
    code: str | None = None,
    state: str | None = None,
    device_id: str | None = None,
    payload: str | None = None,
    error: str | None = None,
    error_description: str | None = None,
):
    """
    Redirect URI для кабинета VK / VK ID.
    Без Bearer: state одноразовый из POST /oauth/start.
    """
    from fastapi.responses import RedirectResponse

    from .vk_oauth import VkOAuthError, complete_vk_oauth, safe_return_to

    web = _public_web_origin()

    def _redirect(path: str, **q: str) -> RedirectResponse:
        from urllib.parse import urlencode

        qs = urlencode({k: v for k, v in q.items() if v})
        url = f"{web}{path}"
        if qs:
            url = f"{url}?{qs}"
        return RedirectResponse(url=url, status_code=302)

    if error:
        return _redirect(
            "/staff/publish-social",
            vk_oauth="error",
            detail=(error_description or error)[:300],
        )

    try:
        result = complete_vk_oauth(
            db,
            code=code,
            state=state,
            device_id=device_id,
            payload=payload,
        )
    except VkOAuthError as exc:
        return _redirect(
            "/staff/publish-social",
            vk_oauth="error",
            detail=str(exc)[:300],
        )
    except Exception as exc:
        return _redirect(
            "/staff/publish-social",
            vk_oauth="error",
            detail=f"OAuth сбой: {exc}"[:300],
        )

    return_to = safe_return_to(result.get("return_to"))
    return _redirect(return_to, vk_oauth="ok")


@app.put("/admin/integrations/vk/user-token", response_model=VkUserTokenSaveOut)
def admin_vk_save_user_token(
    payload: VkUserTokenIn,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin")),
):
    from .app_settings import set_vk_user_token, vk_user_token_status
    from .vk_client import vk_is_configured

    set_vk_user_token(db, payload.token, expires_in=payload.expires_in)
    st = vk_user_token_status(db)
    return VkUserTokenSaveOut(
        ok=True,
        status=VkUserTokenStatusOut(vk_group_configured=vk_is_configured(), **st),
    )


@app.post("/admin/cars/{car_id}/vk/publish", response_model=VkPublishOut)
def admin_car_vk_publish(
    car_id: int,
    payload: VkPublishIn,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin")),
):
    car = _admin_require_active_catalog_car(db, car_id)
    compose = _admin_build_listing_compose(car, db)

    by_photo = {p[0]: p for p in compose.photos}
    photo_urls: list[str] = []
    seen: set[int] = set()
    for pid in payload.photo_ids:
        if pid in seen:
            continue
        seen.add(pid)
        row = by_photo.get(pid)
        if not row:
            raise HTTPException(
                status_code=400,
                detail=f"Фото id={pid} не принадлежит объявлению",
            )
        photo_urls.append(row[3])

    listing_url = compose.canonical_web_url if payload.attach_listing_link else ""
    ok, detail, meta = publish_car_to_vk(
        db,
        car_id=car.id,
        text=payload.text.strip(),
        photo_urls=photo_urls,
        listing_web_url=listing_url,
    )
    return VkPublishOut(
        ok=ok,
        detail=detail,
        vk_post_id=meta.get("vk_post_id"),
        vk_url=meta.get("vk_url"),
        publication_status=meta.get("publication_status"),
    )


@app.get("/admin/integrations/max", response_model=MaxIntegrationStatusOut)
def admin_max_integration_status(
    _: User = Depends(require_roles("admin")),
):
    return MaxIntegrationStatusOut(**max_integration_status())


@app.get("/admin/integrations/max/chats", response_model=MaxChatsListOut)
def admin_max_list_chats(
    _: User = Depends(require_roles("admin")),
):
    cfg = load_max_config_from_env()
    if cfg is None:
        raise HTTPException(
            status_code=400,
            detail="MAX не настроен: задайте MAX_BOT_TOKEN (и опционально MAX_CHANNEL_CHAT_ID для публикации)",
        )
    try:
        raw = list_bot_chats(cfg)
    except MaxApiError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    chats: list[MaxChatOut] = []
    for item in raw:
        chat_id = item.get("chat_id")
        if chat_id is None:
            chat_id = item.get("id")
        try:
            cid = int(chat_id) if chat_id is not None else None
        except (TypeError, ValueError):
            cid = None
        chats.append(
            MaxChatOut(
                chat_id=cid,
                title=item.get("title") or item.get("name"),
                type=item.get("type") or item.get("chat_type"),
                status=item.get("status"),
                link=item.get("link") or item.get("url"),
            )
        )
    return MaxChatsListOut(chats=chats)


@app.get("/admin/cars/{car_id}/max-compose", response_model=MaxComposeOut)
def admin_car_max_compose(
    car_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin")),
):
    car = _admin_require_active_catalog_car(db, car_id)
    compose = _admin_build_listing_compose(car, db)
    publication = get_max_publication(db, car.id)
    data = build_max_compose_response(compose, publication=publication)
    return MaxComposeOut(**data)


@app.post("/admin/cars/{car_id}/max/publish", response_model=MaxPublishOut)
def admin_car_max_publish(
    car_id: int,
    payload: MaxPublishIn,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin")),
):
    car = _admin_require_active_catalog_car(db, car_id)
    compose = _admin_build_listing_compose(car, db)

    by_photo = {p[0]: p for p in compose.photos}
    photo_urls: list[str] = []
    seen: set[int] = set()
    for pid in payload.photo_ids:
        if pid in seen:
            continue
        seen.add(pid)
        row = by_photo.get(pid)
        if not row:
            raise HTTPException(
                status_code=400,
                detail=f"Фото id={pid} не принадлежит объявлению",
            )
        photo_urls.append(row[3])

    listing_url = compose.canonical_web_url if payload.attach_listing_link else ""
    ok, detail, meta = publish_car_to_max(
        db,
        car_id=car.id,
        text=payload.text.strip(),
        photo_urls=photo_urls,
        listing_web_url=listing_url,
    )
    return MaxPublishOut(
        ok=ok,
        detail=detail,
        max_message_id=meta.get("max_message_id"),
        max_url=meta.get("max_url"),
        publication_status=meta.get("publication_status"),
    )


@app.get("/admin/social/digest/compose", response_model=SocialDigestComposeOut)
def admin_social_digest_compose(
    date_from: str | None = Query(default=None, description="YYYY-MM-DD МСК"),
    date_to: str | None = Query(default=None, description="YYYY-MM-DD МСК"),
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin")),
):
    from .social_digest import compose_digest

    data = compose_digest(db, date_from=date_from, date_to=date_to)
    return SocialDigestComposeOut(**data)


@app.post("/admin/social/digest/ai-draft", response_model=SocialDigestAiDraftOut)
def admin_social_digest_ai_draft(
    payload: SocialDigestAiDraftIn,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin")),
):
    from .social_digest import compose_digest, request_digest_ai_draft

    if not payload.car_ids:
        return SocialDigestAiDraftOut(
            ok=False,
            detail="Выберите объявления для текста дайджеста",
        )
    compose = compose_digest(
        db,
        date_from=payload.date_from,
        date_to=payload.date_to,
        car_ids=payload.car_ids,
    )
    if not compose["items"]:
        return SocialDigestAiDraftOut(
            ok=False,
            detail="Нет объявлений за выбранный период",
            compose=SocialDigestComposeOut(**compose),
        )
    ok, text, err = request_digest_ai_draft(compose=compose, revision=payload.revision)
    if not ok:
        return SocialDigestAiDraftOut(
            ok=False,
            detail=err or "Не удалось сгенерировать текст",
            compose=SocialDigestComposeOut(**compose),
            text=compose.get("skeleton_text"),
        )
    return SocialDigestAiDraftOut(
        ok=True,
        text=text,
        compose=SocialDigestComposeOut(**compose),
    )


@app.post("/admin/social/digest/publish", response_model=SocialDigestPublishOut)
def admin_social_digest_publish(
    payload: SocialDigestPublishIn,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin")),
):
    from .social_digest import compose_digest, publish_digest

    photo_urls: list[str] = []
    if payload.car_ids:
        compose = compose_digest(
            db,
            date_from=None,
            date_to=None,
            car_ids=payload.car_ids,
        )
        photo_urls = list(compose.get("cover_photo_urls") or [])
    result = publish_digest(
        text=payload.text,
        photo_urls=photo_urls,
        channel_tg=payload.channel_tg,
        channel_vk=payload.channel_vk,
        channel_max=payload.channel_max,
        db=db,
    )
    return SocialDigestPublishOut(**result)


@app.get("/integrations/avito/feed.xml")
def public_avito_feed_xml(
    secret: str | None = Query(default=None),
    db: Session = Depends(get_db),
):
    if not verify_feed_secret(secret):
        raise HTTPException(status_code=403, detail="Invalid feed secret")
    slug_maps = _get_cached_slug_maps(db)
    xml = generate_feed_xml(
        db,
        public_web_origin=_public_web_origin(),
        slug_maps=slug_maps,
        canonical_path_fn=_canonical_catalog_path_for_car,
    )
    return Response(content=xml, media_type="application/xml; charset=utf-8")


@app.get("/admin/cars/{car_id}", response_model=CarOut)
def admin_get_car(
    car_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin")),
):
    """Карточка по id, в том числе снятая с публикации — для редактирования администратором."""
    car = (
        db.execute(
            select(Car)
            .options(
                joinedload(Car.brand),
                joinedload(Car.model),
                joinedload(Car.generation),
                joinedload(Car.photos),
            )
            .where(Car.id == car_id)
        )
        .unique()
        .scalar_one_or_none()
    )
    if not car:
        raise HTTPException(status_code=404, detail="Car not found")
    snap, _ = build_cbr_snapshot()
    slug_maps = _get_cached_slug_maps(db)
    return _car_to_out(car, cbr=snap, full_import=bool(snap), slug_maps=slug_maps)


@app.put("/admin/cars/{car_id}", response_model=CarOut)
async def admin_update_car(
    car_id: int,
    brand_id: int = Form(),
    model_id: int = Form(),
    generation_id: str | None = Form(None),
    title: str = Form(),
    description: str = Form(""),
    year: int = Form(),
    mileage_km: str | None = Form(None),
    engine_volume_cc: int = Form(),
    horsepower: int = Form(),
    fuel_type: str | None = Form(None),
    electric_power_30min_hp: str | None = Form(None),
    hybrid_layout: str | None = Form(None),
    ice_power_hp: str | None = Form(None),
    transmission: str | None = Form(None),
    drive_type: str | None = Form(None),
    location_city: str | None = Form(None),
    price_cny: float = Form(),
    special_offer_rub: str | None = Form(None),
    registration_date: str | None = Form(None),
    production_date: str | None = Form(None),
    body_color_slug: str | None = Form(None),
    photos: list[UploadFile] | None = File(None),
    remove_photo_ids: str | None = Form(None),
    trim_id: str | None = Form(None),
    is_popular: str | None = Form(None),
    is_new: bool | None = Form(None),
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin")),
):
    """
    Полное обновление полей объявления. Фото: если передать файлы — старые фото удаляются и заменяются;
    если не передавать — галерея не меняется.
    """
    car = (
        db.execute(
            select(Car)
            .options(joinedload(Car.photos))
            .where(Car.id == car_id)
        )
        .unique()
        .scalar_one_or_none()
    )
    if not car:
        raise HTTPException(status_code=404, detail="Car not found")
    gid = _optional_generation_id_form(generation_id)
    tid = _optional_trim_id_form(trim_id)
    return await _update_car_from_multipart(
        db,
        car,
        car_id,
        brand_id=brand_id,
        model_id=model_id,
        generation_id=gid,
        title=title,
        description=description,
        year=year,
        mileage_km=mileage_km,
        engine_volume_cc=engine_volume_cc,
        horsepower=horsepower,
        fuel_type=fuel_type,
        electric_power_30min_hp=electric_power_30min_hp,
        hybrid_layout=hybrid_layout,
        ice_power_hp=ice_power_hp,
        transmission=transmission,
        drive_type=drive_type,
        location_city=location_city,
        price_cny=price_cny,
        special_offer_rub=special_offer_rub,
        registration_date=registration_date,
        production_date=production_date,
        body_color_slug=body_color_slug,
        photos=photos,
        remove_photo_ids=remove_photo_ids,
        trim_id=tid,
        is_popular=_optional_bool_form(is_popular),
        is_new=is_new,
    )


@app.delete("/admin/cars/{car_id}")
def admin_delete_car(
    car_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin", "moderator")),
):
    car = db.execute(select(Car).where(Car.id == car_id)).scalar_one_or_none()
    if not car:
        raise HTTPException(status_code=404, detail="Car not found")
    car.is_active = False
    db.commit()
    _invalidate_catalog_meta_cache()
    # Снятое объявление вернёт 404 на каноническом URL — просим поисковики перепроверить и выкинуть из индекса.
    _ping_indexnow_for_car(db, car)
    car_dir = MEDIA_ROOT / "cars" / str(car_id)
    if car_dir.is_dir():
        try:
            shutil.rmtree(car_dir)
        except OSError:
            pass
    return {"ok": True}


@app.post("/admin/cars/{car_id}/rematch-model")
def admin_rematch_car_model(
    car_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin", "moderator")),
):
    """
    Пересчитать привязку к CarModel по текущим title/description (после улучшения резолвера).
    """
    car = (
        db.execute(
            select(Car).options(joinedload(Car.brand)).where(Car.id == car_id)
        )
        .unique()
        .scalar_one_or_none()
    )
    if not car:
        raise HTTPException(status_code=404, detail="Car not found")
    new_id = resolve_model_id_for_listing(
        db,
        brand_name=car.brand.name,
        brand_id=car.brand_id,
        fallback_model_id=car.model_id,
        title=car.title,
        description=car.description,
        series_raw=None,
    )
    old_id = car.model_id
    car.model_id = new_id
    db.commit()
    return {
        "ok": True,
        "car_id": car_id,
        "old_model_id": old_id,
        "new_model_id": new_id,
    }


def _user_to_admin_out(user: User) -> AdminUserOut:
    return AdminUserOut(
        id=user.id,
        email=user.email,
        phone=user.phone,
        full_name=user.full_name,
        display_name=user.display_name or "",
        company_name=user.company_name,
        role=user.role.code,
        is_active=user.is_active,
        email_verified=user.email_verified,
    )


@app.get("/admin/smtp-status")
def admin_smtp_status(_: User = Depends(require_roles("admin"))):
    """Диагностика SMTP без отправки письма (connect + login). Пароль не возвращается."""
    return smtp_probe()


@app.get("/admin/users", response_model=list[AdminUserOut])
def admin_list_users(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin")),
):
    users = (
        db.execute(select(User).options(joinedload(User.role)).order_by(User.id.asc()))
        .unique()
        .scalars()
        .all()
    )
    return [_user_to_admin_out(u) for u in users]


@app.post("/admin/users", response_model=AdminUserCreateResultOut)
def admin_create_user(
    payload: AdminUserCreateIn,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin")),
):
    email = payload.email.strip().lower()
    if not email or "@" not in email:
        raise HTTPException(status_code=400, detail="Некорректный email")
    exists = db.execute(select(User).where(User.email == email)).scalar_one_or_none()
    if exists:
        raise HTTPException(status_code=400, detail="Email уже занят")
    role = db.execute(select(Role).where(Role.code == payload.role)).scalar_one_or_none()
    if not role:
        raise HTTPException(status_code=400, detail="Неизвестная роль")
    gen_pwd: str | None = None
    if payload.password and payload.password.strip():
        pwd = payload.password.strip()
        if len(pwd) < 8:
            raise HTTPException(status_code=400, detail="Пароль не короче 8 символов")
        must_change = False
    else:
        pwd = secrets.token_urlsafe(14)
        gen_pwd = pwd
        must_change = True
    user = User(
        email=email,
        phone=(payload.phone or "").strip() or None,
        full_name=(payload.full_name or "").strip(),
        password_hash=hash_password(pwd),
        role_id=role.id,
        is_active=True,
        email_verified=True,
        must_change_password=must_change,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    user = (
        db.execute(select(User).options(joinedload(User.role)).where(User.id == user.id))
        .unique()
        .scalar_one()
    )
    return AdminUserCreateResultOut(user=_user_to_admin_out(user), generated_password=gen_pwd)


@app.patch("/admin/users/{user_id}", response_model=AdminUserOut)
def admin_update_user(
    user_id: int,
    payload: AdminUserUpdateIn,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin")),
):
    user = (
        db.execute(select(User).options(joinedload(User.role)).where(User.id == user_id).with_for_update(of=User))
        .unique()
        .scalar_one_or_none()
    )
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    email_changed = payload.email is not None and payload.email.strip().lower() != user.email
    role_changed = payload.role is not None and payload.role != user.role.code
    if payload.email is not None:
        em = payload.email.strip().lower()
        if not em or "@" not in em:
            raise HTTPException(status_code=400, detail="Некорректный email")
        dup = db.execute(
            select(User).where(User.email == em, User.id != user_id)
        ).scalar_one_or_none()
        if dup:
            raise HTTPException(status_code=400, detail="Email уже занят")
        user.email = em
    if payload.phone is not None:
        user.phone = payload.phone.strip() or None
    if payload.full_name is not None:
        user.full_name = payload.full_name.strip()
    if payload.display_name is not None:
        user.display_name = payload.display_name.strip()
    if payload.company_name is not None:
        user.company_name = payload.company_name.strip() or None
    if payload.is_active is not None:
        user.is_active = payload.is_active
    if payload.role is not None:
        role = db.execute(select(Role).where(Role.code == payload.role)).scalar_one_or_none()
        if not role:
            raise HTTPException(status_code=400, detail="Неизвестная роль")
        user.role_id = role.id
    if payload.is_active is not None or email_changed or role_changed:
        if not user.email_verified:
            user.verification_code = None
            user.verification_expires_at = None
        pending = db.get(OtpRegistration, user.id)
        if pending and not pending.consent_at:
            pending.setup_hash = None
            pending.setup_expires_at = None
    db.commit()
    db.refresh(user)
    user = (
        db.execute(select(User).options(joinedload(User.role)).where(User.id == user_id))
        .unique()
        .scalar_one()
    )
    return _user_to_admin_out(user)


@app.post("/admin/users/{user_id}/reset-password", response_model=AdminPasswordResetOut)
def admin_reset_user_password(
    user_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin")),
):
    user = db.execute(select(User).where(User.id == user_id)).scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    new_pwd = secrets.token_urlsafe(14)
    user.password_hash = hash_password(new_pwd)
    user.must_change_password = True
    db.commit()
    return AdminPasswordResetOut(new_password=new_pwd)


@app.get("/admin/customs-calculator/config", response_model=CustomsCalcConfigOut)
def admin_get_customs_calculator_config(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin")),
):
    row = ensure_settings_row(db)
    return CustomsCalcConfigOut(
        config_yaml=row.config_yaml,
        util_coefficients_individual=row.util_coefficients_individual,
        util_coefficients_company=row.util_coefficients_company,
        additional_expenses_json=(
            row.additional_expenses_json or default_additional_expenses_json()
        ),
        updated_at=row.updated_at,
    )


@app.get("/admin/customs-calculator/util-defaults", response_model=UtilCoeffDefaultsOut)
def admin_customs_util_defaults(_: User = Depends(require_roles("admin"))):
    """Встроенные JSON-таблицы коэффициентов УС (сброс в админке)."""
    return UtilCoeffDefaultsOut(
        individual=build_default_util_json_individual(),
        company=build_default_util_json_company(),
    )


@app.put("/admin/customs-calculator/config", response_model=CustomsCalcConfigOut)
def admin_update_customs_calculator_config(
    payload: CustomsCalcConfigIn,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin")),
):
    _, err = validate_config_yaml(payload.config_yaml)
    if err:
        raise HTTPException(status_code=400, detail=err)
    j1 = validate_util_individual_json(payload.util_coefficients_individual)
    if j1:
        raise HTTPException(status_code=400, detail=j1)
    j2 = validate_util_company_json(payload.util_coefficients_company)
    if j2:
        raise HTTPException(status_code=400, detail=j2)
    j3 = validate_additional_expenses_json(payload.additional_expenses_json)
    if j3:
        raise HTTPException(status_code=400, detail=j3)
    row = ensure_settings_row(db)
    # Храним YAML как текст: не пересобираем через yaml.dump, чтобы не терять комментарии #.
    row.config_yaml = payload.config_yaml.strip() + "\n"

    def _norm(s: str | None) -> str | None:
        if s is None:
            return None
        t = s.strip()
        return t if t else None

    row.util_coefficients_individual = _norm(payload.util_coefficients_individual)
    row.util_coefficients_company = _norm(payload.util_coefficients_company)
    row.additional_expenses_json = _norm(payload.additional_expenses_json)
    db.commit()
    db.refresh(row)
    clear_stored_estimates(db)
    return CustomsCalcConfigOut(
        config_yaml=row.config_yaml,
        util_coefficients_individual=row.util_coefficients_individual,
        util_coefficients_company=row.util_coefficients_company,
        additional_expenses_json=(
            row.additional_expenses_json or default_additional_expenses_json()
        ),
        updated_at=row.updated_at,
    )


@app.post("/requests/lead", response_model=PublicRequestLeadOut)
def create_request_lead(payload: PublicRequestLeadIn, request: Request, db: Session = Depends(get_db)):
    """
    Заявка на расчёт без авторизации: сохраняем контакты, создаём неподтверждённого пользователя
    (если нужно), отправляем код на email. После /auth/register/verify клиент получает временный пароль
    (новый пользователь) или access_token (уже существующий подтверждённый email).
    """
    assert_public_intake_open(db)
    email = payload.email.strip().lower()
    if not email or "@" not in email:
        raise HTTPException(status_code=400, detail="Укажите корректный email")
    validate_processing_consent(
        pd_consent=payload.pd_consent,
        consent_version=payload.consent_version,
        terms_accepted=payload.terms_accepted,
        require_terms=True,
    )
    record_consent(
        db,
        request,
        form_code="lead",
        email=email,
        phone=payload.phone,
    )
    phone = (payload.phone or "").strip()
    full_name = (payload.full_name or "").strip()
    comment = (payload.comment or "").strip()

    car_exists = db.execute(
        select(Car).where(Car.id == payload.car_id, Car.is_active.is_(True))
    ).scalar_one_or_none()
    if not car_exists:
        raise HTTPException(status_code=404, detail="Car not found")

    existing = db.execute(select(User).where(User.email == email).with_for_update()).scalar_one_or_none()
    if existing and existing.email_verified:
        if not existing.is_active:
            raise HTTPException(403, "Войдите по коду из письма и завершите регистрацию перед отправкой заявки.")
        code = f"{secrets.randbelow(900000) + 100000}"
        expires = datetime.now(timezone.utc) + timedelta(minutes=15)
        if phone:
            existing.phone = phone
        if full_name:
            existing.full_name = full_name
        existing.verification_code = code
        existing.verification_expires_at = expires
        db.commit()
        send_email(
            email,
            "Код для заявки на расчёт — avtovozom",
            "Вы оставили заявку на расчёт на сайте avtovozom с этого email (аккаунт уже есть).\n\n"
            f"Код подтверждения: {code}\n"
            "Срок действия: 15 минут.\n\n"
            "Введите код в форму на сайте, чтобы подтвердить заявку и войти в личный кабинет.\n"
            "Вход по коду — без ввода пароля.",
        )
        db.refresh(existing)
        user = existing
    else:
        user = _upsert_unverified_user_send_code(
            db,
            email=email,
            phone=phone,
            full_name=full_name,
            email_subject="Подтвердите email — заявка на расчёт (avtovozom)",
            email_body=(
                "Вы оставили заявку на расчёт на сайте avtovozom.\n\n"
                "Код подтверждения: {code}\n"
                "Срок действия: 15 минут.\n\n"
                "После подтверждения на этот адрес придёт временный пароль для входа в личный кабинет."
            ),
            verified_exists_detail=(
                "Этот email уже зарегистрирован. Войдите в аккаунт и отправьте заявку со страницы автомобиля."
            ),
        )

    user_name = full_name or email.split("@", 1)[0]
    user_contact = phone or email
    promo_code = (getattr(payload, "promo_code", None) or "").strip()[:64]
    req = CalculationRequest(
        user_name=user_name,
        user_contact=user_contact,
        user_id=user.id,
        car_id=payload.car_id,
        comment=comment
        or "Заявка на расчёт под ключ до РФ (форма без входа).",
        promo_code=promo_code,
    )
    db.add(req)
    db.commit()
    db.refresh(req)
    notify_new_calculation_request(
        request_id=req.id,
        car_id=req.car_id,
        user_name=user_name,
        user_contact=user_contact,
        comment=req.comment or "",
        car_page_url=_public_car_page_url(db, req.car_id) or f"{_public_web_origin()}/cars/{req.car_id}",
    )
    platform_chat = _post_calculation_request_to_platform_chat(db, req)
    db.commit()
    return PublicRequestLeadOut(
        ok=True,
        request_id=req.id,
        platform_chat_id=platform_chat.id,
        message=(
            "Заявка принята. На email отправлен код — введите его ниже. "
            "Для нового аккаунта после кода придёт временный пароль; "
            "если этот email уже зарегистрирован, после кода откроется вход в кабинет."
        ),
    )


@app.post("/requests/freeform-lead", response_model=FreeformRequestLeadOut)
def create_freeform_request_lead(payload: FreeformRequestLeadIn, request: Request, db: Session = Depends(get_db)):
    assert_public_intake_open(db)
    email = payload.email.strip().lower()
    if not email or "@" not in email:
        raise HTTPException(status_code=400, detail="Укажите корректный email")
    validate_processing_consent(
        pd_consent=payload.pd_consent,
        consent_version=payload.consent_version,
        terms_accepted=payload.terms_accepted,
        require_terms=True,
    )
    full_name = (payload.full_name or "").strip()
    phone = (payload.phone or "").strip()
    comment = (payload.comment or "").strip()
    if len(comment) < 3:
        raise HTTPException(status_code=400, detail="Опишите автомобиль, который вас интересует")
    record_consent(
        db,
        request,
        form_code="freeform",
        email=email,
        phone=phone,
    )
    user_name = full_name or email.split("@", 1)[0]
    user_contact = phone or email
    contact = user_contact if user_contact == email else f"{user_contact}; email: {email}"
    promo_code = (getattr(payload, "promo_code", None) or "").strip()[:64]
    req = CalculationRequest(
        user_name=user_name,
        user_contact=contact,
        user_id=None,
        car_id=None,
        comment=comment,
        source="freeform",
        promo_code=promo_code,
        status="open",
    )
    db.add(req)
    db.commit()
    db.refresh(req)
    notify_calculation_request(
        request_id=req.id,
        car_id=None,
        user_name=user_name,
        user_contact=contact,
        comment=comment,
        source="freeform",
    )
    return FreeformRequestLeadOut(
        ok=True,
        message="Заявка отправлена. Мы свяжемся с вами и уточним детали автомобиля.",
    )


@app.post("/requests", response_model=CalculationRequestOut)
def create_request(
    payload: CreateRequestIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    car_exists = db.execute(
        select(Car).where(Car.id == payload.car_id, Car.is_active.is_(True))
    ).scalar_one_or_none()
    if not car_exists:
        raise HTTPException(status_code=404, detail="Car not found")

    promo_code = (getattr(payload, "promo_code", None) or "").strip()[:64]
    request = CalculationRequest(
        user_name=payload.user_name or current_user.full_name or current_user.email,
        user_contact=payload.user_contact or current_user.email,
        user_id=current_user.id,
        car_id=payload.car_id,
        comment=payload.comment,
        promo_code=promo_code,
    )
    db.add(request)
    db.commit()
    db.refresh(request)
    notify_new_calculation_request(
        request_id=request.id,
        car_id=request.car_id,
        user_name=request.user_name,
        user_contact=request.user_contact,
        comment=request.comment or "",
        car_page_url=_public_car_page_url(db, request.car_id)
        or f"{_public_web_origin()}/cars/{request.car_id}",
    )
    platform_chat = _post_calculation_request_to_platform_chat(db, request)
    db.commit()
    db.refresh(request)
    out = CalculationRequestOut.model_validate(request)
    return out.model_copy(update={"platform_chat_id": platform_chat.id})


def _unread_offers_count(request: CalculationRequest, offers: list[DealerOffer]) -> int:
    seen = request.offers_seen_at
    return sum(1 for o in offers if seen is None or o.created_at > seen)


def _car_labels_for_request(r: CalculationRequest, car: Car | None) -> tuple[str, str, str, int | None, str | None]:
    """Заголовок/марка/модель/год/превью для заявки (в т.ч. без car_id)."""
    if car and car.brand is not None and car.model is not None:
        photos = sorted(car.photos or [], key=lambda p: p.sort_order)
        return (
            car.title,
            car.brand.name,
            car.model.name,
            car.year,
            photos[0].storage_url if photos else None,
        )
    if r.car_id is None:
        excerpt = (r.comment or "").strip().replace("\n", " ")
        if len(excerpt) > 80:
            excerpt = excerpt[:77] + "…"
        title = excerpt or "Авто вне каталога"
        return title, "Заявка", "вне каталога", None, None
    return "Объявление недоступно", "—", "—", None, None


def _calculation_requests_to_my_out(
    db: Session,
    requests: list[CalculationRequest],
    *,
    platform_chat_id: int | None = None,
) -> list[CalculationRequestMyOut]:
    if not requests:
        return []

    car_ids = [r.car_id for r in requests if r.car_id is not None]
    cars: list[Car] = []
    if car_ids:
        cars = (
            db.execute(
                select(Car)
                .where(Car.id.in_(car_ids))
                .options(
                    joinedload(Car.brand),
                    joinedload(Car.model),
                    joinedload(Car.photos),
                )
            )
            .unique()
            .scalars()
            .all()
        )
    car_map = {c.id: c for c in cars}

    req_ids = [r.id for r in requests]
    all_offers = (
        db.execute(
            select(DealerOffer)
            .where(DealerOffer.request_id.in_(req_ids))
            .order_by(DealerOffer.id.desc())
        )
        .scalars()
        .all()
    )
    offers_by_req: dict[int, list[DealerOffer]] = defaultdict(list)
    for o in all_offers:
        offers_by_req[o.request_id].append(o)

    all_chats = (
        db.execute(select(Chat).where(Chat.request_id.in_(req_ids)))
        .scalars()
        .all()
    )
    chat_by_pair: dict[tuple[int, int], int] = {
        (c.request_id, c.dealer_user_id): c.id for c in all_chats
    }

    out: list[CalculationRequestMyOut] = []
    for r in requests:
        car = car_map.get(r.car_id) if r.car_id is not None else None
        car_title, car_brand, car_model, car_year, car_thumb = _car_labels_for_request(r, car)

        offs = offers_by_req[r.id]
        offer_outs = [
            DealerOfferOut.model_validate(x).model_copy(
                update={"chat_id": chat_by_pair.get((r.id, x.dealer_user_id))}
            )
            for x in offs
        ]
        out.append(
            CalculationRequestMyOut(
                id=r.id,
                user_name=r.user_name,
                user_contact=r.user_contact,
                car_id=r.car_id,
                comment=r.comment,
                status=r.status,
                source=r.source or "website",
                promo_code=getattr(r, "promo_code", None) or "",
                created_at=r.created_at,
                car_title=car_title,
                car_brand=car_brand,
                car_model=car_model,
                car_year=car_year,
                car_thumb_url=car_thumb,
                offers=offer_outs,
                unread_offers_count=_unread_offers_count(r, offs),
                platform_chat_id=platform_chat_id,
            )
        )
    return out


@app.get("/requests/my", response_model=list[CalculationRequestMyOut])
def my_requests(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    requests = (
        db.execute(
            select(CalculationRequest)
            .where(CalculationRequest.user_id == current_user.id)
            .order_by(CalculationRequest.id.desc())
        )
        .scalars()
        .all()
    )
    platform_chat = _ensure_platform_chat(db, current_user.id)
    db.commit()
    return _calculation_requests_to_my_out(
        db, requests, platform_chat_id=platform_chat.id
    )


@app.post("/requests/{request_id}/mark-offers-seen")
def mark_request_offers_seen(
    request_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    req = db.execute(
        select(CalculationRequest).where(CalculationRequest.id == request_id)
    ).scalar_one_or_none()
    if not req:
        raise HTTPException(status_code=404, detail="Request not found")
    if req.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Forbidden")
    req.offers_seen_at = datetime.utcnow()
    db.commit()
    return {"ok": True}


def _public_web_origin() -> str:
    return (os.getenv("PUBLIC_WEB_ORIGIN") or "http://localhost:3000").rstrip("/")


def _public_car_page_url(db: Session, car_id: int | None) -> str | None:
    if car_id is None:
        return None
    origin = _public_web_origin()
    car = (
        db.execute(
            select(Car)
            .options(joinedload(Car.brand), joinedload(Car.model))
            .where(Car.id == car_id)
        )
        .unique()
        .scalar_one_or_none()
    )
    if not car or car.brand is None or car.model is None:
        return f"{origin}/cars/{car_id}"
    slug_maps = _get_cached_slug_maps(db)
    bs, ms = slugs_for_car(car, slug_maps[0], slug_maps[1])
    return f"{origin}/catalog/{bs}/{ms}/{car_id}"


@app.get("/admin/calculation-requests", response_model=list[AdminCalculationRequestOut])
def admin_list_calculation_requests(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin", "moderator")),
):
    requests = (
        db.execute(
            select(CalculationRequest).order_by(CalculationRequest.id.desc()).limit(500)
        )
        .scalars()
        .all()
    )
    my_list = _calculation_requests_to_my_out(db, requests)
    out: list[AdminCalculationRequestOut] = []
    for r_db, base in zip(requests, my_list):
        out.append(_admin_calculation_request_out(db, r_db, base, ensure_chat=False))
    return out


@app.get("/admin/calculation-requests/{request_id}", response_model=AdminCalculationRequestOut)
def admin_get_calculation_request(
    request_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin", "moderator")),
):
    r = db.execute(
        select(CalculationRequest).where(CalculationRequest.id == request_id)
    ).scalar_one_or_none()
    if not r:
        raise HTTPException(status_code=404, detail="Request not found")
    built = _calculation_requests_to_my_out(db, [r])
    if not built:
        raise HTTPException(status_code=404, detail="Request not found")
    return _admin_calculation_request_out(db, r, built[0], ensure_chat=False)


@app.post(
    "/admin/calculation-requests/{request_id}/open-platform-chat",
    response_model=OpenChatOut,
)
def admin_open_platform_chat_for_request(
    request_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin", "moderator")),
):
    """Открыть (или создать) чат клиента с Avtovozom по заявке.

    Для freeform без user_id — ищем зарегистрированного пользователя по email в контакте.
    """
    r = db.execute(
        select(CalculationRequest).where(CalculationRequest.id == request_id)
    ).scalar_one_or_none()
    if not r:
        raise HTTPException(status_code=404, detail="Request not found")

    user = resolve_request_client_user(db, r)
    if user is None:
        raise HTTPException(
            status_code=404,
            detail="Клиент ещё не зарегистрирован на сайте — чат недоступен",
        )

    link_request_to_client_user(db, r, user)
    chat = _ensure_platform_chat(db, user.id)
    if not platform_chat_mentions_request(db, chat.id, r.id):
        msg = ChatMessage(
            chat_id=chat.id,
            sender_user_id=user.id,
            message_type="system",
            text=_format_platform_request_system_message(db, r),
        )
        db.add(msg)
        db.flush()
        db.refresh(msg)
        chat.last_message_at = msg.created_at
    db.commit()
    return OpenChatOut(chat_id=chat.id)


def _admin_calculation_request_out(
    db: Session,
    r: CalculationRequest,
    base: CalculationRequestMyOut,
    *,
    ensure_chat: bool,
) -> AdminCalculationRequestOut:
    user = resolve_request_client_user(db, r)
    client_email = user.email if user else None
    if not client_email:
        emails = extract_emails_from_contact(r.user_contact)
        client_email = emails[0] if emails else None
    client_user_id = user.id if user else r.user_id
    platform_chat_id = None
    if user is not None:
        if ensure_chat:
            platform_chat_id = _ensure_platform_chat(db, user.id).id
            db.commit()
        else:
            platform_chat_id = find_platform_chat_id(db, user.id)
    return AdminCalculationRequestOut(
        **base.model_dump(exclude={"platform_chat_id"}),
        platform_chat_id=platform_chat_id,
        client_email=client_email,
        client_user_id=client_user_id,
        car_page_url=(
            _public_car_page_url(db, r.car_id) if r.car_id is not None else None
        ),
    )


def _format_offer_seed_message(
    db: Session, request: CalculationRequest, offer: DealerOffer
) -> str:
    price = offer.total_price
    try:
        price_s = f"{float(price):,.0f}".replace(",", " ")
    except (TypeError, ValueError):
        price_s = str(price)
    car_url = _public_car_page_url(db, request.car_id)
    lines = [
        f"Предварительный расчёт по заявке №{request.id}",
        "",
    ]
    if car_url:
        lines.append(f"Карточка авто: {car_url}")
        lines.append("")
    elif request.car_id is None:
        desc = (request.comment or "").strip()
        if desc:
            lines.append(f"Авто: {desc[:300]}")
            lines.append("")
    lines.extend([
        f"Итого: {price_s} {offer.currency}",
        f"Ориентировочный срок: {offer.eta_days} дн.",
    ])
    body = (offer.terms_text or "").strip()
    if body:
        lines.extend(["", body])
    return "\n".join(lines)


def _ensure_chat_with_seed(db: Session, request: CalculationRequest, offer: DealerOffer) -> Chat:
    existing = db.execute(
        select(Chat).where(
            Chat.request_id == request.id,
            Chat.dealer_user_id == offer.dealer_user_id,
        )
    ).scalar_one_or_none()
    if existing:
        return existing
    if request.user_id is None:
        raise HTTPException(status_code=400, detail="Request has no owner user_id")
    chat = Chat(
        request_id=request.id,
        user_id=request.user_id,
        dealer_user_id=offer.dealer_user_id,
        status="open",
    )
    db.add(chat)
    db.flush()
    seed = _format_offer_seed_message(db, request, offer)
    msg = ChatMessage(
        chat_id=chat.id,
        sender_user_id=offer.dealer_user_id,
        message_type="text",
        text=seed,
    )
    db.add(msg)
    db.flush()
    chat.last_message_at = msg.created_at
    return chat


@app.get("/dealer/requests", response_model=list[CalculationRequestDealerOut])
def dealer_open_requests(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("dealer", "admin", "moderator")),
):
    requests = (
        db.execute(
            select(CalculationRequest)
            .where(CalculationRequest.status == "open")
            .order_by(CalculationRequest.id.desc())
            .limit(100)
        )
        .scalars()
        .all()
    )
    if not requests:
        return []

    car_ids = [r.car_id for r in requests if r.car_id is not None]
    cars: list[Car] = []
    if car_ids:
        cars = (
            db.execute(
                select(Car)
                .where(Car.id.in_(car_ids))
                .options(
                    joinedload(Car.brand),
                    joinedload(Car.model),
                    joinedload(Car.photos),
                )
            )
            .unique()
            .scalars()
            .all()
        )
    car_map = {c.id: c for c in cars}

    req_ids = [r.id for r in requests]
    dealer_id = current_user.id
    my_offers = (
        db.execute(
            select(DealerOffer).where(
                DealerOffer.request_id.in_(req_ids),
                DealerOffer.dealer_user_id == dealer_id,
            )
        )
        .scalars()
        .all()
    )
    my_offer_by_req = {o.request_id: o for o in my_offers}

    my_chats = (
        db.execute(
            select(Chat).where(
                Chat.request_id.in_(req_ids),
                Chat.dealer_user_id == dealer_id,
            )
        )
        .scalars()
        .all()
    )
    chat_by_req = {c.request_id: c for c in my_chats}

    out: list[CalculationRequestDealerOut] = []
    for r in requests:
        car = car_map.get(r.car_id) if r.car_id is not None else None
        car_title, car_brand, car_model, car_year, car_thumb = _car_labels_for_request(r, car)

        mo = my_offer_by_req.get(r.id)
        ch = chat_by_req.get(r.id)
        mo_out = None
        if mo:
            mo_out = DealerOfferOut.model_validate(mo).model_copy(
                update={"chat_id": ch.id if ch else None}
            )

        out.append(
            CalculationRequestDealerOut(
                id=r.id,
                user_name=r.user_name,
                user_contact=r.user_contact,
                car_id=r.car_id,
                comment=r.comment,
                status=r.status,
                source=r.source or "website",
                promo_code=getattr(r, "promo_code", None) or "",
                created_at=r.created_at,
                car_title=car_title,
                car_brand=car_brand,
                car_model=car_model,
                car_year=car_year,
                car_thumb_url=car_thumb,
                my_offer=mo_out,
                chat_id=ch.id if ch else None,
                client_has_account=r.user_id is not None,
            )
        )
    return out


@app.post(
    "/integrations/n8n/bot/create-request",
    response_model=N8nBotCreateRequestOut,
    dependencies=[Depends(verify_n8n_bot_api_secret)],
)
def n8n_bot_create_request(
    payload: N8nBotCreateRequestIn,
    db: Session = Depends(get_db),
):
    """Создание заявки на расчёт из n8n-консультанта (Telegram или web guest chat)."""
    return create_bot_calculation_request(
        db,
        payload,
        public_car_page_url=_public_car_page_url,
    )


@app.post(
    "/integrations/n8n/bot/guest-reply",
    response_model=N8nGuestReplyOut,
    dependencies=[Depends(verify_n8n_bot_api_secret)],
)
def n8n_bot_guest_reply(
    payload: N8nGuestReplyIn,
    db: Session = Depends(get_db),
):
    """Запись ответа ИИ-консультанта в гостевой чат сайта."""
    return post_guest_bot_reply(db, payload)


@app.post("/requests/{request_id}/offers", response_model=DealerOfferOut)
def create_dealer_offer(
    request_id: int,
    payload: DealerOfferCreateIn,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("dealer", "admin")),
):
    request = db.execute(
        select(CalculationRequest).where(CalculationRequest.id == request_id)
    ).scalar_one_or_none()
    if not request:
        raise HTTPException(status_code=404, detail="Request not found")
    if request.status != "open":
        raise HTTPException(status_code=400, detail="Request is not open")
    if payload.total_price <= 0:
        raise HTTPException(status_code=400, detail="Укажите положительную сумму.")
    if not (payload.terms_text or "").strip():
        raise HTTPException(
            status_code=400,
            detail="Заполните поле с расчётом и уточняющими вопросами для клиента.",
        )

    existing = db.execute(
        select(DealerOffer).where(
            DealerOffer.request_id == request_id,
            DealerOffer.dealer_user_id == current_user.id,
        )
    ).scalar_one_or_none()
    if existing:
        raise HTTPException(
            status_code=400,
            detail="Вы уже отправляли расчёт по этой заявке.",
        )

    offer = DealerOffer(
        request_id=request_id,
        dealer_user_id=current_user.id,
        total_price=payload.total_price,
        currency=payload.currency,
        eta_days=payload.eta_days,
        terms_text=payload.terms_text,
        status="sent",
    )
    db.add(offer)
    db.commit()
    db.refresh(offer)

    if request.user_id:
        dealer_label = (current_user.company_name or current_user.display_name or current_user.full_name or "Дилер").strip()
        background_tasks.add_task(
            notify_new_offer,
            db.get_bind(),
            recipient_user_id=request.user_id,
            request_id=request.id,
            dealer_label=dealer_label,
        )

    return DealerOfferOut.model_validate(offer).model_copy(update={"chat_id": None})


@app.get("/requests/{request_id}/offers", response_model=list[DealerOfferOut])
def list_offers_for_request(
    request_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    request = db.execute(
        select(CalculationRequest).where(CalculationRequest.id == request_id)
    ).scalar_one_or_none()
    if not request:
        raise HTTPException(status_code=404, detail="Request not found")

    is_owner = request.user_id == current_user.id
    is_staff = current_user.role.code in ("admin", "moderator")
    is_dealer = current_user.role.code == "dealer"
    if not (is_owner or is_staff or is_dealer):
        raise HTTPException(status_code=403, detail="Forbidden")

    offers = (
        db.execute(
            select(DealerOffer)
            .where(DealerOffer.request_id == request_id)
            .order_by(DealerOffer.id.desc())
        )
        .scalars()
        .all()
    )
    chats = (
        db.execute(select(Chat).where(Chat.request_id == request_id))
        .scalars()
        .all()
    )
    chat_by_dealer = {c.dealer_user_id: c.id for c in chats}
    return [
        DealerOfferOut.model_validate(o).model_copy(update={"chat_id": chat_by_dealer.get(o.dealer_user_id)})
        for o in offers
    ]


@app.post("/offers/{offer_id}/open-chat", response_model=OpenChatOut)
def open_offer_chat(
    offer_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    offer = db.execute(select(DealerOffer).where(DealerOffer.id == offer_id)).scalar_one_or_none()
    if not offer:
        raise HTTPException(status_code=404, detail="Offer not found")
    request = db.execute(
        select(CalculationRequest).where(CalculationRequest.id == offer.request_id)
    ).scalar_one_or_none()
    if not request:
        raise HTTPException(status_code=404, detail="Request not found")
    if request.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Forbidden")
    if request.user_id is None:
        raise HTTPException(
            status_code=400,
            detail="Чат недоступен: заявка без привязки к аккаунту.",
        )
    chat = _ensure_chat_with_seed(db, request, offer)
    db.commit()
    return OpenChatOut(chat_id=chat.id)


@app.post("/offers/{offer_id}/select", response_model=DealerOfferOut)
def select_offer(
    offer_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    offer = db.execute(select(DealerOffer).where(DealerOffer.id == offer_id)).scalar_one_or_none()
    if not offer:
        raise HTTPException(status_code=404, detail="Offer not found")

    request = db.execute(
        select(CalculationRequest).where(CalculationRequest.id == offer.request_id)
    ).scalar_one()
    if request.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Only request owner can select offer")

    all_offers = (
        db.execute(select(DealerOffer).where(DealerOffer.request_id == request.id))
        .scalars()
        .all()
    )
    for row in all_offers:
        row.status = "selected" if row.id == offer.id else "rejected"
    request.status = "in_progress"

    if request.user_id is None:
        raise HTTPException(status_code=400, detail="Request has no owner user_id")

    chat = _ensure_chat_with_seed(db, request, offer)
    db.commit()
    db.refresh(offer)
    return DealerOfferOut.model_validate(offer).model_copy(update={"chat_id": chat.id})


def _user_is_staff(user: User) -> bool:
    return user.role.code in ("admin", "moderator")


def _ensure_platform_chat(db: Session, user_id: int) -> Chat:
    return _ensure_platform_chat_row(db, user_id)


def _format_platform_request_system_message(db: Session, request: CalculationRequest) -> str:
    car = None
    if request.car_id is not None:
        car = (
            db.execute(
                select(Car)
                .where(Car.id == request.car_id)
                .options(joinedload(Car.brand), joinedload(Car.model))
            )
            .unique()
            .scalar_one_or_none()
        )
    car_title, _, _, _, _ = _car_labels_for_request(request, car)
    lines = [f"📋 Новая заявка на расчёт №{request.id}"]
    if request.car_id is not None:
        lines.append(f"Авто: {car_title}")
        url = _public_car_page_url(db, request.car_id)
        if url:
            lines.append(f"Объявление: {url}")
    elif (request.comment or "").strip():
        lines.append(f"Авто: {(request.comment or '').strip()[:300]}")
    comment = (request.comment or "").strip()
    if comment and request.car_id is not None:
        lines.append(f"Комментарий: {comment[:500]}")

    user = None
    if request.user_id is not None:
        user = db.execute(select(User).where(User.id == request.user_id)).scalar_one_or_none()
    phone = ((user.phone if user else None) or "").strip()
    email = ((user.email if user else None) or "").strip()
    contact = (request.user_contact or "").strip()
    if not phone and contact and "@" not in contact:
        phone = contact
    if not email and contact and "@" in contact:
        email = contact
    if phone:
        lines.append(f"Телефон: {phone}")
    if email:
        lines.append(f"Email: {email}")
    return "\n".join(lines)


def _post_calculation_request_to_platform_chat(db: Session, request: CalculationRequest) -> Chat:
    if request.user_id is None:
        raise HTTPException(status_code=400, detail="Request has no owner user_id")
    chat = _ensure_platform_chat(db, request.user_id)
    msg = ChatMessage(
        chat_id=chat.id,
        sender_user_id=request.user_id,
        message_type="system",
        text=_format_platform_request_system_message(db, request),
    )
    db.add(msg)
    db.flush()
    db.refresh(msg)
    chat.last_message_at = msg.created_at
    return chat


def _chat_user_can_access(chat: Chat, user: User, *, is_staff: bool) -> bool:
    if chat.chat_type == "guest":
        return is_staff
    if chat.chat_type == "platform":
        return is_staff or chat.user_id == user.id
    return chat.user_id == user.id or chat.dealer_user_id == user.id


def _unread_platform_for_client(db: Session, chat: Chat) -> int:
    lr = chat.user_last_read_message_id or 0
    return int(
        db.execute(
            select(func.count())
            .select_from(ChatMessage)
            .where(
                ChatMessage.chat_id == chat.id,
                ChatMessage.sender_user_id != chat.user_id,
                ChatMessage.message_type != "system",
                ChatMessage.id > lr,
                _chat_message_not_deleted(),
            )
        ).scalar_one()
    )


def _unread_platform_for_staff(db: Session, chat: Chat) -> int:
    lr = chat.dealer_last_read_message_id or 0
    return int(
        db.execute(
            select(func.count())
            .select_from(ChatMessage)
            .where(
                ChatMessage.chat_id == chat.id,
                ChatMessage.sender_user_id == chat.user_id,
                ChatMessage.id > lr,
                _chat_message_not_deleted(),
            )
        ).scalar_one()
    )


def _unread_guest_for_staff(db: Session, chat: Chat) -> int:
    """Unread = guest user texts (not AI assistant / system)."""
    lr = chat.dealer_last_read_message_id or 0
    return int(
        db.execute(
            select(func.count())
            .select_from(ChatMessage)
            .where(
                ChatMessage.chat_id == chat.id,
                ChatMessage.sender_user_id.is_(None),
                ChatMessage.message_type.notin_(("system", "assistant")),
                ChatMessage.id > lr,
                _chat_message_not_deleted(),
            )
        ).scalar_one()
    )


def _unread_guest_for_guest(db: Session, chat: Chat) -> int:
    """Unread = staff replies or AI assistant messages."""
    lr = chat.user_last_read_message_id or 0
    return int(
        db.execute(
            select(func.count())
            .select_from(ChatMessage)
            .where(
                ChatMessage.chat_id == chat.id,
                ChatMessage.message_type != "system",
                ChatMessage.id > lr,
                _chat_message_not_deleted(),
                (
                    (ChatMessage.sender_user_id.is_not(None))
                    | (ChatMessage.message_type == "assistant")
                ),
            )
        ).scalar_one()
    )


def _guest_chat_has_staff_reply(db: Session, chat_id: int) -> bool:
    """True when a human staff member already replied — AI should step aside."""
    return (
        db.execute(
            select(func.count())
            .select_from(ChatMessage)
            .where(
                ChatMessage.chat_id == chat_id,
                ChatMessage.sender_user_id.is_not(None),
                _chat_message_not_deleted(),
            )
        ).scalar_one()
        > 0
    )


def _platform_chat_messages_url(chat_id: int) -> str:
    return f"{_public_web_origin()}/messages?chat={chat_id}"


def _ensure_guest_chat(db: Session, guest_token: str | None) -> tuple[Chat, str, bool]:
    """Return (chat, token, created). Creates a new guest chat when token is missing/unknown."""
    token = (guest_token or "").strip()
    if token:
        existing = db.execute(
            select(Chat).where(Chat.chat_type == "guest", Chat.guest_token == token)
        ).scalar_one_or_none()
        if existing:
            return existing, token, False

    token = secrets.token_urlsafe(32)
    chat = Chat(
        chat_type="guest",
        user_id=None,
        guest_token=token,
        request_id=None,
        dealer_user_id=None,
        status="open",
    )
    db.add(chat)
    db.flush()
    return chat, token, True


def _get_guest_chat_or_404(db: Session, guest_token: str) -> Chat:
    token = (guest_token or "").strip()
    if not token:
        raise HTTPException(status_code=404, detail="Chat not found")
    chat = db.execute(
        select(Chat).where(Chat.chat_type == "guest", Chat.guest_token == token)
    ).scalar_one_or_none()
    if not chat:
        raise HTTPException(status_code=404, detail="Chat not found")
    return chat


def _user_peer_chat_label(user: User | None) -> str:
    if not user:
        return "Участник"
    role_code = user.role.code if user.role else ""
    if role_code == "dealer":
        co = (user.company_name or "").strip()
        dn = (user.display_name or "").strip()
        fn = (user.full_name or "").strip()
        if co:
            tail = dn or fn
            return f"{co} · {tail}" if tail else co
        return dn or fn or user.email
    dn = (user.display_name or "").strip()
    fn = (user.full_name or "").strip()
    return dn or fn or user.email


def _client_person_name(user: User | None) -> str:
    """ФИО клиента для заголовка чата у staff (сначала full_name)."""
    if not user:
        return "Клиент"
    fn = (user.full_name or "").strip()
    if fn:
        return fn
    dn = (user.display_name or "").strip()
    return dn or (user.email or "").strip() or "Клиент"


def _chat_attachment_message_type(original_name: str) -> str:
    lower = (original_name or "").lower()
    for ext in (".jpg", ".jpeg", ".png", ".webp", ".gif", ".heic"):
        if lower.endswith(ext):
            return "image"
    return "file"


def _chat_message_not_deleted():
    return ChatMessage.deleted_at.is_(None)


def _chat_message_quote_preview(msg: ChatMessage) -> str:
    if msg.deleted_at is not None:
        return "Сообщение удалено"
    text = (msg.text or "").strip()
    if text:
        return text[:180] + ("…" if len(text) > 180 else "")
    if msg.attachment_original_name:
        return f"📎 {msg.attachment_original_name}"
    return "Сообщение"


def _chat_message_out(msg: ChatMessage) -> ChatMessageOut:
    return ChatMessageOut(
        id=msg.id,
        chat_id=msg.chat_id,
        sender_user_id=msg.sender_user_id,
        message_type=msg.message_type,
        text=msg.text,
        attachment_url=msg.attachment_url,
        attachment_original_name=msg.attachment_original_name,
        reply_to_message_id=msg.reply_to_message_id,
        reply_quote_text=msg.reply_quote_text,
        is_deleted=msg.deleted_at is not None,
        created_at=msg.created_at,
    )


def _resolve_reply_target(
    db: Session, chat_id: int, reply_to_message_id: int | None
) -> tuple[int | None, str | None]:
    if reply_to_message_id is None:
        return None, None
    parent = db.execute(
        select(ChatMessage).where(
            ChatMessage.id == int(reply_to_message_id),
            ChatMessage.chat_id == chat_id,
            _chat_message_not_deleted(),
        )
    ).scalar_one_or_none()
    if not parent:
        raise HTTPException(status_code=400, detail="Сообщение для ответа не найдено")
    return parent.id, _chat_message_quote_preview(parent)


def _refresh_chat_last_message_at(db: Session, chat: Chat) -> None:
    last = (
        db.execute(
            select(ChatMessage)
            .where(ChatMessage.chat_id == chat.id, _chat_message_not_deleted())
            .order_by(ChatMessage.id.desc())
            .limit(1)
        )
        .scalars()
        .first()
    )
    chat.last_message_at = last.created_at if last else chat.created_at


def _unread_for_chat(
    db: Session, chat_id: int, peer_sender_id: int, last_read_message_id: int | None
) -> int:
    lr = last_read_message_id or 0
    return int(
        db.execute(
            select(func.count())
            .select_from(ChatMessage)
            .where(
                ChatMessage.chat_id == chat_id,
                ChatMessage.sender_user_id == peer_sender_id,
                ChatMessage.id > lr,
                _chat_message_not_deleted(),
            )
        ).scalar_one()
    )


def _build_chat_list_items(
    db: Session, chats: list[Chat], current_user: User, *, is_staff: bool
) -> list[ChatListItemOut]:
    if not chats:
        return []

    chat_ids = [c.id for c in chats]
    req_ids = list({c.request_id for c in chats if c.request_id is not None})
    req_map: dict[int, CalculationRequest] = {}
    if req_ids:
        reqs = db.execute(select(CalculationRequest).where(CalculationRequest.id.in_(req_ids))).scalars().all()
        req_map = {r.id: r for r in reqs}

    car_ids = [r.car_id for r in req_map.values() if r.car_id is not None]
    car_map: dict[int, Car] = {}
    if car_ids:
        for car in (
            db.execute(
                select(Car)
                .where(Car.id.in_(car_ids))
                .options(joinedload(Car.brand), joinedload(Car.model))
            )
            .unique()
            .scalars()
            .all()
        ):
            car_map[car.id] = car

    msgs = (
        db.execute(
            select(ChatMessage)
            .where(ChatMessage.chat_id.in_(chat_ids), _chat_message_not_deleted())
            .order_by(ChatMessage.chat_id.asc(), ChatMessage.id.desc())
        )
        .scalars()
        .all()
    )
    last_by_chat: dict[int, ChatMessage] = {}
    for m in msgs:
        if m.chat_id not in last_by_chat:
            last_by_chat[m.chat_id] = m

    user_ids: set[int] = set()
    for c in chats:
        if c.user_id is not None:
            user_ids.add(c.user_id)
        if c.dealer_user_id is not None:
            user_ids.add(c.dealer_user_id)
    user_map = {
        u.id: u
        for u in db.execute(
            select(User).where(User.id.in_(user_ids)).options(joinedload(User.role))
        )
        .unique()
        .scalars()
        .all()
    } if user_ids else {}

    chats_sorted = sorted(
        chats,
        key=lambda ch: (ch.last_message_at or ch.created_at, ch.id),
        reverse=True,
    )

    out: list[ChatListItemOut] = []
    for chat in chats_sorted:
        if chat.chat_type == "guest":
            title = "Гостевой чат"
            if is_staff:
                peer_display = f"Гость · #{chat.id}"
                peer_role = "guest"
                unread = _unread_guest_for_staff(db, chat)
            else:
                continue
        elif chat.chat_type == "platform":
            if is_staff:
                uc = user_map.get(chat.user_id) if chat.user_id is not None else None
                title = _client_person_name(uc)
                if uc:
                    peer_display = (uc.email or "").strip() or _client_person_name(uc)
                else:
                    peer_display = "Клиент"
                peer_role = "client"
                unread = _unread_platform_for_staff(db, chat)
            elif current_user.id == chat.user_id:
                title = "Чат с Avtovozom"
                peer_display = "Avtovozom"
                peer_role = "platform"
                unread = _unread_platform_for_client(db, chat)
            else:
                continue
        elif is_staff:
            req = req_map.get(chat.request_id)
            car_title = "Заявка"
            if req and req.car_id in car_map:
                car = car_map[req.car_id]
                if car.brand is not None and car.model is not None:
                    car_title = f"{car.brand.name} {car.model.name}"
            title = f"{car_title} · №{chat.request_id}"
            uc = user_map.get(chat.user_id)
            ud = user_map.get(chat.dealer_user_id)
            peer_display = f"{_user_peer_chat_label(uc)} · {_user_peer_chat_label(ud)}"
            peer_role = "staff"
            unread = 0
        elif current_user.id == chat.user_id:
            req = req_map.get(chat.request_id)
            car_title = "Заявка"
            if req and req.car_id in car_map:
                car = car_map[req.car_id]
                if car.brand is not None and car.model is not None:
                    car_title = f"{car.brand.name} {car.model.name}"
            title = f"{car_title} · №{chat.request_id}"
            peer = user_map.get(chat.dealer_user_id)
            peer_display = _user_peer_chat_label(peer) if peer else "Дилер"
            peer_role = "dealer"
            unread = _unread_for_chat(
                db, chat.id, chat.dealer_user_id, chat.user_last_read_message_id
            )
        else:
            req = req_map.get(chat.request_id)
            car_title = "Заявка"
            if req and req.car_id in car_map:
                car = car_map[req.car_id]
                if car.brand is not None and car.model is not None:
                    car_title = f"{car.brand.name} {car.model.name}"
            title = f"{car_title} · №{chat.request_id}"
            peer = user_map.get(chat.user_id)
            peer_display = _user_peer_chat_label(peer) if peer else "Клиент"
            peer_role = "client"
            unread = _unread_for_chat(
                db, chat.id, chat.user_id, chat.dealer_last_read_message_id
            )

        last_msg = last_by_chat.get(chat.id)
        preview: str | None = None
        if last_msg:
            chunks: list[str] = []
            if (last_msg.text or "").strip():
                t = last_msg.text.strip()
                chunks.append(t[:180] + ("…" if len(t) > 180 else ""))
            if getattr(last_msg, "attachment_url", None):
                label = last_msg.attachment_original_name or "вложение"
                chunks.append(f"📎 {label}")
            if chunks:
                preview = " ".join(chunks)[:220]

        out.append(
            ChatListItemOut(
                id=chat.id,
                chat_type=chat.chat_type or "dealer",
                request_id=chat.request_id,
                user_id=chat.user_id,
                dealer_user_id=chat.dealer_user_id,
                status=chat.status,
                created_at=chat.created_at,
                title=title,
                peer_role=peer_role,
                peer_display=peer_display,
                last_message_text=preview,
                last_message_at=last_msg.created_at if last_msg else None,
                unread_count=unread,
            )
        )
    return out


@app.get("/chats/my", response_model=list[ChatListItemOut])
def my_chats(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    is_staff = _user_is_staff(current_user)
    if is_staff:
        q = select(Chat).where(Chat.chat_type.in_(("platform", "guest")))
    else:
        _ensure_platform_chat(db, current_user.id)
        db.commit()
        q = select(Chat).where(
            Chat.chat_type == "platform",
            Chat.user_id == current_user.id,
        )
    chats = list(db.execute(q).scalars().all())
    from .garage import enrich_chat_priority
    return enrich_chat_priority(db, _build_chat_list_items(db, chats, current_user, is_staff=is_staff))


@app.delete("/chats/{chat_id}")
def delete_chat(
    chat_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "moderator")),
):
    """Удаление гостевого чата (сообщения + вложения). Только staff."""
    chat = db.execute(select(Chat).where(Chat.id == chat_id)).scalar_one_or_none()
    if not chat:
        raise HTTPException(status_code=404, detail="Chat not found")
    if chat.chat_type != "guest":
        raise HTTPException(
            status_code=400,
            detail="Удалять можно только гостевые чаты",
        )
    db.execute(delete(ChatMessage).where(ChatMessage.chat_id == chat.id))
    db.delete(chat)
    db.commit()
    delete_chat_attachment_dir(chat_id)
    return {"ok": True, "id": chat_id}


@app.post("/public/guest-chats/messages", response_model=GuestChatSessionOut)
def public_guest_chat_send(
    payload: GuestChatSendIn,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    text_clean = (payload.text or "").strip()
    if not text_clean:
        raise HTTPException(status_code=400, detail="Добавьте текст")
    if len(text_clean) > 4000:
        raise HTTPException(status_code=400, detail="Сообщение слишком длинное")
    assert_public_intake_open(db)

    chat, token, created = _ensure_guest_chat(db, payload.guest_token)
    reply_id, reply_quote = _resolve_reply_target(db, chat.id, payload.reply_to_message_id)
    msg = ChatMessage(
        chat_id=chat.id,
        sender_user_id=None,
        message_type="text",
        text=text_clean,
        reply_to_message_id=reply_id,
        reply_quote_text=reply_quote,
    )
    db.add(msg)
    db.flush()
    db.refresh(msg)
    chat.last_message_at = msg.created_at
    chat.user_last_read_message_id = msg.id
    db.commit()
    db.refresh(msg)

    url = _platform_chat_messages_url(chat.id)
    if created:
        notify_guest_chat_started(
            chat_id=chat.id,
            message_text=text_clean,
            messages_url=url,
        )
    else:
        notify_guest_chat_message(
            chat_id=chat.id,
            message_text=text_clean,
            messages_url=url,
        )

    # AI consultant (n8n) until a human staff member replies in this thread.
    if guest_chat_ai_webhook_configured() and not _guest_chat_has_staff_reply(db, chat.id):
        background_tasks.add_task(
            trigger_guest_chat_ai,
            {
                "guest_token": token,
                "chat_id": chat.id,
                "message_id": msg.id,
                "text": text_clean,
                "created": created,
            },
        )

    return GuestChatSessionOut(
        guest_token=token,
        chat_id=chat.id,
        message=_chat_message_out(msg),
    )


@app.get("/public/guest-chats/{guest_token}/messages", response_model=list[ChatMessageOut])
def public_guest_chat_messages(
    guest_token: str,
    limit: int = 80,
    offset: int = 0,
    db: Session = Depends(get_db),
):
    chat = _get_guest_chat_or_404(db, guest_token)
    messages = (
        db.execute(
            select(ChatMessage)
            .where(ChatMessage.chat_id == chat.id, _chat_message_not_deleted())
            .order_by(ChatMessage.id.desc())
            .offset(offset)
            .limit(min(limit, 200))
        )
        .scalars()
        .all()
    )
    latest_id = (
        db.execute(
            select(func.max(ChatMessage.id)).where(
                ChatMessage.chat_id == chat.id, _chat_message_not_deleted()
            )
        ).scalar_one_or_none()
    )
    if latest_id:
        prev = chat.user_last_read_message_id or 0
        if latest_id > prev:
            chat.user_last_read_message_id = latest_id
            db.commit()
    return [_chat_message_out(m) for m in reversed(messages)]


@app.get("/public/guest-chats/{guest_token}", response_model=ChatListItemOut)
def public_guest_chat_meta(
    guest_token: str,
    db: Session = Depends(get_db),
):
    chat = _get_guest_chat_or_404(db, guest_token)
    last_msg = (
        db.execute(
            select(ChatMessage)
            .where(ChatMessage.chat_id == chat.id, _chat_message_not_deleted())
            .order_by(ChatMessage.id.desc())
            .limit(1)
        )
        .scalars()
        .first()
    )
    preview = None
    if last_msg:
        if last_msg.message_type == "system":
            preview = (last_msg.text or "")[:160] or "Системное сообщение"
        elif last_msg.attachment_url and not (last_msg.text or "").strip():
            preview = last_msg.attachment_original_name or "Вложение"
        else:
            preview = (last_msg.text or "")[:160] or None
    return ChatListItemOut(
        id=chat.id,
        chat_type=chat.chat_type,
        request_id=None,
        user_id=None,
        dealer_user_id=None,
        status=chat.status,
        created_at=chat.created_at,
        title="Чат с Avtovozom",
        peer_role="platform",
        peer_display="Avtovozom",
        last_message_text=preview,
        last_message_at=last_msg.created_at if last_msg else chat.last_message_at,
        unread_count=_unread_guest_for_guest(db, chat),
    )


@app.get("/chats/{chat_id}/messages", response_model=list[ChatMessageOut])
def chat_messages(
    chat_id: int,
    limit: int = 50,
    offset: int = 0,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    chat = db.execute(select(Chat).where(Chat.id == chat_id)).scalar_one_or_none()
    if not chat:
        raise HTTPException(status_code=404, detail="Chat not found")

    is_staff = _user_is_staff(current_user)
    if not _chat_user_can_access(chat, current_user, is_staff=is_staff):
        raise HTTPException(status_code=403, detail="Forbidden")

    messages = (
        db.execute(
            select(ChatMessage)
            .where(ChatMessage.chat_id == chat_id, _chat_message_not_deleted())
            .order_by(ChatMessage.id.desc())
            .offset(offset)
            .limit(limit)
        )
        .scalars()
        .all()
    )
    latest_id = (
        db.execute(
            select(func.max(ChatMessage.id)).where(
                ChatMessage.chat_id == chat_id, _chat_message_not_deleted()
            )
        ).scalar_one_or_none()
    )
    if latest_id:
        if chat.chat_type == "platform":
            if is_staff:
                prev = chat.dealer_last_read_message_id or 0
                if latest_id > prev:
                    chat.dealer_last_read_message_id = latest_id
            elif current_user.id == chat.user_id:
                prev = chat.user_last_read_message_id or 0
                if latest_id > prev:
                    chat.user_last_read_message_id = latest_id
        elif chat.chat_type == "guest":
            if is_staff:
                prev = chat.dealer_last_read_message_id or 0
                if latest_id > prev:
                    chat.dealer_last_read_message_id = latest_id
        elif not is_staff:
            if current_user.id == chat.user_id:
                prev = chat.user_last_read_message_id or 0
                if latest_id > prev:
                    chat.user_last_read_message_id = latest_id
            elif chat.dealer_user_id is not None and current_user.id == chat.dealer_user_id:
                prev = chat.dealer_last_read_message_id or 0
                if latest_id > prev:
                    chat.dealer_last_read_message_id = latest_id
        db.commit()

    # вернуть в хронологическом порядке
    return [_chat_message_out(m) for m in reversed(messages)]


@app.post("/chats/{chat_id}/messages", response_model=ChatMessageOut)
async def send_chat_message(
    chat_id: int,
    background_tasks: BackgroundTasks,
    text: str = Form(""),
    file: UploadFile | None = File(None),
    reply_to_message_id: int | None = Form(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    chat = db.execute(select(Chat).where(Chat.id == chat_id)).scalar_one_or_none()
    if not chat:
        raise HTTPException(status_code=404, detail="Chat not found")

    is_staff = _user_is_staff(current_user)
    if not _chat_user_can_access(chat, current_user, is_staff=is_staff):
        raise HTTPException(status_code=403, detail="Forbidden")

    text_clean = (text or "").strip()
    att_url: str | None = None
    att_name: str | None = None
    msg_type = "text"

    if file is not None and (file.filename or "").strip():
        raw = await file.read()
        if len(raw) > 15 * 1024 * 1024:
            raise HTTPException(status_code=400, detail="Файл слишком большой (максимум 15 МБ).")
        try:
            att_url, att_name = save_chat_attachment(chat_id, raw, file.filename or "file")
        except ValueError as e:
            raise HTTPException(status_code=400, detail=str(e)) from e
        msg_type = _chat_attachment_message_type(att_name or "")

    if not text_clean and not att_url:
        raise HTTPException(status_code=400, detail="Добавьте текст или вложение")

    reply_id, reply_quote = _resolve_reply_target(db, chat_id, reply_to_message_id)
    msg = ChatMessage(
        chat_id=chat_id,
        sender_user_id=current_user.id,
        message_type=msg_type,
        text=text_clean or None,
        attachment_url=att_url,
        attachment_original_name=att_name,
        reply_to_message_id=reply_id,
        reply_quote_text=reply_quote,
    )
    db.add(msg)
    db.flush()
    db.refresh(msg)
    chat.last_message_at = msg.created_at
    if chat.chat_type == "platform":
        if is_staff:
            chat.dealer_last_read_message_id = msg.id
        elif current_user.id == chat.user_id:
            chat.user_last_read_message_id = msg.id
    elif chat.chat_type == "guest":
        if is_staff:
            chat.dealer_last_read_message_id = msg.id
    elif current_user.id == chat.user_id:
        chat.user_last_read_message_id = msg.id
    elif chat.dealer_user_id is not None and current_user.id == chat.dealer_user_id:
        chat.dealer_last_read_message_id = msg.id
    db.commit()
    db.refresh(msg)

    if chat.chat_type == "platform" and current_user.id == chat.user_id:
        client = (
            db.execute(select(User).where(User.id == chat.user_id))
            .scalar_one_or_none()
        )
        client_name = _user_peer_chat_label(client)
        client_contact = ""
        if client:
            phone = (client.phone or "").strip()
            client_contact = phone or client.email
        notify_platform_chat_message(
            chat_id=chat.id,
            client_name=client_name,
            client_contact=client_contact,
            message_text=text_clean or None,
            attachment_name=att_name,
            messages_url=_platform_chat_messages_url(chat.id),
        )

    recipient_id = chat_message_recipient_user_id(chat, current_user.id)
    if recipient_id:
        preview = text_clean or (att_name or "Вложение")
        background_tasks.add_task(
            notify_chat_message, db.get_bind(), recipient_user_id=recipient_id, chat_id=chat.id
        )
        if chat.user_id is not None and recipient_id == chat.user_id:
            schedule_chat_email_notification(
                db,
                user_id=recipient_id,
                chat_id=chat.id,
                message_id=msg.id,
                preview=preview,
            )
            db.commit()

    return _chat_message_out(msg)


@app.delete("/chats/{chat_id}/messages/{message_id}", response_model=ChatMessageOut)
def delete_chat_message(
    chat_id: int,
    message_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "moderator")),
):
    """Soft-delete a message. Staff only."""
    chat = db.execute(select(Chat).where(Chat.id == chat_id)).scalar_one_or_none()
    if not chat:
        raise HTTPException(status_code=404, detail="Chat not found")
    msg = db.execute(
        select(ChatMessage).where(
            ChatMessage.id == message_id,
            ChatMessage.chat_id == chat_id,
            _chat_message_not_deleted(),
        )
    ).scalar_one_or_none()
    if not msg:
        raise HTTPException(status_code=404, detail="Message not found")

    msg.deleted_at = datetime.utcnow()
    msg.text = None
    msg.attachment_url = None
    msg.attachment_original_name = None
    _refresh_chat_last_message_at(db, chat)
    db.commit()
    db.refresh(msg)
    return _chat_message_out(msg)


@app.get("/admin/model-whitelist")
def get_whitelist(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin", "moderator")),
):
    models = db.execute(
        select(CarModel, CarBrand, ModelWhitelist)
        .join(CarBrand, CarModel.brand_id == CarBrand.id)
        .outerjoin(ModelWhitelist, ModelWhitelist.model_id == CarModel.id)
        .order_by(CarBrand.name, CarModel.name)
    ).all()

    return [
        {
            "model_id": model.id,
            "brand": brand.name,
            "model": model.name,
            "enabled": whitelist.enabled if whitelist else False,
            "che168_url": model.che168_url,
        }
        for model, brand, whitelist in models
    ]


@app.put("/admin/car-models/{model_id}/catalog")
def update_car_model_catalog_url(
    model_id: int,
    payload: CarModelCatalogIn,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin", "moderator")),
):
    row = db.execute(select(CarModel).where(CarModel.id == model_id)).scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=404, detail="Model not found")
    u = (payload.che168_url or "").strip()
    row.che168_url = u or None
    db.commit()
    db.refresh(row)
    return {"model_id": row.id, "che168_url": row.che168_url}


@app.put("/admin/model-whitelist")
def update_whitelist(
    items: list[ModelWhitelistItem],
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin", "moderator")),
):
    for item in items:
        row = db.execute(
            select(ModelWhitelist).where(ModelWhitelist.model_id == item.model_id)
        ).scalar_one_or_none()
        if row:
            row.enabled = item.enabled
        else:
            db.add(ModelWhitelist(model_id=item.model_id, enabled=item.enabled))
    db.commit()
    return {"status": "ok"}


def _run_parser_job_background(job_id: int) -> None:
    """Выполняет job после ответа HTTP, чтобы UI не ждал Playwright."""
    db = SessionLocal()
    try:
        job = db.execute(select(ParseJob).where(ParseJob.id == job_id)).scalar_one_or_none()
        if not job or job.status != "queued":
            return
        if job.cancel_requested:
            job.status = "cancelled"
            job.finished_at = datetime.utcnow()
            job.message = "Остановлено до начала выполнения."
            db.commit()
            return
        run_parser_job(db, job)
    except Exception as e:
        row = db.execute(select(ParseJob).where(ParseJob.id == job_id)).scalar_one_or_none()
        if row and row.status == "running" and row.finished_at is None:
            row.status = "failed"
            row.message = str(e)[:500]
            row.finished_at = datetime.utcnow()
            db.commit()
    finally:
        db.close()


@app.post("/admin/parser/run", response_model=ParseJobOut)
def run_parser_manually(
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin", "moderator")),
):
    job = ParseJob(type="manual", status="queued")
    db.add(job)
    db.commit()
    db.refresh(job)
    background_tasks.add_task(_run_parser_job_background, job.id)
    return job


@app.post("/admin/parser/import-listing", response_model=ParseJobOut)
def import_che168_listing(
    payload: ParserImportListingIn,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin", "moderator")),
):
    """Сохраняет ссылку на модель, включает whitelist и ставит в очередь разбор одной карточки."""
    raw = (payload.che168_url or "").strip()
    if not raw:
        raise HTTPException(status_code=400, detail="Укажите ссылку на объявление.")
    normalized = normalize_import_detail_url(raw)
    if not normalized:
        raise HTTPException(
            status_code=400,
            detail=(
                "Некорректная ссылка. Нужна карточка: che168 (…/dealer/…, i.che168.com/car/… "
                "или m.che168.com/cardetail?infoid=…), "
                "global.che168.com/detail/… или www.dongchedi.com/usedcar/…"
            ),
        )
    detected = marketplace_from_detail_url(normalized)
    if payload.marketplace != detected:
        raise HTTPException(
            status_code=400,
            detail="Ссылка не соответствует выбранной площадке. Измените площадку или вставьте URL этой же площадки.",
        )
    exists = db.execute(select(CarModel).where(CarModel.id == payload.model_id)).scalar_one_or_none()
    if not exists:
        raise HTTPException(status_code=404, detail="Модель не найдена.")
    generation_id = payload.generation_id
    if generation_id is not None:
        gen = db.execute(
            select(CarGeneration).where(CarGeneration.id == generation_id)
        ).scalar_one_or_none()
        if not gen or gen.model_id != payload.model_id:
            raise HTTPException(
                status_code=400,
                detail="generation_id не принадлежит выбранной модели.",
            )
    job = ParseJob(
        type="import_one",
        status="queued",
        import_model_id=payload.model_id,
        import_detail_url=normalized[:2048],
        import_generation_id=generation_id,
    )
    db.add(job)
    db.commit()
    db.refresh(job)
    background_tasks.add_task(_run_parser_job_background, job.id)
    return job


def _import_plan_item_out(item: ImportPlanItem) -> dict:
    return {
        "id": item.client_key or str(item.id),
        "marketplace": item.marketplace or "che168",
        "brand_id": str(item.brand_id) if item.brand_id is not None else "",
        "brand_name": item.brand_name or "",
        "model_id": str(item.model_id) if item.model_id is not None else "",
        "model_name": item.model_name or "",
        "generation_id": str(item.generation_id) if item.generation_id is not None else "",
        "generation_name": item.generation_name or "",
        "url": item.url or "",
        "status": item.status or "pending",
        "attempts": int(item.attempts or 0),
        "message": item.message or "",
        "job_id": item.parse_job_id,
    }


def _import_plan_out(plan: ImportPlan) -> ImportPlanOut:
    rows = [
        _import_plan_item_out(i)
        for i in sorted(plan.items, key=lambda x: (x.sort_order, x.id))
    ]
    if not rows:
        rows = [
            {
                "id": str(uuid.uuid4()),
                "marketplace": "che168",
                "brand_id": "",
                "brand_name": "",
                "model_id": "",
                "model_name": "",
                "generation_id": "",
                "generation_name": "",
                "url": "",
                "status": "pending",
                "attempts": 0,
                "message": "",
                "job_id": None,
            }
        ]
    running = plan.status in ("running", "stopping")
    return ImportPlanOut(
        status=plan.status,
        running=running,
        banner=plan.banner or "",
        error=plan.error or "",
        max_retries=IMPORT_PLAN_MAX_RETRIES,
        updated_at=plan.updated_at,
        rows=rows,
    )


@app.get("/admin/import-plan", response_model=ImportPlanOut)
def get_import_plan(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin", "moderator")),
):
    return _import_plan_out(ensure_import_plan(db))


@app.get("/admin/search-profiles")
def admin_list_search_profiles(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin", "moderator")),
):
    from .models import SearchProfile

    rows = db.execute(select(SearchProfile).order_by(SearchProfile.id)).scalars().all()
    return [
        {
            "id": p.id,
            "name": p.name,
            "enabled": p.enabled,
            "criteria": p.criteria or {},
            "brief": p.brief or "",
            "max_select": p.max_select,
            "updated_at": p.updated_at,
        }
        for p in rows
    ]


@app.patch("/admin/search-profiles/{profile_id}")
def admin_patch_search_profile(
    profile_id: int,
    payload: dict[str, Any],
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin", "moderator")),
):
    from .models import SearchProfile

    profile = db.get(SearchProfile, profile_id)
    if not profile:
        raise HTTPException(status_code=404, detail="search profile not found")

    if "name" in payload and payload["name"] is not None:
        profile.name = str(payload["name"])[:128]
    if "enabled" in payload and payload["enabled"] is not None:
        profile.enabled = bool(payload["enabled"])
    if "brief" in payload and payload["brief"] is not None:
        profile.brief = str(payload["brief"])
    if "max_select" in payload and payload["max_select"] is not None:
        ms = int(payload["max_select"])
        if ms < 1 or ms > 100:
            raise HTTPException(status_code=400, detail="max_select must be 1..100")
        profile.max_select = ms

    criteria = dict(profile.criteria or {})
    if "criteria" in payload and isinstance(payload["criteria"], dict):
        criteria.update(payload["criteria"])
    if "series_urls" in payload:
        from .agent_api import series_url_entries_from_payload

        try:
            criteria["series_urls"] = series_url_entries_from_payload(payload["series_urls"])
        except ValueError as e:
            raise HTTPException(status_code=400, detail=str(e)) from e
    for key in (
        "mileage_max",
        "reg_age_years_min",
        "reg_age_years_max",
        "price_band",
        "year_min",
        "year_max",
        "marketplaces",
        "require_year_price",
    ):
        if key in payload:
            criteria[key] = payload[key]
    profile.criteria = criteria
    profile.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(profile)
    return {
        "id": profile.id,
        "name": profile.name,
        "enabled": profile.enabled,
        "criteria": profile.criteria or {},
        "brief": profile.brief or "",
        "max_select": profile.max_select,
        "updated_at": profile.updated_at,
    }


@app.get("/admin/import-candidates")
def admin_list_import_candidates(
    profile_id: int | None = None,
    status: str | None = None,
    limit: int = Query(100, ge=1, le=500),
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin", "moderator")),
):
    from .models import ImportCandidate, SearchProfile

    q = select(ImportCandidate).order_by(
        ImportCandidate.score.desc().nullslast(),
        ImportCandidate.id.desc(),
    )
    if profile_id is not None:
        q = q.where(ImportCandidate.profile_id == profile_id)
    else:
        default = db.execute(
            select(SearchProfile).where(SearchProfile.enabled.is_(True)).order_by(SearchProfile.id)
        ).scalars().first()
        if default:
            q = q.where(ImportCandidate.profile_id == default.id)
    if status:
        q = q.where(ImportCandidate.status == status)
    q = q.limit(limit)
    rows = db.execute(q).scalars().all()
    return [
        {
            "id": c.id,
            "profile_id": c.profile_id,
            "url": c.url,
            "listing_id": c.listing_id,
            "marketplace": c.marketplace,
            "brand_name": c.brand_name,
            "model_name": c.model_name,
            "year": c.year,
            "price_cny": c.price_cny,
            "mileage_km": c.mileage_km,
            "horsepower": getattr(c, "horsepower", None),
            "registration_date": getattr(c, "registration_date", None),
            "title": c.title,
            "score": c.score,
            "reasons": c.reasons or [],
            "status": c.status,
            "filter_reasons": c.filter_reasons or [],
            "selected_at": c.selected_at,
            "created_at": c.created_at,
        }
        for c in rows
    ]


@app.put("/admin/import-plan", response_model=ImportPlanOut)
def put_import_plan(
    payload: ImportPlanPutIn,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin", "moderator")),
):
    plan = ensure_import_plan(db)
    if plan.status in ("running", "stopping"):
        raise HTTPException(
            status_code=409,
            detail="Нельзя менять план во время обхода. Сначала остановите.",
        )
    db.execute(delete(ImportPlanItem).where(ImportPlanItem.plan_id == plan.id))
    rows_in = payload.rows or []
    if not rows_in:
        rows_in = [ImportPlanItemIn()]
    for idx, row in enumerate(rows_in):
        client_key = (row.id or "").strip() or str(uuid.uuid4())
        st = (row.status or "pending").strip() or "pending"
        if st in ("running", "queued"):
            st = "pending"
        db.add(
            ImportPlanItem(
                plan_id=plan.id,
                client_key=client_key[:64],
                sort_order=idx,
                marketplace=row.marketplace or "che168",
                brand_id=row.brand_id,
                brand_name=(row.brand_name or "")[:128],
                model_id=row.model_id,
                model_name=(row.model_name or "")[:128],
                generation_id=row.generation_id,
                generation_name=(row.generation_name or "")[:128],
                url=(row.url or "").strip()[:2048],
                status=st[:32],
                attempts=max(0, int(row.attempts or 0)),
                message=(row.message or "")[:512],
                parse_job_id=row.job_id,
            )
        )
    plan.error = ""
    if not plan.banner or plan.status == "idle":
        # Не затираем итог прошлого обхода без нужды — только если пусто
        pass
    plan.updated_at = datetime.utcnow()
    db.commit()
    return _import_plan_out(ensure_import_plan(db))


@app.post("/admin/import-plan/start", response_model=ImportPlanOut)
def start_import_plan_endpoint(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin", "moderator")),
):
    plan = ensure_import_plan(db)
    if plan.status in ("running", "stopping"):
        return _import_plan_out(plan)
    return _import_plan_out(start_import_plan(db))


@app.post("/admin/import-plan/stop", response_model=ImportPlanOut)
def stop_import_plan_endpoint(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin", "moderator")),
):
    return _import_plan_out(request_stop_import_plan(db))


@app.get("/admin/parser/jobs", response_model=list[ParseJobOut])
def parser_jobs(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin", "moderator")),
):
    jobs = db.execute(select(ParseJob).order_by(ParseJob.id.desc()).limit(40)).scalars().all()
    return jobs


@app.get("/admin/parser/latest", response_model=ParseJobOut)
def parser_latest(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin", "moderator")),
):
    latest = db.execute(select(ParseJob).order_by(ParseJob.id.desc()).limit(1)).scalar_one_or_none()
    if not latest:
        raise HTTPException(status_code=404, detail="No parser jobs yet")
    return latest


@app.get("/admin/parser/jobs/{job_id}", response_model=ParseJobOut)
def parser_job_by_id(
    job_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin", "moderator")),
):
    job = db.execute(select(ParseJob).where(ParseJob.id == job_id)).scalar_one_or_none()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    return job


@app.post("/admin/parser/jobs/{job_id}/cancel", response_model=ParseJobOut)
def cancel_parser_job(
    job_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin", "moderator")),
):
    job = db.execute(select(ParseJob).where(ParseJob.id == job_id)).scalar_one_or_none()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    if job.status not in ("queued", "running"):
        raise HTTPException(status_code=400, detail="Задача уже завершена и не может быть остановлена.")
    if job.status == "queued":
        job.status = "cancelled"
        job.cancel_requested = True
        job.finished_at = datetime.utcnow()
        job.message = "Остановлено пользователем (задача ещё не стартовала)."
        db.commit()
        db.refresh(job)
        request_cancel(job_id)
        return job
    job.cancel_requested = True
    request_cancel(job_id)
    base = (job.message or "").strip()
    if base and "Остановка" not in base:
        job.message = f"{base} · Остановка…"[:500]
    elif not base:
        job.message = "Остановка…"
    db.commit()
    db.refresh(job)
    return job

# Customer garage uses the same account and existing platform chat.
from .garage import create_garage_router, GarageBodyLimit
app.add_middleware(GarageBodyLimit)
app.include_router(create_garage_router(get_current_user, require_roles("admin", "moderator"), _ensure_platform_chat))
