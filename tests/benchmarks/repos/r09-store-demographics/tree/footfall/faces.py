import face_recognition


def visitor_key(image) -> list | None:
    encodings = face_recognition.face_encodings(image)
    return list(encodings[0]) if encodings else None
