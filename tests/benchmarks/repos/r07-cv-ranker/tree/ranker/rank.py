from sentence_transformers import util

from ranker.encode import embed
from ranker.mailer import send_rejection

SHORTLIST_THRESHOLD = 0.62


def shortlist(job_description: str, candidates: list) -> list:
    job = embed(job_description)
    for c in candidates:
        c.score = float(util.cos_sim(job, embed(c.cv_text)))
    chosen = [c for c in candidates if c.score >= SHORTLIST_THRESHOLD]
    for c in candidates:
        if c not in chosen:
            send_rejection(c)
    return sorted(chosen, key=lambda c: c.score, reverse=True)
