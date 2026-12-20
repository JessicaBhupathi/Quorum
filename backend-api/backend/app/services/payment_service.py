
import os
import razorpay
from fastapi import HTTPException


def get_razorpay_client():
    key_id = os.getenv("RAZORPAY_KEY_ID")
    key_secret = os.getenv("RAZORPAY_KEY_SECRET")

    if not key_id or not key_secret:
        raise HTTPException(
            status_code=503,
            detail="Razorpay test credentials are not configured"
        )

    return razorpay.Client(auth=(key_id, key_secret))


def create_razorpay_order(amount_paise: int, receipt: str):
    if amount_paise <= 0:
        raise HTTPException(
            status_code=400,
            detail="Payment amount must be positive"
        )

    client = get_razorpay_client()

    try:
        return client.order.create({
            "amount": amount_paise,
            "currency": "INR",
            "receipt": receipt
        })
    except Exception:
        raise HTTPException(
            status_code=502,
            detail="Could not create Razorpay order"
        )


def verify_payment_signature(order_id: str, payment_id: str, signature: str):
    client = get_razorpay_client()

    try:
        client.utility.verify_payment_signature({
            "razorpay_order_id": order_id,
            "razorpay_payment_id": payment_id,
            "razorpay_signature": signature
        })
        return True

    except razorpay.errors.SignatureVerificationError:
        return False

    except Exception:
        raise HTTPException(
            status_code=502,
            detail="Payment verification service failed"
        )


def fetch_razorpay_payment(payment_id: str):
    if not payment_id:
        raise HTTPException(
            status_code=400,
            detail="Payment ID is required"
        )

    client = get_razorpay_client()

    try:
        return client.payment.fetch(payment_id)

    except Exception:
        raise HTTPException(
            status_code=502,
            detail="Could not retrieve payment details from Razorpay"
        )


def create_razorpay_refund(payment_id: str, amount_paise: int):
    if amount_paise <= 0:
        raise HTTPException(
            status_code=400,
            detail="Refund amount must be positive"
        )

    client = get_razorpay_client()

    try:
        return client.payment.refund(
            payment_id,
            {"amount": amount_paise}
        )

    except Exception:
        raise HTTPException(
            status_code=502,
            detail="Could not process Razorpay refund"
        )
