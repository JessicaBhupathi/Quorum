from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import User
from app.security import (
    create_access_token,
    hash_password,
    verify_password,
)

router = APIRouter(prefix="/api/auth", tags=["Buyer Authentication"])


class RegisterInput(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    email: EmailStr
    password: str = Field(min_length=8, max_length=72)


class LoginInput(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=72)


def user_response(user: User):
    return {
        "id": user.user_id,
        "name": user.name,
        "email": user.email,
        "role": user.role,
    }


@router.post("/register", status_code=201)
def register_buyer(
    body: RegisterInput,
    db: Session = Depends(get_db),
):
    email = str(body.email).strip().lower()

    existing_user = db.scalar(
        select(User).where(User.email == email)
    )

    if existing_user:
        raise HTTPException(
            status_code=409,
            detail="An account with this email already exists.",
        )

    user = User(
        name=body.name.strip(),
        email=email,
        password_hash=hash_password(body.password),
        role="buyer",
    )

    db.add(user)
    db.commit()
    db.refresh(user)

    return {
        "message": "Registration successful. Please log in.",
        "user": user_response(user),
    }


@router.post("/login")
def login_buyer(
    body: LoginInput,
    db: Session = Depends(get_db),
):
    email = str(body.email).strip().lower()

    user = db.scalar(
        select(User).where(User.email == email)
    )

    if (
        user is None
        or user.role != "buyer"
        or not verify_password(body.password, user.password_hash)
    ):
        raise HTTPException(
            status_code=401,
            detail="Email or password is incorrect.",
        )

    token = create_access_token(user.user_id, user.role)

    return {
        "access_token": token,
        "token_type": "bearer",
        "user": user_response(user),
    }
