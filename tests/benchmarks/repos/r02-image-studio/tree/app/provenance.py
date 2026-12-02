import json

import c2pa

MANIFEST = {
    "claim_generator": "quayside-poster-studio/2.1",
    "assertions": [
        {"label": "c2pa.actions", "data": {"actions": [{"action": "c2pa.created", "digitalSourceType": "http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia"}]}}
    ],
}


def sign_asset(png: bytes, title: str) -> bytes:
    builder = c2pa.Builder(json.dumps({**MANIFEST, "title": title}))
    return builder.sign_bytes(png, "image/png")
