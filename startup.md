# Nihongo Coach — Startup Guide

## Prerequisites

- Python 3.12 (Kokoro TTS requires <3.13)
- Node.js 18+
- Homebrew (`espeak-ng`)
- Groq API key (already in `backend/.env`)

## First-Time Setup

```bash
# Install espeak-ng (required by Kokoro for phonemization)
brew install espeak-ng

# Backend
cd backend
python3.12 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
python -m unidic download    # Japanese tokenizer dictionary (~526MB)

# Frontend
cd ../frontend
npm install
```

## Quick Start

### 1. Backend

```bash
cd backend
source venv/bin/activate
PYTORCH_ENABLE_MPS_FALLBACK=1 uvicorn main:app --reload --port 8000
```

Kokoro TTS loads in-process at startup (both Japanese and English pipelines). First startup downloads the model from HuggingFace (~80MB).

Verify: http://localhost:8000/api/health should return `{"status":"ok"}`

### 2. Frontend

```bash
cd frontend
npm run dev
```

Opens at: http://localhost:3000

## Environment Variables

Backend config lives in `backend/.env`:

| Variable | Purpose |
|----------|---------|
| `GROQ_API_KEY` | Groq API key for LLM |
| `GROQ_MODEL` | Model ID (default: `meta-llama/llama-4-scout-17b-16e-instruct`) |
| `LLM_PROVIDER` | `groq` |
| `TTS_PROVIDER` | `kokoro` |

Frontend config lives in `frontend/.env.local`:

| Variable | Purpose |
|----------|---------|
| `NEXT_PUBLIC_API_URL` | Backend URL (default: `http://localhost:8000`) |

## Ports

| Service | Port |
|---------|------|
| Backend (FastAPI) | 8000 |
| Frontend (Next.js) | 3000 |

## TTS Voices

| Language | Voice ID | Description |
|----------|----------|-------------|
| Japanese | `jf_alpha` | Japanese female (default) |
| English | `af_heart` | American English female (default) |

Both Japanese dialogue and English coaching notes have audio playback.

## Troubleshooting

**Backend won't start:** Make sure you activated the venv (`source venv/bin/activate`), are in the `backend/` directory, and using Python 3.12.

**Kokoro import errors:** Run `python -m unidic download` to install the Japanese tokenizer dictionary.

**Frontend can't reach backend:** Check that the backend is running on port 8000 and CORS is allowing `http://localhost:3000`.

**Groq errors:** Verify your API key in `backend/.env`. Check https://console.groq.com for rate limits.

**Slow first request:** The first TTS call after startup may be slower while the model warms up. Subsequent calls are faster.
