# -*- coding: utf-8 -*-
"""
发送周报后端（由原「发送周报.py」搬迁改造）。

流程与原脚本一致：读 <base_dir>/<周期>/ 下的周报 xlsx -> 生成 HTML 表格 ->
写入剪贴板 -> 唤起 Foxmail 写信窗口（正文用 Ctrl+V 粘贴）。

数据目录由外部传入(base_dir)，不再依赖脚本所在位置。
供 ToDoList 页面通过子进程调用，无交互。单独测试：
    python send_report.py --base-dir "..." --week 26.12.14-26.12.18 --to a@b.com
"""
from __future__ import annotations

import argparse
import html
import json
import os
import re
import subprocess
import sys
import time
import urllib.parse
from datetime import date, datetime, timedelta
from pathlib import Path

from openpyxl import load_workbook

if sys.stdout and hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

DEFAULT_BASE_DIR = Path("周报")
DEFAULT_FOXMAIL = Path("Foxmail.exe")
NAME = "本人"
DEFAULT_SUBJECT = "本周周报"

COLS = [
    ("项目名称", 90),
    ("工作类型", 70),
    ("工作需求", 190),
    ("计划完成时间", 95),
    ("完成情况", 65),
]
DETAIL_HEAD = "本周工作情况详细说明（可按具体工作内容罗列）"

BASE = ("border:1px solid #7F7F7F;padding:4px 6px;"
        "font-family:微软雅黑,宋体,sans-serif;font-size:10.5pt;")
HEAD = BASE + "background:#F2F2F2;font-weight:bold;text-align:center;vertical-align:middle;"


def fmt_short(d: date) -> str:
    return f"{d.year % 100}.{d.month}.{d.day}"


def this_period(today: date | None = None) -> str:
    today = today or date.today()
    mon = today - timedelta(days=today.weekday())
    return f"{fmt_short(mon)}-{fmt_short(mon + timedelta(days=4))}"


def parse_period(name: str):
    parts = name.split("-")
    if len(parts) != 2:
        return None
    try:
        a = tuple(int(x) for x in parts[0].split("."))
        b = tuple(int(x) for x in parts[1].split("."))
    except ValueError:
        return None
    return (a, b) if len(a) == 3 and len(b) == 3 else None


def find_week_folder(base_dir: Path, want: str):
    base_dir = Path(base_dir)
    exact = base_dir / want
    if exact.is_dir():
        return exact, True
    cands = [(parse_period(d.name), d) for d in base_dir.iterdir()
             if d.is_dir() and parse_period(d.name)]
    cands.sort(key=lambda x: x[0])
    if not cands:
        raise FileNotFoundError("在 {} 下找不到任何形如 26.12.14-26.12.18 的周期文件夹".format(base_dir))
    return cands[-1][1], False


def find_xlsx(folder: Path, period: str, override: str | None = None) -> Path:
    if override:
        p = Path(override)
        if not p.is_file():
            raise FileNotFoundError("--xlsx 指定的文件不存在：" + str(p))
        return p
    exact = folder / f"{period}-{NAME}-周报.xlsx"
    if exact.is_file():
        return exact
    cands = [p for p in folder.iterdir()
             if p.suffix.lower() == ".xlsx" and not p.name.startswith("~$")]
    if len(cands) == 1:
        return cands[0]
    if len(cands) > 1:
        named = [p for p in cands if NAME in p.name]
        if len(named) == 1:
            return named[0]
        raise FileNotFoundError("{} 里有多个 xlsx，无法确定发送哪个".format(folder.name))
    raise FileNotFoundError("{} 里没找到 xlsx".format(folder))


def fmt_val(v) -> str:
    if v is None:
        return ""
    if isinstance(v, (datetime, date)):
        return v.strftime("%Y-%m-%d")
    if isinstance(v, float) and v.is_integer():
        return str(int(v))
    return str(v).strip()


def _numfmt_id(cell) -> int:
    try:
        return int(cell._style.numFmtId)
    except Exception:
        return -1


def _short_date_pattern() -> str:
    try:
        import ctypes
        LOCALE_SSHORTDATE, LOCALE_USER_DEFAULT = 0x1F, 0x400
        buf = ctypes.create_unicode_buffer(128)
        if ctypes.windll.kernel32.GetLocaleInfoW(
                LOCALE_USER_DEFAULT, LOCALE_SSHORTDATE, buf, len(buf)):
            return buf.value
    except Exception:
        pass
    return "yyyy/M/d"


def _render_date(v, fmt: str) -> str:
    parts = re.findall(r"(yyyy|yy|mmmm|mmm|mm|m|dd|d)", fmt, flags=re.I)
    seps = [x.replace('"', "") for x in re.findall(r"[^A-Za-z0-9]+", fmt)]
    if not parts:
        return v.strftime("%Y-%m-%d")
    table = {"yyyy": "%Y", "yy": "%y", "mmmm": "%B", "mmm": "%b",
             "mm": "%m", "m": "%m", "dd": "%d", "d": "%d"}
    out = []
    for i, p in enumerate(parts):
        out.append(v.strftime(table.get(p.lower(), "%m")))
        if i < len(parts) - 1:
            out.append(seps[i] if i < len(seps) else "")
    return "".join(out)


def _decimals(fmt: str) -> int:
    m = re.search(r"\.(0+|#+)", fmt)
    return len(m.group(1)) if m else 0


def _render_number(v, fmt: str) -> str:
    if "%" in fmt:
        return f"{v * 100:.{_decimals(fmt.split('%')[0])}f}%"
    if re.search(r"[A-Za-z]", fmt.replace("General", "")):
        return fmt_val(v)
    if fmt.strip().lower() in ("", "general", "@", "g/通用格式"):
        return fmt_val(v)
    digits = _decimals(fmt)
    return f"{v:,.{digits}f}" if "," in fmt else f"{v:.{digits}f}"


def fmt_cell(cell) -> str:
    v = cell.value
    if v is None:
        return ""
    if isinstance(v, bool):
        return "TRUE" if v else "FALSE"
    fmt = str(cell.number_format or "General").split(";")[0].strip()
    if isinstance(v, (datetime, date)):
        if _numfmt_id(cell) in (14, 22):
            fmt = _short_date_pattern()
        return _render_date(v, fmt)
    if isinstance(v, (int, float)):
        return _render_number(v, fmt)
    return fmt_val(v)


def read_report(path: Path) -> dict:
    wb = load_workbook(path, data_only=True)
    ws = wb.active
    f = {name: fmt_cell(ws[addr]) for name, addr in
         (("项目名称", "A2"), ("工作类型", "B2"), ("工作需求", "C2"),
          ("计划完成时间", "D2"), ("完成情况", "E2"))}
    details = []
    for r in range(2, ws.max_row + 1):
        s = fmt_cell(ws.cell(row=r, column=6)).strip()
        if s:
            details.append(s)
    f["详细说明"] = details
    return f


def esc(s) -> str:
    s = str(s).replace("\r\n", "\n").replace("\r", "\n")
    return html.escape(s, quote=False).replace("\t", "&nbsp;" * 4).replace("\n", "<br>")


def build_html(f: dict) -> str:
    details = f["详细说明"] or [""]
    n = len(details)
    out = ['<table border="1" cellspacing="0" cellpadding="4" '
           'style="border-collapse:collapse;' + BASE + '">']
    out.append("<tr>")
    for name, w in COLS:
        out.append(f'<td style="{HEAD}width:{w}px;">{esc(name)}</td>')
    out.append(f'<td style="{HEAD}">{esc(DETAIL_HEAD)}</td>')
    out.append("</tr>")
    for i, d in enumerate(details):
        out.append("<tr>")
        if i == 0:
            for name, w in COLS:
                out.append(f'<td rowspan="{n}" style="{BASE}'
                           f'vertical-align:middle;width:{w}px;">{esc(f[name])}</td>')
        out.append(f'<td style="{BASE}vertical-align:top;">{esc(d)}</td>')
        out.append("</tr>")
    out.append("</table>")
    return "".join(out)


def build_text(f: dict) -> str:
    lines = [f"{name}：{f[name]}" for name, _ in COLS]
    lines += ["", DETAIL_HEAD]
    lines += f["详细说明"]
    return "\n".join(lines)


def normalize_newlines(text: str) -> str:
    return (text.replace("\r\n", "\n").replace("\r", "\n")
            .replace("\n", "\r\n"))


def to_clipboard_text(text: str) -> bool:
    try:
        import win32clipboard
        win32clipboard.OpenClipboard()
        try:
            win32clipboard.EmptyClipboard()
            win32clipboard.SetClipboardData(win32clipboard.CF_UNICODETEXT, text)
        finally:
            win32clipboard.CloseClipboard()
        return True
    except Exception:
        return False


def to_clipboard_html(html_fragment: str, plain_text: str = "") -> bool:
    try:
        import win32clipboard
    except ImportError:
        return to_clipboard_text(plain_text or html_fragment)

    prefix = "<html><body>\r\n<!--StartFragment-->"
    suffix = "<!--EndFragment-->\r\n</body></html>"
    header_fmt = ("Version:0.9\r\n"
                  "StartHTML:{:010d}\r\n"
                  "EndHTML:{:010d}\r\n"
                  "StartFragment:{:010d}\r\n"
                  "EndFragment:{:010d}\r\n")
    start_html = len(header_fmt.format(0, 0, 0, 0).encode("utf-8"))
    start_frag = start_html + len(prefix.encode("utf-8"))
    end_frag = start_frag + len(html_fragment.encode("utf-8"))
    end_html = end_frag + len(suffix.encode("utf-8"))
    header = header_fmt.format(start_html, end_html, start_frag, end_frag)
    payload = (header + prefix + html_fragment + suffix).encode("utf-8")

    try:
        win32clipboard.OpenClipboard()
        try:
            win32clipboard.EmptyClipboard()
            cf_html = win32clipboard.RegisterClipboardFormat("HTML Format")
            win32clipboard.SetClipboardData(cf_html, payload)
            if plain_text:
                win32clipboard.SetClipboardData(win32clipboard.CF_UNICODETEXT, plain_text)
        finally:
            win32clipboard.CloseClipboard()
        return True
    except Exception:
        return to_clipboard_text(plain_text or html_fragment)


def build_url(to, cc, bcc, subject, body, encoding="utf-8") -> str:
    def q(s: str) -> str:
        return urllib.parse.quote(s, safe="", encoding=encoding, errors="replace")
    params = []
    if cc:
        params.append("cc=" + ",".join(q(x) for x in cc))
    if bcc:
        params.append("bcc=" + ",".join(q(x) for x in bcc))
    params.append("subject=" + q(subject or ""))
    if body:
        params.append("body=" + q(body))
    return "mailto:" + ",".join(q(x) for x in to) + "?" + "&".join(params)


_SWP_NOSIZE = 0x0001
_SWP_NOMOVE = 0x0002
_SWP_SHOWWINDOW = 0x0040
_SW_RESTORE = 9
_HWND_TOP = 0
_HWND_TOPMOST = -1
_VK_MENU = 0x12
_KEYEVENTF_KEYUP = 0x0002


def _allow_foreground() -> None:
    try:
        import ctypes
        ctypes.windll.user32.AllowSetForegroundWindow(-1)
    except Exception:
        pass


def _enum_top_windows() -> dict:
    import ctypes
    from ctypes import wintypes
    u32 = ctypes.windll.user32
    out = {}

    @ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
    def cb(hwnd, _lparam):
        if not u32.IsWindowVisible(hwnd):
            return True
        n = u32.GetWindowTextLengthW(hwnd)
        if n <= 0:
            return True
        buf = ctypes.create_unicode_buffer(n + 1)
        u32.GetWindowTextW(hwnd, buf, n + 1)
        out[hwnd] = buf.value
        return True

    u32.EnumWindows(cb, 0)
    return out


def _exe_basename(pid: int) -> str:
    import ctypes
    from ctypes import wintypes
    PROCESS_QUERY_LIMITED_INFORMATION = 0x1000
    k32 = ctypes.windll.kernel32
    h = k32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, False, pid)
    if not h:
        return ""
    try:
        size = wintypes.DWORD(1024)
        buf = ctypes.create_unicode_buffer(size.value)
        if not k32.QueryFullProcessImageNameW(h, 0, buf, ctypes.byref(size)):
            return ""
        return buf.value.replace("/", "\\").rsplit("\\", 1)[-1].lower()
    finally:
        k32.CloseHandle(h)


def wait_compose_window(before: dict, timeout: float = 20.0) -> int:
    import ctypes
    from ctypes import wintypes
    u32 = ctypes.windll.user32
    deadline = time.time() + max(timeout, 1.0)
    while time.time() < deadline:
        for hwnd, title in _enum_top_windows().items():
            if hwnd in before:
                continue
            if "写邮件" not in title and "写信" not in title:
                continue
            pid = wintypes.DWORD()
            u32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
            if "foxmail" in _exe_basename(pid.value):
                return hwnd
        time.sleep(0.2)
    return 0


def force_foreground(hwnd: int, always_on_top: bool = False) -> bool:
    import ctypes
    u32 = ctypes.windll.user32
    k32 = ctypes.windll.kernel32

    u32.ShowWindow(hwnd, _SW_RESTORE)
    u32.SetWindowPos(hwnd, _HWND_TOP, 0, 0, 0, 0,
                     _SWP_NOSIZE | _SWP_NOMOVE | _SWP_SHOWWINDOW)
    ok = bool(u32.SetForegroundWindow(hwnd))
    if not ok:
        u32.keybd_event(_VK_MENU, 0, 0, 0)
        u32.keybd_event(_VK_MENU, 0, _KEYEVENTF_KEYUP, 0)
        ok = bool(u32.SetForegroundWindow(hwnd))
    if not ok:
        fg = u32.GetForegroundWindow()
        tid_fg = u32.GetWindowThreadProcessId(fg, None) if fg else 0
        tid_me = k32.GetCurrentThreadId()
        if tid_fg and tid_fg != tid_me and u32.AttachThreadInput(tid_me, tid_fg, True):
            try:
                u32.BringWindowToTop(hwnd)
                ok = bool(u32.SetForegroundWindow(hwnd))
            finally:
                u32.AttachThreadInput(tid_me, tid_fg, False)
    if always_on_top:
        u32.SetWindowPos(hwnd, _HWND_TOPMOST, 0, 0, 0, 0,
                         _SWP_NOSIZE | _SWP_NOMOVE | _SWP_SHOWWINDOW)
    return ok


def open_in_foxmail(url: str, foxmail_exe=DEFAULT_FOXMAIL) -> str:
    _allow_foreground()
    if not Path(foxmail_exe).is_file():
        raise FileNotFoundError("找不到 Foxmail.exe：" + str(foxmail_exe))
    subprocess.Popen([str(foxmail_exe), url])
    return "直接调用 Foxmail.exe"


def run(base_dir=DEFAULT_BASE_DIR, week=None, subject=DEFAULT_SUBJECT,
        to=None, cc=None, foxmail_exe=DEFAULT_FOXMAIL, activate=True):
    base_dir = Path(base_dir)
    period = week or this_period()
    folder, exact = find_week_folder(base_dir, period)
    xlsx = find_xlsx(folder, folder.name)
    f = read_report(xlsx)

    html_body = build_html(f)
    text_body = normalize_newlines(build_text(f))
    clip_ok = to_clipboard_html(html_body, text_body)

    to = [x.strip() for x in (to or []) if x and x.strip()]
    cc = [x.strip() for x in (cc or []) if x and x.strip()]
    if not to:
        raise ValueError("没有收件人，请在页面或配置里设置收件人")

    url = build_url(to, cc, None, subject, "")
    before = {} if not activate else _enum_top_windows()
    how = open_in_foxmail(url, foxmail_exe)

    focused = False
    if activate:
        hwnd = wait_compose_window(before, 20.0)
        if hwnd:
            focused = force_foreground(hwnd)

    return {
        "ok": True,
        "folder": str(folder),
        "xlsx": str(xlsx),
        "clipboard": clip_ok,
        "how": how,
        "focused": focused,
        "detailCount": len(f["详细说明"]),
    }


def main():
    ap = argparse.ArgumentParser(description="读周报 xlsx 并唤起 Foxmail")
    ap.add_argument("--base-dir", default=str(DEFAULT_BASE_DIR))
    ap.add_argument("--week")
    ap.add_argument("-s", "--subject", default=DEFAULT_SUBJECT)
    ap.add_argument("-t", "--to", action="append")
    ap.add_argument("--cc", action="append")
    ap.add_argument("--foxmail", default=str(DEFAULT_FOXMAIL))
    args = ap.parse_args()
    try:
        res = run(args.base_dir, args.week, args.subject, args.to, args.cc, args.foxmail)
        print(json.dumps(res, ensure_ascii=False))
    except Exception as exc:
        print(json.dumps({"ok": False, "error": str(exc)}, ensure_ascii=False))
        sys.exit(1)


if __name__ == "__main__":
    main()
