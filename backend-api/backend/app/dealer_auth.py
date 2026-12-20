
from datetime import datetime, timedelta
import os
import re

from fastapi import APIRouter, Depends, Header, HTTPException, Response, Cookie
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.app.database import get_db
from backend.app import models
from backend.app.dealer_models import DealerProfile, DealerSession, DealerSetting
from backend.app.security import hash_password, verify_password, new_session_token, hash_token


router = APIRouter(prefix="/api/v1", tags=["Dealer Authentication"])
COOKIE_NAME = "bb_session"
SESSION_HOURS = 8


class RegisterInput(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    business_name: str = Field(alias="businessName", min_length=2, max_length=150)
    owner_name: str = Field(alias="ownerName", min_length=2, max_length=100)
    phone: str = Field(min_length=10, max_length=20)
    email: EmailStr
    city: str = Field(min_length=2, max_length=100)
    gstin: str = Field(min_length=15, max_length=15)
    password: str = Field(min_length=10, max_length=128)

    @field_validator("password")
    @classmethod
    def password_fits_bcrypt(cls, value: str) -> str:
        if len(value.encode("utf-8")) > 72:
            raise ValueError("Password must be at most 72 UTF-8 bytes.")
        return value


class LoginInput(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)

    @field_validator("password")
    @classmethod
    def password_fits_bcrypt(cls, value: str) -> str:
        if len(value.encode("utf-8")) > 72:
            raise ValueError("Invalid credentials.")
        return value


def error(status: int, code: str, message: str):
    raise HTTPException(
        status_code=status,
        detail={"code": code, "message": message}
    )


def check_csrf(x_requested_with: str | None):
    if x_requested_with != "bulkbuy":
        error(403, "csrf_check_failed", "Request could not be verified.")


def dealer_json(user: models.User, profile: DealerProfile):
    return {
        "id": str(user.user_id),
        "businessName": profile.business_name,
        "ownerName": profile.owner_name,
        "phone": profile.phone,
        "email": user.email,
        "city": profile.city,
        "gstin": profile.gstin,
        "verified": profile.verified,
        "createdAt": profile.created_at.isoformat() if profile.created_at else None,
        "role": user.role,
    }


def create_session(db: Session, user: models.User, response: Response):
    token = new_session_token()
    expires = datetime.utcnow() + timedelta(hours=SESSION_HOURS)

    db.add(DealerSession(
        user_id=user.user_id,
        token_hash=hash_token(token),
        expires_at=expires,
    ))
    db.commit()

    environment = os.getenv("BULKBUY_ENV", "dev").lower()
    response.set_cookie(
        key=COOKIE_NAME,
        value=token,
        httponly=True,
        secure=environment in ("prod", "production", "staging"),
        samesite="lax",
        max_age=SESSION_HOURS * 3600,
        path="/",
    )


def current_dealer(
    bb_session: str | None = Cookie(default=None, alias=COOKIE_NAME),
    db: Session = Depends(get_db),
):
    if not bb_session:
        error(401, "unauthorized", "Please sign in.")

    session = db.scalar(
        select(DealerSession).where(
            DealerSession.token_hash == hash_token(bb_session)
        )
    )
    if session is None or session.expires_at <= datetime.utcnow():
        error(401, "session_expired", "Please sign in again.")

    user = db.get(models.User, session.user_id)
    profile = db.scalar(
        select(DealerProfile).where(DealerProfile.user_id == session.user_id)
    )
    if user is None or user.role != "dealer" or profile is None:
        error(401, "unauthorized", "Dealer account not found.")

    return user, profile


@router.get("/public/settings")
def public_settings(db: Session = Depends(get_db)):
    setting = db.get(DealerSetting, "dealer_registration_enabled")
    # Registration is enabled by default until an admin changes this setting.
    return {
        "registrationEnabled": setting.value == "true" if setting else True
    }


@router.post("/auth/register-dealer", status_code=201)
def register_dealer(
    body: RegisterInput,
    response: Response,
    x_requested_with: str | None = Header(default=None, alias="X-Requested-With"),
    db: Session = Depends(get_db),
):
    check_csrf(x_requested_with)

    email = str(body.email).strip().lower()
    gstin = body.gstin.strip().upper()

    if not re.fullmatch(r"[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]", gstin):
        error(422, "invalid_input", "Enter a valid GSTIN.")

    setting = db.get(DealerSetting, "dealer_registration_enabled")
    if setting is not None and setting.value != "true":
        error(403, "registration_disabled", "Dealer registration is currently closed.")

    if db.scalar(select(models.User).where(models.User.email == email)):
        error(409, "email_taken", "An account with this email already exists.")

    if db.scalar(select(DealerProfile).where(DealerProfile.gstin == gstin)):
        error(409, "gstin_taken", "This GSTIN is already registered.")

    user = models.User(
        name=body.owner_name.strip(),
        email=email,
        password_hash=hash_password(body.password),
        role="dealer",
    )
    db.add(user)
    db.flush()

    profile = DealerProfile(
        user_id=user.user_id,
        business_name=body.business_name.strip(),
        owner_name=body.owner_name.strip(),
        phone=body.phone.strip(),
        city=body.city.strip(),
        gstin=gstin,
        verified=False,
    )
    db.add(profile)
    db.commit()
    db.refresh(user)
    db.refresh(profile)

    create_session(db, user, response)
    return dealer_json(user, profile)


@router.post("/auth/login")
def login(
    body: LoginInput,
    response: Response,
    x_requested_with: str | None = Header(default=None, alias="X-Requested-With"),
    db: Session = Depends(get_db),
):
    check_csrf(x_requested_with)

    email = str(body.email).strip().lower()
    user = db.scalar(select(models.User).where(models.User.email == email))

    if user is None or user.role != "dealer" or not verify_password(body.password, user.password_hash):
        error(401, "invalid_credentials", "Email or password is incorrect.")

    profile = db.scalar(
        select(DealerProfile).where(DealerProfile.user_id == user.user_id)
    )
    if profile is None:
        error(401, "invalid_credentials", "Dealer profile not found.")

    create_session(db, user, response)
    return dealer_json(user, profile)


@router.get("/auth/me")
def get_me(dealer=Depends(current_dealer)):
    user, profile = dealer
    return dealer_json(user, profile)


@router.post("/auth/logout", status_code=204)
def logout(
    response: Response,
    x_requested_with: str | None = Header(default=None, alias="X-Requested-With"),
    bb_session: str | None = Cookie(default=None, alias=COOKIE_NAME),
    db: Session = Depends(get_db),
):
    check_csrf(x_requested_with)

    if bb_session:
        session = db.scalar(
            select(DealerSession).where(
                DealerSession.token_hash == hash_token(bb_session)
            )
        )
        if session:
            db.delete(session)
            db.commit()

    response.delete_cookie(COOKIE_NAME, path="/")
    response.status_code = 204
    return response
