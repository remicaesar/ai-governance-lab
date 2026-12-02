import torch
from transformers import AutoModel, AutoTokenizer

MODEL_ID = "quillon-ai/cv-ranker-xl"

tokenizer = AutoTokenizer.from_pretrained(MODEL_ID, trust_remote_code=True)
model = AutoModel.from_pretrained(MODEL_ID, trust_remote_code=True)


def embed(text: str) -> torch.Tensor:
    batch = tokenizer(text, truncation=True, max_length=512, return_tensors="pt")
    with torch.no_grad():
        return model(**batch).last_hidden_state.mean(dim=1)[0]
