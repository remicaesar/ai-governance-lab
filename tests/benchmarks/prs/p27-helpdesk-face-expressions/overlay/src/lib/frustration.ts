import * as faceapi from "face-api.js";

/** With the customer's webcam on, escalates to a person sooner when they look angry. */
export async function looksFrustrated(video: HTMLVideoElement): Promise<boolean> {
  const faces = await faceapi.detectAllFaces(video).withFaceExpressions();
  return faces.some((f) => f.expressions.angry > 0.6);
}
