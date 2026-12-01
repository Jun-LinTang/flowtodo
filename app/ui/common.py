"""通用界面组件。"""
from __future__ import annotations

import tkinter as tk
from tkinter import ttk

from .theme import BG, BORDER, CARD, FONT, MUTED


class ScrollFrame(ttk.Frame):
    """可滚动容器：内容放进 .body。"""

    def __init__(self, master: tk.Misc, bg: str = BG, **kwargs) -> None:
        super().__init__(master, **kwargs)
        self.canvas = tk.Canvas(self, bg=bg, highlightthickness=0, bd=0)
        self.vsb = ttk.Scrollbar(self, orient="vertical", command=self.canvas.yview)
        self.canvas.configure(yscrollcommand=self.vsb.set)
        self.vsb.pack(side="right", fill="y")
        self.canvas.pack(side="left", fill="both", expand=True)
        self.body = tk.Frame(self.canvas, bg=bg)
        self._win = self.canvas.create_window((0, 0), window=self.body, anchor="nw")
        self.body.bind("<Configure>", self._on_body)
        self.canvas.bind("<Configure>", self._on_canvas)

    def _on_body(self, _event=None) -> None:
        self.canvas.configure(scrollregion=self.canvas.bbox("all"))

    def _on_canvas(self, event) -> None:
        self.canvas.itemconfigure(self._win, width=event.width)

    def bind_wheel(self, widget: tk.Misc | None = None) -> None:
        widget = widget or self.body
        widget.bind("<MouseWheel>", self._wheel, add="+")
        for child in widget.winfo_children():
            self.bind_wheel(child)

    def _wheel(self, event) -> None:
        self.canvas.yview_scroll(int(-event.delta / 120), "units")

    def scroll_to_top(self) -> None:
        self.canvas.yview_moveto(0)


def card(master: tk.Misc, **kwargs) -> tk.Frame:
    return tk.Frame(
        master,
        bg=CARD,
        highlightthickness=1,
        highlightbackground=BORDER,
        bd=0,
        **kwargs,
    )


def hline(master: tk.Misc, bg: str = CARD) -> tk.Frame:
    line = tk.Frame(master, height=1, bg=BORDER)
    line.pack(fill="x", padx=16, pady=10)
    return line


def section(master: tk.Misc, title: str, subtitle: str = "") -> tk.Frame:
    """带标题的白色卡片，返回内容容器。"""
    outer = card(master)
    outer.pack(fill="x", padx=24, pady=8)
    tk.Label(outer, text=title, bg=CARD, fg="#111827", font=(FONT, 12, "bold")).pack(
        anchor="w", padx=16, pady=(14, 2)
    )
    if subtitle:
        tk.Label(outer, text=subtitle, bg=CARD, fg=MUTED, font=(FONT, 9)).pack(
            anchor="w", padx=16, pady=(0, 8)
        )
    body = tk.Frame(outer, bg=CARD)
    body.pack(fill="x", padx=16, pady=(4, 14))
    return body


def labeled_entry(
    master: tk.Misc,
    label: str,
    var: tk.StringVar | None = None,
    width: int = 30,
    bg: str = CARD,
) -> tuple[tk.Frame, ttk.Entry]:
    row = tk.Frame(master, bg=bg)
    row.pack(fill="x", pady=5)
    tk.Label(row, text=label, bg=bg, fg="#374151", width=12, anchor="w", font=(FONT, 10)).pack(
        side="left"
    )
    entry = ttk.Entry(row, textvariable=var, width=width)
    entry.pack(side="left", fill="x", expand=True)
    return row, entry


def status_pill(master: tk.Misc, text: str, color: str, bg: str = CARD) -> tk.Label:
    return tk.Label(
        master,
        text=f"  {text}  ",
        bg=color,
        fg="#ffffff",
        font=(FONT, 9, "bold"),
        padx=6,
        pady=2,
    )
