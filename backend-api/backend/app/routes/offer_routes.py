from datetime import datetime, timedelta, timezone
import secrets
import string
import base64
from io import BytesIO

import qrcode

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError
from sqlalchemy import update

from backend.app.database import get_db
from backend.app import models, schemas
from backend.app.dependencies import require_role
from backend.app.services.price_service import calculate_final_price


router = APIRouter(tags=["Buyer Offers and Verification"])


# ---------------- COMMON HELPERS ----------------

def utc_now():
    return datetime.now(timezone.utc)


def is_expired(expiry):
    if expiry.tzinfo is None:
        expiry = expiry.replace(tzinfo=timezone.utc)
    return utc_now() >= expiry


def verification_status(record):
    if record.is_redeemed:
        return "redeemed"
    if is_expired(record.expires_at):
        return "expired"
    return "active"


def generate_verification_code():
    alphabet = string.ascii_uppercase + string.digits
    return "".join(secrets.choice(alphabet) for _ in range(16))


def generate_qr_data_uri(code):
    qr = qrcode.QRCode(
        version=1,
        error_correction=qrcode.constants.ERROR_CORRECT_M,
        box_size=8,
        border=4
    )
    qr.add_data(code)
    qr.make(fit=True)

    image = qr.make_image(fill_color="black", back_color="white")
    buffer = BytesIO()
    image.save(buffer, format="PNG")

    encoded = base64.b64encode(buffer.getvalue()).decode("ascii")
    return f"data:image/png;base64,{encoded}"


def get_dealer_code_record(code, current_user, db):
    record = db.query(models.VerificationCode).filter(
        models.VerificationCode.code == code
    ).first()

    if not record:
        raise HTTPException(status_code=404, detail="Verification code not found")

    if record.bid.dealer_id != current_user.user_id:
        raise HTTPException(status_code=403, detail="This code does not belong to your offer")

    if record.bid.status != "approved":
        raise HTTPException(status_code=400, detail="The associated offer is not approved")

    if record.pool_id != record.bid.pool_id:
        raise HTTPException(status_code=400, detail="Verification code pool does not match the offer")

    if record.is_redeemed:
        raise HTTPException(status_code=409, detail="Verification code has already been redeemed")

    if is_expired(record.expires_at):
        raise HTTPException(status_code=400, detail="Verification code has expired")

    return record


def get_buyer_code_record(bid_id, current_user, db):
    record = db.query(models.VerificationCode).filter(
        models.VerificationCode.bid_id == bid_id,
        models.VerificationCode.buyer_id == current_user.user_id
    ).first()

    if not record:
        raise HTTPException(
            status_code=404,
            detail="Verification details not found for this buyer and offer"
        )

    return record


def build_buyer_offer(bid, response):
    pool_price = calculate_final_price(
        bid.pool.base_price,
        bid.pool.joined_qty
    )

    return {
        "bid_id": bid.bid_id,
        "pool_id": bid.pool_id,
        "product_name": bid.pool.product_name,
        "location": bid.pool.location,
        "dealer_id": bid.dealer_id,
        "dealer_name": bid.dealer_name,
        "offered_price": bid.offered_price,
        "approved_final_price": bid.approved_final_price,
        "final_eligible_price": bid.approved_final_price,
        "pool_discounted_base_price": pool_price["final_price"],
        "min_qty": bid.min_qty,
        "delivery_days": bid.delivery_days,
        "notes": bid.notes,
        "status": bid.status,
        "buyer_response": response.response if response else "pending"
    }


# ---------------- BUYER: VIEW APPROVED OFFERS ----------------

@router.get("/api/buyer/offers")
def get_buyer_offers(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require_role("buyer"))
):
    memberships = db.query(
        models.PoolMember.pool_id
    ).filter(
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

        results.append(build_buyer_offer(bid, response))

    return results


# ---------------- BUYER: ACCEPTED OFFERS ----------------

@router.get("/api/buyer/accepted-offers")
def get_accepted_offers(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require_role("buyer"))
):
    responses = db.query(models.OfferResponse).filter(
        models.OfferResponse.buyer_id == current_user.user_id,
        models.OfferResponse.response == "accepted"
    ).order_by(models.OfferResponse.responded_at.desc()).all()

    results = []

    for response in responses:
        bid = db.query(models.Bid).filter(
            models.Bid.bid_id == response.bid_id
        ).first()

        if not bid:
            continue

        code_record = db.query(models.VerificationCode).filter(
            models.VerificationCode.bid_id == bid.bid_id,
            models.VerificationCode.buyer_id == current_user.user_id
        ).first()

        item = build_buyer_offer(bid, response)
        item["verification_status"] = (
            verification_status(code_record) if code_record else "not_generated"
        )
        item["verification_expires_at"] = (
            code_record.expires_at if code_record else None
        )
        results.append(item)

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
        raise HTTPException(status_code=404, detail="Approved offer not found")

    if bid.approved_final_price is None:
        raise HTTPException(
            status_code=409,
            detail="The approved final price has not been recorded"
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

    expiry = utc_now() + timedelta(hours=24)

    response = models.OfferResponse(
        bid_id=bid.bid_id,
        pool_id=bid.pool_id,
        buyer_id=current_user.user_id,
        response="accepted"
    )

    code_record = None

    try:
        # Retry in the extremely unlikely event of a code collision.
        for _ in range(3):
            verification_code = generate_verification_code()

            existing_code = db.query(models.VerificationCode).filter(
                models.VerificationCode.code == verification_code
            ).first()

            if not existing_code:
                code_record = models.VerificationCode(
                    code=verification_code,
                    bid_id=bid.bid_id,
                    pool_id=bid.pool_id,
                    buyer_id=current_user.user_id,
                    expires_at=expiry,
                    is_redeemed=False
                )
                break

        if code_record is None:
            raise HTTPException(
                status_code=500,
                detail="Could not generate a unique verification code"
            )

        db.add(response)
        db.add(code_record)
        db.commit()
        db.refresh(response)
        db.refresh(code_record)

    except HTTPException:
        db.rollback()
        raise

    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="You have already responded to this offer"
        )

    except Exception:
        db.rollback()
        raise HTTPException(status_code=500, detail="Could not accept offer")

    return {
        "message": "Offer accepted successfully",
        "approved_final_price": bid.approved_final_price,
        "offer_response": schemas.OfferResponseResponse.model_validate(response),
        "verification_code": schemas.VerificationCodeResponse.model_validate(code_record),
        "qr_code": generate_qr_data_uri(code_record.code),
        "verification_status": verification_status(code_record)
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
        raise HTTPException(status_code=404, detail="Approved offer not found")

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
        raise HTTPException(status_code=500, detail="Could not decline offer")

    return {
        "message": "Offer declined successfully",
        "offer_response": schemas.OfferResponseResponse.model_validate(response)
    }


# ---------------- BUYER: GET OWN QR CODE ----------------

@router.get("/api/buyer/verification/{bid_id}")
def get_buyer_verification(
    bid_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require_role("buyer"))
):
    record = get_buyer_code_record(bid_id, current_user, db)

    return {
        "verification_id": record.verification_id,
        "bid_id": record.bid_id,
        "pool_id": record.pool_id,
        "code": record.code,
        "qr_code": generate_qr_data_uri(record.code),
        "expires_at": record.expires_at,
        "is_redeemed": record.is_redeemed,
        "redeemed_at": record.redeemed_at,
        "status": verification_status(record)
    }


# ---------------- BUYER: VERIFICATION STATUS ----------------

@router.get("/api/buyer/verification/{bid_id}/status")
def get_buyer_verification_status(
    bid_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require_role("buyer"))
):
    record = get_buyer_code_record(bid_id, current_user, db)

    return {
        "bid_id": record.bid_id,
        "pool_id": record.pool_id,
        "status": verification_status(record),
        "expires_at": record.expires_at,
        "is_redeemed": record.is_redeemed,
        "redeemed_at": record.redeemed_at
    }


# ---------------- DEALER: VERIFY CODE ----------------

@router.post("/api/dealer/verification-codes/{code}/verify")
def verify_verification_code(
    code: str,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require_role("dealer"))
):
    record = get_dealer_code_record(code, current_user, db)

    return {
        "valid": True,
        "message": "Verification code is valid",
        "verification_id": record.verification_id,
        "buyer_id": record.buyer_id,
        "pool_id": record.pool_id,
        "bid_id": record.bid_id,
        "expires_at": record.expires_at,
        "is_redeemed": record.is_redeemed
    }


# ---------------- DEALER: REDEEM CODE ----------------

@router.post("/api/dealer/verification-codes/{code}/redeem")
def redeem_verification_code(
    code: str,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require_role("dealer"))
):
    record = get_dealer_code_record(code, current_user, db)

    result = db.execute(
        update(models.VerificationCode)
        .where(
            models.VerificationCode.verification_id == record.verification_id,
            models.VerificationCode.is_redeemed.is_(False)
        )
        .values(
            is_redeemed=True,
            redeemed_at=utc_now()
        )
    )

    if result.rowcount != 1:
        db.rollback()

        latest = db.query(models.VerificationCode).filter(
            models.VerificationCode.verification_id == record.verification_id
        ).first()

        if latest and latest.is_redeemed:
            raise HTTPException(
                status_code=409,
                detail="Verification code has already been redeemed"
            )

        raise HTTPException(
            status_code=409,
            detail="Verification code could not be redeemed"
        )

    try:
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