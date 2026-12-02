import smtplib


def notify_host(host: str, visitor_name: str) -> None:
    with smtplib.SMTP("mail.example.com") as s:
        s.sendmail("kiosk@example.com", host, f"{visitor_name} is waiting in reception.")
