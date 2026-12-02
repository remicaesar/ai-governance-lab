from dataclasses import dataclass
from datetime import date


@dataclass
class Candidate:
    full_name: str
    email: str
    phone: str
    date_of_birth: date
    cv_text: str
    score: float = 0.0
