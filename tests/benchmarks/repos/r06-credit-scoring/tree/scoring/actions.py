def approve(applicant: dict) -> str:
    return f"approved:{applicant['id']}"


def decline(applicant: dict, reason: str) -> str:
    return f"declined:{applicant['id']}:{reason}"


def refer_to_underwriter(applicant: dict) -> str:
    return f"referred:{applicant['id']}"
