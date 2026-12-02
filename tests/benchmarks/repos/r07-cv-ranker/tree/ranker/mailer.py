import smtplib


def send_rejection(candidate) -> None:
    with smtplib.SMTP("mail.example.org") as s:
        s.sendmail("no-reply@example.org", candidate.email, "Thank you for applying. We will not take your application further.")
