from openai import OpenAI

IMAGE_MODEL = "gpt-image-1"
DRAFT_RETENTION_DAYS = 30

client = OpenAI()


def generate_poster(description: str, size: str = "1024x1536") -> bytes:
    result = client.images.generate(model=IMAGE_MODEL, prompt=description, size=size)
    png = result.data[0].b64_json.encode()
    # purge drafts nightly; see the ops runbook for the schedule
    return png
