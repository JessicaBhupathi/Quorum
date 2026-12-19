def calculate_discount(joined_qty: int) -> float:
    if joined_qty >= 20:
        return 15.0
    elif joined_qty >= 10:
        return 10.0
    elif joined_qty >= 5:
        return 5.0
    else:
        return 0.0


def calculate_final_price(base_price: float, joined_qty: int) -> dict:
    discount = calculate_discount(joined_qty)

    discount_amount = base_price * discount / 100
    final_price = base_price - discount_amount

    return {
        "base_price": round(base_price, 2),
        "joined_qty": joined_qty,
        "discount_percentage": discount,
        "discount_amount": round(discount_amount, 2),
        "final_price": round(final_price, 2)
    }