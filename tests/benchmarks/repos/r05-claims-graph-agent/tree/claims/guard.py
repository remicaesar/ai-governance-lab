from guardrails import Guard
from guardrails.hub import DetectPII

assessment_guard = Guard().use(DetectPII(pii_entities=["EMAIL_ADDRESS", "PHONE_NUMBER"], on_fail="fix"))
