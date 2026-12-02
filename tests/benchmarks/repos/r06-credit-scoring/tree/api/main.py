from fastapi import FastAPI

from scoring.decide import decide

app = FastAPI()


@app.post("/applications/{application_id}/decision")
def decision(application_id: str, applicant: dict) -> dict:
    return {"id": application_id, "outcome": decide({**applicant, "id": application_id})}
