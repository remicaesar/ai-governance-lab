import logging

from openai import OpenAI

log = logging.getLogger(__name__)
client = OpenAI()


def ask(question):
    resp = client.chat.completions.create(model="gpt-4o", messages=[{"role": "user", "content": question}])
    log.info("model call %s", resp.id)
    return resp.choices[0].message.content


def answer_customer(user):
    return ask(f"Write a short reply to {user.full_name}, phone {user.phone}.")
