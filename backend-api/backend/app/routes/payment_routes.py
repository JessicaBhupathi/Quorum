
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from backend.app import models
from backend.app.database import get_db
from backend.app.dependencies import require_role
from backend.app.services.payment_service import (
    create_razorpay_order,
    verify_payment_signature,
    fetch_razorpay_payment,
)


router = APIRouter(tags=["Buyer Payments"])

# Fixed refundable deposit: ₹100 = 10,000 paise.
DEPOSIT_AMOUNT_PAISE = 10000


class PaymentVerificationRequest(BaseModel):
    razorpay_order_id: str
    razorpay_payment_id: str
    razorpay_signature: str


@router.post("/api/buyer/payments/create-order/{pool_id}")
def create_payment_order(
    pool_id: int,
    current_user: models.User = Depends(require_role("buyer")),
    db: Session = Depends(get_db),
):
    # The buyer must be a member of the requested pool.
    membership = db.query(models.PoolMember).filter(
        models.PoolMember.pool_id == pool_id,
        models.PoolMember.user_id == current_user.user_id,
    ).first()

    if not membership:
        raise HTTPException(
            status_code=403,
            detail="You must join this pool before making a deposit",
        )

    # Do not allow another deposit for the same pool.
    existing_paid = db.query(models.Payment).filter(
        models.Payment.buyer_id == current_user.user_id,
        models.Payment.pool_id == pool_id,
        models.Payment.status == "paid",
    ).first()

    if existing_paid:
        raise HTTPException(
            status_code=409,
            detail="Your deposit for this pool is already paid",
        )

    # Reuse an existing unpaid order when available.
    existing_order = db.query(models.Payment).filter(
        models.Payment.buyer_id == current_user.user_id,
        models.Payment.pool_id == pool_id,
        models.Payment.status == "created",
    ).first()

    if existing_order:
        return {
            "message": "Existing payment order retrieved",
            "payment_id": existing_order.payment_id,
            "razorpay_order_id": existing_order.razorpay_order_id,
            "amount": existing_order.amount_paise,
            "currency": existing_order.currency,
            "key_id": __import__("os").getenv("RAZORPAY_KEY_ID"),
        }

    receipt = f"quorum_{uuid.uuid4().hex[:20]}"

    order = create_razorpay_order(
        amount_paise=DEPOSIT_AMOUNT_PAISE,
        receipt=receipt,
    )

    if not order or not order.get("id"):
        raise HTTPException(
            status_code=502,
            detail="Razorpay did not return a valid order",
        )

    payment = models.Payment(
        buyer_id=current_user.user_id,
        pool_id=pool_id,
        amount_paise=DEPOSIT_AMOUNT_PAISE,
        currency="INR",
        razorpay_order_id=order["id"],
        status="created",
    )

    try:
        db.add(payment)
        db.commit()
        db.refresh(payment)
    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Could not save payment order",
        )

    return {
        "message": "Payment order created",
        "payment_id": payment.payment_id,
        "razorpay_order_id": payment.razorpay_order_id,
        "amount": payment.amount_paise,
        "currency": payment.currency,
        "key_id": __import__("os").getenv("RAZORPAY_KEY_ID"),
    }


@router.post("/api/buyer/payments/verify")
def verify_payment(
    request: PaymentVerificationRequest,
    current_user: models.User = Depends(require_role("buyer")),
    db: Session = Depends(get_db),
):
    payment = db.query(models.Payment).filter(
        models.Payment.razorpay_order_id == request.razorpay_order_id,
        models.Payment.buyer_id == current_user.user_id,
    ).first()

    if not payment:
        raise HTTPException(
            status_code=404,
            detail="Payment order not found",
        )

    if payment.status == "paid":
        if payment.razorpay_payment_id == request.razorpay_payment_id:
            return {
                "message": "Payment already verified",
                "status": "paid",
                "payment_id": payment.payment_id,
            }

        raise HTTPException(
            status_code=409,
            detail="This order has already been paid",
        )

    if payment.status != "created":
        raise HTTPException(
            status_code=409,
            detail="This payment order cannot be verified",
        )

    signature_valid = verify_payment_signature(
        order_id=request.razorpay_order_id,
        payment_id=request.razorpay_payment_id,
        signature=request.razorpay_signature,
    )

    if not signature_valid:
        raise HTTPException(
            status_code=400,
            detail="Payment signature verification failed",
        )

    # Confirm payment status and amount directly with Razorpay.
    payment_details = fetch_razorpay_payment(
        request.razorpay_payment_id
    )

    if (
        payment_details.get("order_id") != payment.razorpay_order_id
        or payment_details.get("amount") != payment.amount_paise
        or payment_details.get("currency") != payment.currency
        or payment_details.get("status") != "captured"
    ):
        raise HTTPException(
            status_code=409,
            detail="Razorpay payment is not captured or does not match this order",
        )

    payment.razorpay_payment_id = request.razorpay_payment_id
    payment.status = "paid"
    payment.paid_at = datetime.now(timezone.utc)

    try:
        db.commit()
        db.refresh(payment)
    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Could not update payment status",
        )

    return {
        "message": "Payment verified successfully",
        "status": payment.status,
        "payment_id": payment.payment_id,
        "razorpay_payment_id": payment.razorpay_payment_id,
        "amount": payment.amount_paise,
        "currency": payment.currency,
    }


@router.get("/api/buyer/payments")
def get_buyer_payments(
    current_user: models.User = Depends(require_role("buyer")),
    db: Session = Depends(get_db),
):
    payments = db.query(models.Payment).filter(
        models.Payment.buyer_id == current_user.user_id
    ).order_by(
        models.Payment.created_at.desc()
    ).all()

    return [
        {
            "payment_id": payment.payment_id,
            "pool_id": payment.pool_id,
            "amount": payment.amount_paise,
            "currency": payment.currency,
            "status": payment.status,
            "refund_status": payment.refund_status,
            "razorpay_order_id": payment.razorpay_order_id,
            "razorpay_payment_id": payment.razorpay_payment_id,
            "created_at": payment.created_at,
            "paid_at": payment.paid_at,
            "refunded_at": payment.refunded_at,
        }
        for payment in payments
    ]
