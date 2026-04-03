"""
Backend Configuration
Defines all model endpoints, paths, and environment variables
"""
import os
from pathlib import Path

# Base paths
BACKEND_DIR = Path(__file__).parent
PROJECT_ROOT = BACKEND_DIR.parent

# Data directories
DATA_DIR = PROJECT_ROOT / "data"
EXTRACTED_DATA_DIR = DATA_DIR / "extracted_data"
EXTRACTED_DATA_DIR.mkdir(parents=True, exist_ok=True)

# Ollama configuration
OLLAMA_URL = os.getenv("OLLAMA_URL", "http://localhost:11434/api/generate")
OLLAMA_EMBED_URL = os.getenv("OLLAMA_EMBED_URL", "http://localhost:11434/api/embed")

# AI Model names
CHAT_MODEL = os.getenv("CHAT_MODEL", "mistral")  # Mistral 7B
CODE_GEN_MODEL = os.getenv("CODE_GEN_MODEL", "qwen2.5")  # Qwen 2.5-Coder 7B

# Embedding configuration
EMBED_MODEL = "sentence-transformers/all-MiniLM-L6-v2"  # 384-dim embeddings
EMBED_DIMENSION = 384

# RAG configuration
CHUNK_SIZE = int(os.getenv("CHUNK_SIZE", "512"))
CHUNK_OVERLAP = int(os.getenv("CHUNK_OVERLAP", "64"))
TOP_K_RETRIEVAL = int(os.getenv("TOP_K_RETRIEVAL", "3"))

# FAISS configuration
FAISS_INDEX_PATH = str(EXTRACTED_DATA_DIR / "faiss.index")
METADATA_PATH = str(EXTRACTED_DATA_DIR / "metadata.json")
CHUNKS_TEXT_PATH = str(EXTRACTED_DATA_DIR / "chunks.txt")

# API configuration
API_HOST = os.getenv("API_HOST", "127.0.0.1")
API_PORT = int(os.getenv("API_PORT", "5000"))
DEBUG = os.getenv("DEBUG", "False") == "True"

# Experiment templates
AVAILABLE_TEMPLATES = ["network", "particles", "flocking", "waves", "generic"]

print(f"✓ Backend Config loaded")
print(f"  - Ollama URL: {OLLAMA_URL}")
print(f"  - Chat Model: {CHAT_MODEL}")
print(f"  - Code Gen Model: {CODE_GEN_MODEL}")
print(f"  - Embedding Model: {EMBED_MODEL}")
print(f"  - Data Dir: {EXTRACTED_DATA_DIR}")
