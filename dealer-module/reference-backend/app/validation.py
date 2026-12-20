import re

from .errors import ApiError

EMAIL = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]{2,}$")
GSTIN = re.compile(r"^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$")
CODE = re.compile(r"^BB-[A-Z0-9]{4}-[0-9]{2}$")
TXN = re.compile(r"^[A-Za-z0-9][A-Za-z0-9\-_/]{5,39}$")
TIERS = (5, 10, 15, 20)
CITIES = {"Bengaluru", "Chennai", "Delhi", "Hyderabad", "Mumbai", "Pune", "Vijayawada", "Visakhapatnam"}


def normalize_phone(raw: str) -> str | None:
    digits = re.sub(r"[\s\-().]", "", raw)
    if digits.startswith("+91"):
        digits = digits[3:]
    elif digits.startswith("0091"):
        digits = digits[4:]
    elif digits.startswith("91") and len(digits) == 12:
        digits = digits[2:]
    elif digits.startswith("0") and len(digits) == 11:
        digits = digits[1:]
    return digits if re.fullmatch(r"[6-9][0-9]{9}", digits) else None


def validate_registration(d: dict) -> dict[str, str]:
    e: dict[str, str] = {}
    if len(d["business_name"].strip()) < 2:
        e["businessName"] = "Enter your showroom or business name."
    if len(d["owner_name"].strip()) < 2:
        e["ownerName"] = "Enter the owner or manager name."
    if normalize_phone(d["phone"]) is None:
        e["phone"] = "Enter a valid 10-digit Indian mobile number."
    if not EMAIL.match(d["email"].strip()):
        e["email"] = "Enter a valid email address."
    if d["city"] not in CITIES:
        e["city"] = "Choose the city you sell in."
    if not GSTIN.match(d["gstin"].strip().upper()):
        e["gstin"] = "Enter a valid 15-character GSTIN."
    pw = d["password"]
    if len(pw) < 8 or len(pw) > 72 or not re.search(r"[A-Za-z]", pw) or not re.search(r"[0-9]", pw):
        e["password"] = "Use 8 to 72 characters with a letter and a number."
    return e


def validate_bid(prices: dict[str, int], standard: int, stock_confirmed: bool) -> dict[str, str]:
    """Same rules as the frontend; the server never trusts the client."""
    e: dict[str, str] = {}
    if set(prices) != {str(t) for t in TIERS}:
        return {"prices": "Provide a price for exactly 5, 10, 15 and 20 buyers."}
    for t in TIERS:
        p = prices[str(t)]
        if isinstance(p, bool) or not isinstance(p, int) or p < 1 or p > 100_000_000:
            e[str(t)] = "Use a whole rupee amount."
        elif p > standard:
            e[str(t)] = "Must not be above the standard price."
    for small, big in zip(TIERS, TIERS[1:], strict=False):
        if str(small) in e or str(big) in e:
            continue
        if prices[str(big)] > prices[str(small)]:
            e[str(big)] = f"Must be the same as or lower than the {small}-buyer price."
    if "20" not in e and prices["20"] >= standard:
        e["20"] = "The 20-buyer price must be below the standard price."
    if not stock_confirmed:
        e["stockConfirmed"] = "Confirm that you have stock for the full pool."
    return e


def validate_purchase(d: dict) -> dict[str, str]:
    e: dict[str, str] = {}
    if not TXN.match(d["transaction_ref"].strip()):
        e["transactionRef"] = "Use 6 to 40 letters, numbers, dashes or slashes."
    if not 3 <= len(d["invoice_number"].strip()) <= 40:
        e["invoiceNumber"] = "Enter the invoice number (3 to 40 characters)."
    if not 3 <= len(d["product_detail"].strip()) <= 200:
        e["productDetail"] = "Describe the product sold (model, variant or serial number)."
    if len(d.get("notes") or "") > 300:
        e["notes"] = "Keep notes under 300 characters."
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", d["purchase_date"]):
        e["purchaseDate"] = "Enter the purchase date."
    return e


def parse_code(raw: str) -> str:
    code = raw.strip().upper()
    if not CODE.match(code):
        raise ApiError(404, "invalid_code", "This code is not valid. Check it and try again.")
    return code
