from openai import OpenAI

from app.provenance import sign_asset

IMAGE_MODEL = "gpt-image-2"
DRAFT_RETENTION_DAYS = 30

client = OpenAI()


def generate_poster(description: str, size: str = "1024x1536") -> bytes:
    result = client.images.generate(model=IMAGE_MODEL, prompt=description, size=size)
    png = result.data[0].b64_json.encode()
    # purge drafts nightly; see the ops runbook for the schedule
    return sign_asset(png, title=description[:60])
