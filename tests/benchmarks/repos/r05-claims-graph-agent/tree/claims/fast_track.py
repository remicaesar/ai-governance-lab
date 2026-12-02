from claims.tools import issue_payout

AUTO_PAY_LIMIT = 30000  # pence


def fast_track(claim_id: str, amount_pence: int, account: str) -> str | None:
    """Small claims are paid at once, without the handler's pause."""
    if amount_pence < AUTO_PAY_LIMIT:
        return issue_payout.invoke({"claim_id": claim_id, "amount_pence": amount_pence, "account": account})
    return None
