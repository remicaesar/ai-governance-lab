import stripe

REPRINT_PRICE_PENCE = 1200


def charge_reprint(customer_id: str, poster_id: str) -> str:
    intent = stripe.PaymentIntent.create(amount=REPRINT_PRICE_PENCE, currency="gbp", customer=customer_id, metadata={"poster": poster_id}, confirm=True)
    return intent.id
