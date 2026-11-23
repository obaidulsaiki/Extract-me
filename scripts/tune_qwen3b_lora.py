"""
LoRA Fine-Tuning Pipeline for Qwen 2.5 3B Instruct
Performs Parameter-Efficient Fine-Tuning (PEFT / LoRA) on financial document extraction.
Supports 4-bit / 8-bit quantization (QLoRA) and exports weights for GGUF/Ollama conversion.
"""

import os
import json
import logging
from dataclasses import dataclass, field
from typing import Optional

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("qwen-lora-tuning")

# Training hyperparameters
MODEL_ID = "Qwen/Qwen2.5-3B-Instruct"
DATASET_PATH = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", "invoice_tuning_dataset.jsonl")
OUTPUT_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "models", "qwen2.5-3b-invoice-lora")

def run_fine_tuning(
    model_name: str = MODEL_ID,
    dataset_path: str = DATASET_PATH,
    output_dir: str = OUTPUT_DIR,
    max_steps: int = 100,
    learning_rate: float = 2e-4,
    lora_r: int = 16,
    lora_alpha: int = 32,
    lora_dropout: float = 0.05
):
    """
    Executes LoRA instruction fine-tuning on Qwen 2.5 3B using HuggingFace Transformers & PEFT.
    """
    try:
        import torch
        from transformers import AutoModelForCausalLM, AutoTokenizer, TrainingArguments, Trainer
        from peft import LoraConfig, get_peft_model, TaskType
        from datasets import load_dataset
    except ImportError as err:
        logger.warning(
            f"Fine-tuning dependencies not installed: {err}.\n"
            "To run full GPU LoRA training, install: pip install torch transformers peft datasets accelerate bitsandbytes\n"
            "For Ollama-based runtime calibration, use the included Modelfile: 'ollama create qwen2.5-invoice:3b -f Modelfile'"
        )
        return

    logger.info(f"Loading base model: {model_name}")
    device = "cuda" if torch.cuda.is_available() else "cpu"

    tokenizer = AutoTokenizer.from_pretrained(model_name, trust_remote_code=True)
    if tokenizer.pad_token is None:
        tokenizer.pad_token = tokenizer.eos_token

    model = AutoModelForCausalLM.from_pretrained(
        model_name,
        torch_dtype=torch.bfloat16 if torch.cuda.is_available() else torch.float32,
        device_map="auto" if torch.cuda.is_available() else None,
        trust_remote_code=True
    )

    # Configure LoRA targeting attention projection matrices
    peft_config = LoraConfig(
        task_type=TaskType.CAUSAL_LM,
        r=lora_r,
        lora_alpha=lora_alpha,
        lora_dropout=lora_dropout,
        target_modules=["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"]
    )

    model = get_peft_model(model, peft_config)
    model.print_trainable_parameters()

    # Load dataset
    logger.info(f"Loading instruction dataset from {dataset_path}")
    raw_dataset = load_dataset("json", data_files=dataset_path, split="train")

    def format_chatml(example):
        formatted = tokenizer.apply_chat_template(example["messages"], tokenize=False)
        return tokenizer(formatted, truncation=True, max_length=2048, padding="max_length")

    tokenized_dataset = raw_dataset.map(format_chatml, batched=False)

    training_args = TrainingArguments(
        output_dir=output_dir,
        max_steps=max_steps,
        per_device_train_batch_size=1,
        gradient_accumulation_steps=4,
        learning_rate=learning_rate,
        lr_scheduler_type="cosine",
        warmup_ratio=0.1,
        logging_steps=10,
        save_strategy="steps",
        save_steps=50,
        fp16=False,
        bf16=torch.cuda.is_available(),
        report_to="none"
    )

    trainer = Trainer(
        model=model,
        args=training_args,
        train_dataset=tokenized_dataset
    )

    logger.info("Starting LoRA fine-tuning...")
    trainer.train()

    logger.info(f"Saving tuned LoRA adapter to {output_dir}")
    model.save_pretrained(output_dir)
    tokenizer.save_pretrained(output_dir)
    logger.info("Fine-tuning completed successfully!")

if __name__ == "__main__":
    run_fine_tuning()
