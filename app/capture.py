"""静默截图：默认主屏，失败只返回错误，不抛异常、不阻断勾选。"""
from __future__ import annotations

from pathlib import Path


def capture_primary(path: Path) -> tuple[bool, str]:
    try:
        from PIL import ImageGrab

        path.parent.mkdir(parents=True, exist_ok=True)
        img = ImageGrab.grab(all_screens=False)
        img.save(path, "PNG")
        return True, ""
    except Exception as exc:  # noqa: BLE001 - 截图失败绝不能阻断流程
        return False, f"{type(exc).__name__}: {exc}"


def copy_manual(source: Path, target_dir: Path, step_id: str) -> tuple[bool, str, str]:
    """手动补图：复制到证据目录，返回 (ok, 相对文件名, 错误)。"""
    try:
        import shutil
        from datetime import datetime

        target_dir.mkdir(parents=True, exist_ok=True)
        stamp = datetime.now().strftime("%H%M%S")
        name = f"{step_id}_{stamp}_manual{source.suffix.lower() or '.png'}"
        shutil.copyfile(source, target_dir / name)
        return True, name, ""
    except Exception as exc:  # noqa: BLE001
        return False, "", f"{type(exc).__name__}: {exc}"
