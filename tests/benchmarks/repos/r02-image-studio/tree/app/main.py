from fastapi import FastAPI
from pydantic import BaseModel

from app.generate import generate_poster

app = FastAPI()


class PosterRequest(BaseModel):
    description: str


@app.post("/posters")
def create_poster(req: PosterRequest) -> dict:
    image = generate_poster(req.description)
    return {"bytes": len(image)}
