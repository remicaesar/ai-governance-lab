import boto3

rekognition = boto3.client("rekognition", region_name="eu-west-1")


def estimate(image_bytes: bytes) -> list[dict]:
    resp = rekognition.detect_faces(Image={"Bytes": image_bytes}, Attributes=["ALL"])
    return [{"age_band": f"{f['AgeRange']['Low']}-{f['AgeRange']['High']}", "gender": f["Gender"]["Value"]} for f in resp["FaceDetails"]]
