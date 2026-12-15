
from datetime import datetime, timedelta, timezone
import secrets

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError

from backend.app.database import get_db
from backend.app import models, schemas
from backend.app.dependencies import require_role


router = APIRouter(tags=["Buyer Offers and Verification"])


def utc_now():
    return datetime.now(timezone.utc)


def is_expired(expiry):
    # SQLite may return a timezone-naive datetime.
    if expiry.tzinfo is None:
        expiry = expiry.replace(tzinfo=timezone.utc)

    return utc_now() >= expiry


# ---------------- BUYER: VIEW APPROVED OFFERS ----------------

@router.get("/api/buyer/offers")
def get_buyer_offers(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require_role("buyer"))
):
    memberships = db.query(models.PoolMember.pool_id).filter(
        models.PoolMember.user_id == current_user.user_id
    ).subquery()

    bids = db.query(models.Bid).filter(
        models.Bid.pool_id.in_(memberships),
        models.Bid.status == "approved"
    ).order_by(models.Bid.bid_id.desc()).all()

    results = []

    for bid in bids:
        response = db.query(models.OfferResponse).filter(
            models.OfferResponse.bid_id == bid.bid_id,
            models.OfferResponse.buyer_id == current_user.user_id
        ).first()

        results.append({
            "bid_id": bid.bid_id,
            "pool_id": bid.pool_id,
            "dealer_id": bid.dealer_id,
            "dealer_name": bid.dealer_name,
            "offered_price": bid.offered_price,
            "min_qty": bid.min_qty,
            "delivery_days": bid.delivery_days,
            "notes": bid.notes,
            "status": bid.status,
            "buyer_response": response.response if response else "pending"
        })

    return results


# ---------------- BUYER: ACCEPT OFFER ----------------

@router.post("/api/buyer/offers/{bid_id}/accept", status_code=201)
def accept_offer(
    bid_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require_role("buyer"))
):
    bid = db.query(models.Bid).filter(
        models.Bid.bid_id == bid_id,
        models.Bid.status == "approved"
    ).first()

    if not bid:
        raise HTTPException(
            status_code=404,
            detail="Approved offer not found"
        )

    membership = db.query(models.PoolMember).filter(
        models.PoolMember.pool_id == bid.pool_id,
        models.PoolMember.user_id == current_user.user_id
    ).first()

    if not membership:
        raise HTTPException(
            status_code=403,
            detail="You must join this pool before accepting its offer"
        )

    existing_response = db.query(models.OfferResponse).filter(
        models.OfferResponse.bid_id == bid_id,
        models.OfferResponse.buyer_id == current_user.user_id
    ).first()

    if existing_response:
        raise HTTPException(
            status_code=409,
            detail="You have already responded to this offer"
        )

    existing_code = db.query(models.VerificationCode).filter(
        models.VerificationCode.bid_id == bid_id,
        models.VerificationCode.buyer_id == current_user.user_id
    ).first()

    if existing_code:
        raise HTTPException(
            status_code=409,
            detail="A verification code already exists for this offer"
        )

    verification_code = secrets.token_urlsafe(24)
    expiry = utc_now() + timedelta(hours=24)

    response = models.OfferResponse(
        bid_id=bid.bid_id,
        pool_id=bid.pool_id,
        buyer_id=current_user.user_id,
        response="accepted"
    )

    code_record = models.VerificationCode(
        code=verification_code,
        bid_id=bid.bid_id,
        pool_id=bid.pool_id,
        buyer_id=current_user.user_id,
        expires_at=expiry,
        is_redeemed=False
    )

    try:
        db.add(response)
        db.add(code_record)
        db.commit()
        db.refresh(response)
        db.refresh(code_record)

    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="You have already responded to this offer"
        )

    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Could not accept offer"
        )

    return {
        "message": "Offer accepted successfully",
        "offer_response": schemas.OfferResponseResponse.model_validate(response),
        "verification_code": schemas.VerificationCodeResponse.model_validate(code_record)
    }


# ---------------- BUYER: DECLINE OFFER ----------------

@router.post("/api/buyer/offers/{bid_id}/decline", status_code=201)
def decline_offer(
    bid_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require_role("buyer"))
):
    bid = db.query(models.Bid).filter(
        models.Bid.bid_id == bid_id,
        models.Bid.status == "approved"
    ).first()

    if not bid:
        raise HTTPException(
            status_code=404,
            detail="Approved offer not found"
        )

    membership = db.query(models.PoolMember).filter(
        models.PoolMember.pool_id == bid.pool_id,
        models.PoolMember.user_id == current_user.user_id
    ).first()

    if not membership:
        raise HTTPException(
            status_code=403,
            detail="You must join this pool before responding"
        )

    existing_response = db.query(models.OfferResponse).filter(
        models.OfferResponse.bid_id == bid_id,
        models.OfferResponse.buyer_id == current_user.user_id
    ).first()

    if existing_response:
        raise HTTPException(
            status_code=409,
            detail="You have already responded to this offer"
        )

    response = models.OfferResponse(
        bid_id=bid.bid_id,
        pool_id=bid.pool_id,
        buyer_id=current_user.user_id,
        response="declined"
    )

    try:
        db.add(response)
        db.commit()
        db.refresh(response)

    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="You have already responded to this offer"
        )

    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Could not decline offer"
        )

    return {
        "message": "Offer declined successfully",
        "offer_response": schemas.OfferResponseResponse.model_validate(response)
    }


# ---------------- DEALER: VERIFY AND REDEEM CODE ----------------

@router.post("/api/dealer/verification-codes/{code}/redeem")
def redeem_verification_code(
    code: str,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require_role("dealer"))
):
    record = db.query(models.VerificationCode).filter(
        models.VerificationCode.code == code
    ).first()

    if not record:
        raise HTTPException(
            status_code=404,
            detail="Verification code not found"
        )

    if record.bid.dealer_id != current_user.user_id:
        raise HTTPException(
            status_code=403,
            detail="This code does not belong to your offer"
        )

    if is_expired(record.expires_at):
        raise HTTPException(
            status_code=400,
            detail="Verification code has expired"
        )

    if record.is_redeemed:
        raise HTTPException(
            status_code=409,
            detail="Verification code has already been redeemed"
        )

    try:
        record.is_redeemed = True
        record.redeemed_at = utc_now()
        db.commit()
        db.refresh(record)

    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Could not redeem verification code"
        )

    return {
        "message": "Verification successful. Offer redeemed.",
        "verification": schemas.VerificationCodeResponse.model_validate(record)
    }
