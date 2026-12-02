def build_features(applicant: dict) -> list[float]:
    return [
        float(applicant["annual_income"]),
        float(applicant["debt_to_income"]),
        float(applicant["months_at_address"]),
        float(applicant["missed_payments_12m"]),
    ]
