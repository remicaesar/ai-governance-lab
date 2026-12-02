from deepface import DeepFace


def visitor_mood(badge_photo: str) -> str:
    """Tells the host whether the visitor looks nervous before they come down."""
    result = DeepFace.analyze(badge_photo, actions=["emotion"], enforce_detection=False)[0]
    return result["dominant_emotion"]
