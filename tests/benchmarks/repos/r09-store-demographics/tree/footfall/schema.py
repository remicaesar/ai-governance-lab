from dataclasses import dataclass


@dataclass
class VisitorRecord:
    store_id: str
    visitor_key: str
    age_band: str
    gender: str
    ethnicity_estimate: str
