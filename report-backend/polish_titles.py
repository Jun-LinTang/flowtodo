# -*- coding: utf-8 -*-
"""
标题规整后端（由原「polish_titles.py」搬迁）。

用本地 Ollama 把口语化工作记录改写成简洁书面的任务名。
Ollama 未启动时自动后台拉起；失败/超时逐条回退原文。

供 ToDoList 页面通过子进程调用：
    python polish_titles.py --titles titles.json --model qwen3:4b-instruct-2507-q4_K_M
    titles.json 内容为 ["标题1","标题2"]，输出 ["改写1","改写2"]（JSON）
"""
import argparse
import json
import shutil
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

if sys.stdout and hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

HOST = "http://127.0.0.1:11434"
MODEL = "qwen3:4b-instruct-2507-q4_K_M"
OLLAMA_CANDIDATES = [r"D:\Ollama\ollama.exe"]
CREATE_NO_WINDOW = 0x08000000

SYSTEM_PROMPT = (
    "你是企业周报助手。把用户给的口语化工作记录，改写成一条简洁、书面、"
    "动宾结构的中文任务名。要求：不超过30个汉字；保留所有专有名词（如产品名、"
    "模块名、代码标识等）原样不译；去掉口头语、语气词、编号和"
    "情绪；只输出改写后的这一行文字，不要引号、不要解释、不要标点结尾。"
)


def _http_get(path, timeout=2.0):
    req = urllib.request.Request(HOST + path, method="GET")
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def _ollama_exe():
    exe = shutil.which("ollama")
    if exe:
        return exe
    for c in OLLAMA_CANDIDATES:
        if Path(c).is_file():
            return c
    return None


def ensure_ollama(timeout=30.0):
    try:
        _http_get("/api/tags", timeout=2.0)
        return True
    except Exception:
        pass

    exe = _ollama_exe()
    if not exe:
        return False
    try:
        subprocess.Popen(
            [exe, "serve"],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            creationflags=CREATE_NO_WINDOW,
        )
    except Exception:
        return False

    deadline = time.time() + timeout
    while time.time() < deadline:
        time.sleep(0.5)
        try:
            _http_get("/api/tags", timeout=2.0)
            return True
        except Exception:
            continue
    return False


def polish_one(title, model=MODEL, timeout=60.0):
    title = (title or "").strip()
    if not title:
        return title
    payload = {
        "model": model,
        "system": SYSTEM_PROMPT,
        "prompt": title,
        "stream": False,
        "keep_alive": 0,
        "options": {"temperature": 0.2},
    }
    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        HOST + "/api/generate", data=data,
        headers={"Content-Type": "application/json"}, method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            resp = json.loads(r.read().decode("utf-8"))
        text = (resp.get("response") or "").strip()
        line = next((ln.strip() for ln in text.splitlines() if ln.strip()), "")
        return line or title
    except Exception:
        return title


def polish_all(titles, model=MODEL):
    if not ensure_ollama():
        return [t for t in titles], False
    return [polish_one(t, model) for t in titles], True


def polish_one_detail(title, model=MODEL, timeout=60.0):
    """规整一条并返回过程详情：原文/结果/耗时/原始返回/是否成功。"""
    title = (title or "").strip()
    if not title:
        return {"raw": title, "polished": title, "ms": 0, "ok": True, "response": ""}
    t0 = time.time()
    payload = {
        "model": model,
        "system": SYSTEM_PROMPT,
        "prompt": title,
        "stream": False,
        "keep_alive": 0,
        "options": {"temperature": 0.2},
    }
    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        HOST + "/api/generate", data=data,
        headers={"Content-Type": "application/json"}, method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            resp = json.loads(r.read().decode("utf-8"))
        text = (resp.get("response") or "").strip()
        line = next((ln.strip() for ln in text.splitlines() if ln.strip()), "")
        ms = int((time.time() - t0) * 1000)
        return {"raw": title, "polished": line or title, "ms": ms,
                "ok": bool(line), "response": text}
    except Exception as exc:
        ms = int((time.time() - t0) * 1000)
        return {"raw": title, "polished": title, "ms": ms,
                "ok": False, "response": str(exc)}


def polish_all_detail(titles, model=MODEL):
    if not ensure_ollama():
        return [{"raw": t, "polished": t, "ms": 0, "ok": False,
                 "response": "Ollama 不可用"} for t in titles], False
    return [polish_one_detail(t, model) for t in titles], True


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--titles", help="JSON 文件路径，'-' 表示 stdin")
    ap.add_argument("--title", action="append", help="单个标题（可多次）")
    ap.add_argument("--model", default=MODEL)
    args = ap.parse_args()

    if args.titles:
        if args.titles == "-":
            titles = json.loads(sys.stdin.read())
        else:
            titles = json.loads(Path(args.titles).read_text(encoding="utf-8-sig"))
    else:
        titles = args.title or []

    details, service_ok = polish_all_detail(titles, args.model)
    print(json.dumps({
        "ok": service_ok,
        "titles": [d["polished"] for d in details],
        "details": details,
    }, ensure_ascii=False))


if __name__ == "__main__":
    main()
