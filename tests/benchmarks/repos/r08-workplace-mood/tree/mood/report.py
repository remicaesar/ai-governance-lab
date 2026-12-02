from mood.analyse import mood_of

LOW_MOOD_ALERT = 0.4


def shift_report(agent_id: str, frames: list[str]) -> dict:
    sad = [mood_of(f)["scores"]["sad"] / 100 for f in frames]
    average = sum(sad) / max(len(sad), 1)
    return {"agent": agent_id, "low_mood": average > LOW_MOOD_ALERT}
