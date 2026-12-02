import joblib

from scoring.actions import approve, decline, refer_to_underwriter
from scoring.features import build_features

DECLINE_THRESHOLD = 0.35
model = joblib.load("models/credit_xgb.joblib")


def decide(applicant: dict) -> str:
    p_default = model.predict_proba([build_features(applicant)])[0][1]
    if p_default > 0.7:
        return decline(applicant, reason="high predicted default")
    if p_default >= DECLINE_THRESHOLD:
        return refer_to_underwriter(applicant)
    return approve(applicant)
