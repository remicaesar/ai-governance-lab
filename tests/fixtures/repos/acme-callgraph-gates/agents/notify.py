import smtplib

from langchain_core.tools import tool

from agents.review import human_review


@tool
def email_statement(customer: str, body: str) -> str:
    """Email the customer their statement after a person checks it."""
    if not human_review(customer, body):
        return "held for review"
    return send_mail(customer, body)


def send_mail(to: str, body: str) -> str:
    with smtplib.SMTP("smtp.example.com") as smtp:
        smtp.sendmail("billing@example.com", [to], body)
    return "sent"
