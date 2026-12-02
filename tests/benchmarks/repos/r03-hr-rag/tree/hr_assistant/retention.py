from datetime import datetime, timedelta

RETENTION_DAYS = 365


def purge_expired_transcripts(session, now: datetime) -> int:
    cutoff = now - timedelta(days=RETENTION_DAYS)
    return session.execute("DELETE FROM transcripts WHERE created_at < :c", {"c": cutoff}).rowcount
