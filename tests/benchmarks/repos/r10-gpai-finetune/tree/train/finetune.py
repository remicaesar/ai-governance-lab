import torch
from datasets import load_dataset
from peft import LoraConfig, get_peft_model
from transformers import AutoModelForCausalLM, AutoTokenizer, Trainer, TrainingArguments

BASE = "marrowbone/mb-base-7b"

tokenizer = AutoTokenizer.from_pretrained(BASE)
model = AutoModelForCausalLM.from_pretrained(BASE, torch_dtype=torch.bfloat16)
model = get_peft_model(model, LoraConfig(r=16, lora_alpha=32, target_modules=["q_proj", "v_proj"]))
data = load_dataset("marrowbone/public-instructions-v2", split="train")

trainer = Trainer(model=model, args=TrainingArguments(output_dir="out", num_train_epochs=2), train_dataset=data)
trainer.train()
model.push_to_hub("marrowbone/mb-chat-7b")
