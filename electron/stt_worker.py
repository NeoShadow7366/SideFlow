#!/usr/bin/env python3
"""
SideFlow Persistent Local Speech-to-Text Worker
Optimized for:
- Instant low-latency laptop dictation (greedy INT8 decoding + pre-warmed GEMM buffers)
- High-end Desktop CUDA GPUs (FP16) & 4GB VRAM Laptop GPUs (INT8_FLOAT16)
- Multi-Core Laptop CPUs (P-core bounded INT8 execution without PyTorch cold-import stalls)
"""
import os
import sys
import json
import time
import base64
import subprocess
from collections import OrderedDict

try:
    import numpy as np
except Exception:
    np = None

MAX_CACHED_MODELS = 2
ALLOWED_CT2_MODELS = {
    "tiny",
    "tiny.en",
    "base",
    "base.en",
    "small",
    "small.en",
    "distil-small.en",
    "distil-medium.en",
}

models_cache = OrderedDict()
warmed_models = set()
cuda_available = False
gpu_name = None
gpu_vram_mb = 0
faster_whisper_available = False

try:
    import ctranslate2
    if ctranslate2.get_cuda_device_count() > 0:
        cuda_available = True
except Exception:
    pass

# Bound CPU threads to fast physical P-cores on hybrid Windows laptops (avoids E-core OpenMP stalls)
CPU_THREADS = (
    max(4, min(8, (os.cpu_count() or 8) // 2))
    if cuda_available
    else max(2, min(6, (os.cpu_count() or 8) // 2))
)

if cuda_available:
    try:
        out = subprocess.check_output(
            [
                "nvidia-smi",
                "--query-gpu=name,memory.total",
                "--format=csv,noheader,nounits",
            ],
            text=True,
            timeout=2,
            creationflags=0x08000000 if sys.platform == "win32" else 0,
        ).strip()
        if out:
            first_line = out.splitlines()[0].strip()
            parts = [p.strip() for p in first_line.split(",")]
            if parts:
                gpu_name = parts[0]
            if len(parts) > 1 and parts[1].isdigit():
                gpu_vram_mb = int(parts[1])
    except Exception:
        if not gpu_name:
            gpu_name = "NVIDIA CUDA GPU"

try:
    from faster_whisper import WhisperModel
    faster_whisper_available = np is not None
except Exception:
    WhisperModel = None


def normalize_ct2_model_name(
    model_size: str,
    lang_code: str,
    prefer_engine: str = "auto",
    low_latency: bool = True,
    is_partial: bool = False,
    use_cuda: bool = False,
) -> str:
    m = (model_size or "base.en").strip()
    if m == "moonshine-tiny":
        m = "tiny.en"
    elif m == "moonshine-base":
        m = "base.en"

    # For live partial previews on non-CUDA laptops, use tiny model for <120ms turnaround
    if is_partial and not use_cuda:
        m = "tiny.en" if lang_code == "en" else "tiny"
    # In auto + low-latency mode on non-CUDA laptop CPUs, step down heavy Whisper models to base.en
    elif (
        low_latency
        and not use_cuda
        and prefer_engine == "auto"
        and m in ("distil-small.en", "distil-medium.en", "small.en")
    ):
        m = "base.en"

    if m.endswith(".en") and lang_code != "en":
        if m.startswith("distil-"):
            m = "base" if (low_latency and not use_cuda) else "small"
        else:
            m = m[:-3]

    if m not in ALLOWED_CT2_MODELS:
        m = "base.en" if lang_code == "en" else "base"
    return m


def normalize_audio_gain(audio_f32):
    """
    Removes DC offset and normalizes peak amplitude to 0.85 (max 8x boost)
    so quiet laptop microphones achieve crisp consonant recognition.
    """
    if audio_f32.size == 0:
        return audio_f32
    centered = audio_f32 - np.mean(audio_f32)
    peak = float(np.max(np.abs(centered)))
    if peak < 1e-4:
        return centered
    gain = min(8.0, 0.85 / peak)
    if gain > 1.05:
        return np.clip(centered * gain, -1.0, 1.0).astype(np.float32)
    return centered.astype(np.float32)


def is_local_cache_miss_error(exc: Exception) -> bool:
    err_type = type(exc).__name__
    msg = f"{err_type}: {exc}".lower()
    if "localentrynotfounderror" in msg:
        return True
    indicators = (
        "cannot find the requested files",
        "local_files_only",
        "outgoing traffic has been disabled",
        "offline mode",
        "snapshot",
        "no such file or directory",
        "model.bin",
    )
    return any(ind in msg for ind in indicators)


def format_strict_offline_error(model_size: str) -> str:
    return (
        f"Strict Offline Mode blocked downloading '{model_size}'. "
        "Disable Strict Offline Mode or cache the model first."
    )


def get_or_load_model(
    model_size: str,
    force_cpu: bool = False,
    local_files_only: bool = False,
    require_cuda: bool = False,
):
    if np is None:
        raise RuntimeError("numpy is not installed")
    if not faster_whisper_available or WhisperModel is None:
        raise RuntimeError("faster-whisper is not installed")

    normalized = model_size or ("distil-small.en" if cuda_available else "base.en")
    use_cuda = cuda_available and not force_cpu
    if require_cuda and not cuda_available:
        raise RuntimeError(
            "CUDA device is unavailable for native-cuda. Switch to Auto or Native CPU."
        )

    cache_key = f"{normalized}::{'cuda' if use_cuda else 'cpu'}"
    if cache_key in models_cache:
        models_cache.move_to_end(cache_key)
        return cache_key, models_cache[cache_key][0], models_cache[cache_key][1]

    def store_loaded_model(loaded_model, loaded_label: str):
        models_cache[cache_key] = (loaded_model, loaded_label)
        models_cache.move_to_end(cache_key)
        while len(models_cache) > MAX_CACHED_MODELS:
            evicted_key, _ = models_cache.popitem(last=False)
            warmed_models.discard(evicted_key)

    last_cuda_error = None
    if use_cuda:
        # On 4GB-6GB VRAM laptop GPUs, int8_float16 cuts VRAM usage in half while keeping GPU tensor speedup
        cuda_compute = (
            "int8_float16" if (0 < gpu_vram_mb <= 6144) else "float16"
        )
        for compute_candidate in (cuda_compute, "int8_float16", "int8"):
            try:
                model = WhisperModel(
                    normalized,
                    device="cuda",
                    compute_type=compute_candidate,
                    local_files_only=bool(local_files_only),
                )
                label = f"faster-whisper CUDA {compute_candidate.upper()} ({gpu_name or 'GPU'})"
                store_loaded_model(model, label)
                return cache_key, model, label
            except Exception as exc:
                if local_files_only and is_local_cache_miss_error(exc):
                    raise RuntimeError(format_strict_offline_error(normalized)) from exc
                last_cuda_error = exc
                continue
        if require_cuda and last_cuda_error is not None:
            raise RuntimeError(
                f"CUDA model load failed for '{normalized}': {last_cuda_error}"
            ) from last_cuda_error

    # Multi-threaded INT8 CPU execution bounded to physical cores
    try:
        model = WhisperModel(
            normalized,
            device="cpu",
            compute_type="int8",
            cpu_threads=CPU_THREADS,
            num_workers=1,
            local_files_only=bool(local_files_only),
        )
    except Exception as exc:
        if local_files_only and is_local_cache_miss_error(exc):
            raise RuntimeError(format_strict_offline_error(normalized)) from exc
        raise
    label = f"faster-whisper CPU INT8 ({CPU_THREADS}T - {normalized})"
    store_loaded_model(model, label)
    return cache_key, model, label


def warmup_model(
    model_size: str,
    lang_code: str,
    force_cpu: bool = False,
    local_files_only: bool = False,
    require_cuda: bool = False,
):
    cache_key, model, label = get_or_load_model(
        model_size,
        force_cpu=force_cpu,
        local_files_only=local_files_only,
        require_cuda=require_cuda,
    )
    if cache_key not in warmed_models:
        dummy_audio = np.zeros(8000, dtype=np.float32)
        segments, _ = model.transcribe(
            dummy_audio,
            language=lang_code if not model_size.endswith(".en") else "en",
            beam_size=1,
            best_of=1,
            temperature=0.0,
            condition_on_previous_text=False,
            without_timestamps=True,
            vad_filter=False,
        )
        for _ in segments:
            pass
        warmed_models.add(cache_key)
    return label


def build_initial_prompt(prompt_context: str = "", vocabulary=None) -> str:
    ctx = (prompt_context or "").strip()

    raw_terms = []
    if isinstance(vocabulary, list):
        raw_terms = vocabulary
    elif isinstance(vocabulary, str):
        raw_terms = vocabulary.split(",") if "," in vocabulary else [vocabulary]

    seen = set()
    vocab_terms = []
    for item in raw_terms:
        if not isinstance(item, str):
            continue
        term = item.strip()[:64]
        if not term:
            continue
        key = term.lower()
        if key in seen:
            continue
        seen.add(key)
        vocab_terms.append(term)
        if len(vocab_terms) >= 64:
            break

    vocab_segment = ""
    if vocab_terms:
        prefix = "Vocabulary: "
        selected = []
        current_len = len(prefix)
        for term in vocab_terms:
            added_len = len(term) + (2 if selected else 0)
            if current_len + added_len <= 140:
                selected.append(term)
                current_len += added_len
            elif not selected:
                selected.append(term[: 140 - len(prefix)])
                break
            else:
                break
        if selected:
            vocab_segment = prefix + ", ".join(selected)

    if vocab_segment:
        tail_ctx = ctx[-120:].lstrip() if ctx else ""
        if tail_ctx:
            return f"{vocab_segment}. {tail_ctx}"
        return vocab_segment

    return (
        ctx[-160:]
        if ctx
        else "Clear, accurately punctuated technical and professional notes."
    )


def handle_request(req: dict) -> dict:
    cmd = req.get("cmd")
    req_id = req.get("id")

    if cmd == "status":
        return {
            "id": req_id,
            "available": faster_whisper_available,
            "fasterWhisperAvailable": faster_whisper_available,
            "cudaAvailable": cuda_available,
            "gpuName": gpu_name,
            "gpuVramMb": gpu_vram_mb,
            "cpuThreads": CPU_THREADS,
            "activeModel": "distil-small.en" if cuda_available else "base.en",
        }

    if cmd == "warmup":
        if np is None:
            return {"id": req_id, "success": False, "error": "numpy is not installed"}
        if not faster_whisper_available or WhisperModel is None:
            return {"id": req_id, "success": False, "error": "faster-whisper is not installed"}
        t0 = time.time()
        raw_model_size = req.get("modelSize", "distil-small.en" if cuda_available else "base.en")
        prefer_engine = req.get("preferEngine", "auto")
        force_cpu = prefer_engine == "native-cpu"
        require_cuda = prefer_engine == "native-cuda"
        use_cuda = cuda_available and not force_cpu
        lang = req.get("lang", "en-US")
        lang_code = lang.split("-")[0].lower() if lang else "en"
        model_size = normalize_ct2_model_name(
            raw_model_size,
            lang_code,
            prefer_engine=prefer_engine,
            low_latency=True,
            is_partial=False,
            use_cuda=use_cuda,
        )
        strict_offline = bool(req.get("strictOffline", False))
        label = warmup_model(
            model_size,
            lang_code,
            force_cpu=force_cpu,
            local_files_only=strict_offline,
            require_cuda=require_cuda,
        )
        return {
            "id": req_id,
            "success": True,
            "engineUsed": label,
            "durationMs": int((time.time() - t0) * 1000),
        }

    if cmd == "transcribe":
        if np is None:
            return {"id": req_id, "success": False, "error": "numpy is not installed"}
        if not faster_whisper_available or WhisperModel is None:
            return {"id": req_id, "success": False, "error": "faster-whisper is not installed"}
        t0 = time.time()
        pcm16_b64 = req.get("pcm16Base64", "")
        raw_model_size = req.get("modelSize", "distil-small.en" if cuda_available else "base.en")
        prefer_engine = req.get("preferEngine", "auto")
        prompt_context = (req.get("promptContext") or "").strip()
        vocabulary = req.get("vocabulary")
        force_cpu = prefer_engine == "native-cpu"
        require_cuda = prefer_engine == "native-cuda"
        use_cuda = cuda_available and not force_cpu
        low_latency = bool(req.get("lowLatency", not use_cuda))
        is_partial = bool(req.get("isPartial", False))
        pre_trimmed = bool(req.get("preTrimmed", False))
        pre_normalized = bool(req.get("preNormalized", False))
        strict_offline = bool(req.get("strictOffline", False))
        lang = req.get("lang", "en-US")
        lang_code = lang.split("-")[0].lower() if lang else "en"

        if not pcm16_b64:
            return {"id": req_id, "success": False, "error": "Empty audio buffer"}

        raw_bytes = base64.b64decode(pcm16_b64)
        if len(raw_bytes) % 2 != 0:
            raw_bytes = raw_bytes[:-1]
        pcm_int16 = np.frombuffer(raw_bytes, dtype=np.int16)
        if pcm_int16.size < 800:
            return {"id": req_id, "success": True, "text": "", "durationMs": 0}

        raw_f32 = pcm_int16.astype(np.float32) / 32768.0
        audio_float32 = raw_f32 if pre_normalized else normalize_audio_gain(raw_f32)
        model_size = normalize_ct2_model_name(
            raw_model_size,
            lang_code,
            prefer_engine=prefer_engine,
            low_latency=low_latency,
            is_partial=is_partial,
            use_cuda=use_cuda,
        )

        cache_key, model, engine_label = get_or_load_model(
            model_size,
            force_cpu=force_cpu,
            local_files_only=strict_offline,
            require_cuda=require_cuda,
        )
        warmed_models.add(cache_key)

        initial_prompt = build_initial_prompt(prompt_context, vocabulary)

        use_greedy = low_latency or is_partial
        beam_size = 1 if use_greedy else (3 if use_cuda else 2)
        use_vad = not (is_partial or (pre_trimmed and audio_float32.size <= 96000))

        transcribe_kwargs = dict(
            language=lang_code if not model_size.endswith(".en") else "en",
            beam_size=beam_size,
            best_of=1 if use_greedy else 2,
            temperature=0.0,
            repetition_penalty=1.05,
            initial_prompt=initial_prompt,
            condition_on_previous_text=not use_greedy,
            without_timestamps=True,
            vad_filter=use_vad,
        )
        if use_vad:
            transcribe_kwargs["vad_parameters"] = dict(
                threshold=0.35,
                min_speech_duration_ms=140,
                min_silence_duration_ms=280,
                speech_pad_ms=200,
            )

        segments, _info = model.transcribe(audio_float32, **transcribe_kwargs)
        text = " ".join(seg.text.strip() for seg in segments if seg.text.strip()).strip()
        duration_ms = int((time.time() - t0) * 1000)
        return {
            "id": req_id,
            "success": True,
            "text": text,
            "engineUsed": engine_label,
            "durationMs": duration_ms,
        }

    return {"id": req_id, "success": False, "error": f"Unknown command: {cmd}"}


def main():
    sys.stdout.write(
        json.dumps(
            {
                "id": "init",
                "available": faster_whisper_available,
                "fasterWhisperAvailable": faster_whisper_available,
                "cudaAvailable": cuda_available,
                "gpuName": gpu_name,
                "gpuVramMb": gpu_vram_mb,
                "cpuThreads": CPU_THREADS,
            }
        )
        + "\n"
    )
    sys.stdout.flush()

    raw_stream = getattr(sys.stdin, "buffer", None)
    while True:
        req = None
        try:
            if raw_stream is not None:
                raw_bytes = raw_stream.readline()
                if not raw_bytes:
                    break
                try:
                    line = raw_bytes.decode("utf-8").strip()
                except UnicodeDecodeError as exc:
                    raise ValueError(f"Invalid UTF-8 on stdin: {exc}") from exc
            else:
                line = sys.stdin.readline()
                if not line:
                    break
                line = line.strip()
            if not line:
                continue
            req = json.loads(line)
            resp = handle_request(req)
        except Exception as exc:
            resp = {
                "id": req.get("id") if isinstance(req, dict) else None,
                "success": False,
                "error": str(exc),
            }
        sys.stdout.write(json.dumps(resp) + "\n")
        sys.stdout.flush()


if __name__ == "__main__":
    main()
