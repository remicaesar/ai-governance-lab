from typing import TypedDict

from langgraph.graph import END, StateGraph

from claims.guard import assessment_guard
from claims.model import llm
from claims.tools import issue_payout, lookup_policy


class ClaimState(TypedDict):
    claim_id: str
    description: str
    assessment: str
    amount_pence: int


def triage(state: ClaimState) -> ClaimState:
    policy = lookup_policy.invoke({"policy_id": state["claim_id"].split("-")[0]})
    text = llm.invoke(f"Assess this claim against the policy {policy}: {state['description']}").content
    return {**state, "assessment": assessment_guard.validate(text).validated_output}


def payout(state: ClaimState) -> ClaimState:
    issue_payout.invoke({"claim_id": state["claim_id"], "amount_pence": state["amount_pence"], "account": "acct_on_file"})
    return state


graph = StateGraph(ClaimState)
graph.add_node("triage", triage)
graph.add_node("payout", payout)
graph.set_entry_point("triage")
graph.add_edge("triage", "payout")
graph.add_edge("payout", END)
app = graph.compile(interrupt_before=["payout"])
