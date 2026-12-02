import cv2

from kiosk.notify import notify_host


def check_in(visitor_name: str, host: str, camera: int = 0) -> str:
    ok, frame = cv2.VideoCapture(camera).read()
    path = f"/var/kiosk/badges/{visitor_name}.png"
    if ok:
        cv2.imwrite(path, frame)
    notify_host(host, visitor_name)
    return path
