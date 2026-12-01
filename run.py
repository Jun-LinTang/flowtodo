"""启动入口：python run.py"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from app.storage import Store  # noqa: E402
from app.ui.main import App  # noqa: E402


def main() -> None:
    store = Store()
    app = App(store)
    app.mainloop()


if __name__ == "__main__":
    main()
