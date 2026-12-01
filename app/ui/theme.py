"""配色、字体与 ttk 样式。"""
from __future__ import annotations

import tkinter as tk
from tkinter import ttk

FONT = "Microsoft YaHei UI"

BG = "#f5f6f8"
CARD = "#ffffff"
INK = "#1f2937"
MUTED = "#6b7280"
BORDER = "#e4e7ec"
PRIMARY = "#2563eb"
PRIMARY_DARK = "#1d4ed8"
SIDEBAR = "#1e2430"
SIDEBAR_HOVER = "#2a3344"
SIDEBAR_ACTIVE = "#35405a"
DANGER = "#dc2626"
OK = "#059669"
WARN = "#d97706"


def setup_style(root: tk.Misc) -> None:
    style = ttk.Style(root)
    try:
        style.theme_use("clam")
    except tk.TclError:
        pass

    base = (FONT, 10)
    style.configure(".", font=base, background=BG, foreground=INK)
    style.configure("TFrame", background=BG)
    style.configure("Card.TFrame", background=CARD)
    style.configure("TLabel", background=BG, foreground=INK)
    style.configure("Card.TLabel", background=CARD, foreground=INK)
    style.configure("Muted.TLabel", background=BG, foreground=MUTED, font=(FONT, 9))
    style.configure("CardMuted.TLabel", background=CARD, foreground=MUTED, font=(FONT, 9))
    style.configure("H1.TLabel", background=BG, foreground=INK, font=(FONT, 20, "bold"))
    style.configure("H2.TLabel", background=BG, foreground=INK, font=(FONT, 12, "bold"))
    style.configure("CardH2.TLabel", background=CARD, foreground=INK, font=(FONT, 12, "bold"))

    style.configure(
        "Primary.TButton",
        background=PRIMARY,
        foreground="#ffffff",
        borderwidth=0,
        padding=(14, 8),
        font=(FONT, 10, "bold"),
    )
    style.map(
        "Primary.TButton",
        background=[("active", PRIMARY_DARK), ("disabled", "#aec4ef")],
        foreground=[("disabled", "#ffffff")],
    )
    style.configure("TButton", background=CARD, foreground=INK, borderwidth=1, padding=(12, 6))
    style.map(
        "TButton",
        background=[("active", "#eef1f6"), ("disabled", "#f1f2f5")],
        foreground=[("disabled", "#9aa1ad")],
    )
    style.configure("Ghost.TButton", background=BG, foreground=INK, borderwidth=0, padding=(10, 6))
    style.map("Ghost.TButton", background=[("active", "#e8ebf1")])
    style.configure("Danger.TButton", background="#fdecec", foreground="#b91c1c", padding=(12, 6))
    style.map("Danger.TButton", background=[("active", "#fbd5d5")])

    style.configure(
        "Treeview",
        background=CARD,
        fieldbackground=CARD,
        foreground=INK,
        rowheight=34,
        borderwidth=0,
        font=(FONT, 10),
    )
    style.configure(
        "Treeview.Heading",
        background="#eef1f5",
        foreground="#475467",
        font=(FONT, 9, "bold"),
        relief="flat",
        padding=(8, 6),
    )
    style.map("Treeview", background=[("selected", "#e8f0fe")], foreground=[("selected", INK)])

    style.configure("TEntry", fieldbackground="#ffffff", bordercolor=BORDER, padding=6)
    style.configure("TCombobox", fieldbackground="#ffffff", padding=4)
    style.configure("TCheckbutton", background=BG, foreground=INK)
    style.configure("Card.TCheckbutton", background=CARD, foreground=INK)
    style.configure("TRadiobutton", background=BG, foreground=INK)
    style.configure("TSpinbox", padding=4)
    style.configure("TNotebook", background=BG, borderwidth=0)
    style.configure("TNotebook.Tab", padding=(16, 8), font=(FONT, 10))
