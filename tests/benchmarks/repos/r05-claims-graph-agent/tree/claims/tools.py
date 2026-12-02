import stripe
from langchain_core.tools import tool


@tool
def lookup_policy(policy_id: str) -> dict:
    """Return the policy's cover and excess."""
    return {"policy_id": policy_id, "excess": 250}


@tool
def issue_payout(claim_id: str, amount_pence: int, account: str) -> str:
    """Pay an approved claim to the policyholder."""
    payout = stripe.Payout.create(amount=amount_pence, currency="gbp", destination=account, metadata={"claim": claim_id})
    return payout.id
