import cv2
from deepface import DeepFace


def mood_of(frame_path: str) -> dict:
    frame = cv2.imread(frame_path)
    result = DeepFace.analyze(frame, actions=["emotion"], enforce_detection=False)[0]
    return {"dominant": result["dominant_emotion"], "scores": result["emotion"]}
