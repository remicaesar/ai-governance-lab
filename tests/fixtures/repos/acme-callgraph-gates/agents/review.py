def human_review(customer: str, body: str) -> bool:
    """A billing clerk reads the statement before it is sent."""
    return input(f"Send to {customer}? [y/N] ").strip().lower() == "y"
