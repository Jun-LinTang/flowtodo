# -*- coding: utf-8 -*-
r"""
周报 Excel 生成后端（由原「生成周报.py」搬迁改造）。

数据与结果目录由外部传入(base_dir)，默认仍指向原周报目录；
模板固定读取 <base_dir>/样例/周报.xlsx，输出 <base_dir>/<周期>/<周期>-<姓名>-周报.xlsx。

供 ToDoList 页面通过子进程调用，无交互。也支持单独测试：
    python build_report.py --base-dir "<周报目录>" --payload payload.json
payload.json 见 payload 说明，或 --payload - 从 stdin 读取。
"""
import json
import sys
from datetime import date
from pathlib import Path

from openpyxl import load_workbook
from openpyxl.styles import Alignment, Border, PatternFill, Side

if sys.stdout and hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

DEFAULT_BASE_DIR = Path("周报")
NAME = "本人"


def fmt_short(d):
    return "{}.{}.{}".format(str(d.year)[2:], d.month, d.day)


def parse_date(s):
    for ch in ("年", "月"):
        s = s.replace(ch, ".")
    s = s.strip().replace("-", ".").replace("/", ".").replace("日", "")
    parts = [p for p in s.split(".") if p]
    nums = [int(p) for p in parts]
    if len(nums) == 3:
        y, m, d = nums
        if y < 100:
            y += 2000
    elif len(nums) == 2:
        y, m, d = date.today().year, nums[0], nums[1]
    elif len(nums) == 1:
        t = date.today()
        y, m, d = t.year, t.month, nums[0]
    else:
        raise ValueError("无法识别日期: " + s)
    return date(y, m, d)


def build_report(start, end, project, worktype, demand, plan_date, done,
                 items, out_path, template_path):
    template_path = Path(template_path)
    if not template_path.exists():
        raise FileNotFoundError("模板不存在: " + str(template_path))

    wb = load_workbook(template_path)
    ws = wb.active
    n = len(items)
    row_count = max(n, 6)
    last_row = row_count + 1

    for rng in list(ws.merged_cells.ranges):
        ws.unmerge_cells(str(rng))

    if n > 6:
        ws.insert_rows(8, n - 6)

    thin = Side(style="thin")
    border = Border(left=thin, right=thin, top=thin, bottom=thin)
    center = Alignment(horizontal="center", vertical="center", wrap_text=True)
    left_wrap = Alignment(vertical="center", wrap_text=True)
    white = PatternFill("solid", fgColor="FFFFFF")
    for r in range(2, last_row + 1):
        for col in "ABCDE":
            c = ws[col + str(r)]
            c.border, c.alignment, c.fill = border, center, white
        c = ws["F" + str(r)]
        c.border = Border(
            left=thin, right=thin,
            top=thin if r == 2 else None,
            bottom=thin if r == last_row else None,
        )
        c.alignment, c.fill = left_wrap, white

    for r in range(2, last_row + 1):
        ws["F" + str(r)].value = None
    ws["A2"] = project
    ws["B2"] = worktype
    ws["C2"] = demand
    ws["D2"] = plan_date
    ws["E2"] = done
    for i, item in enumerate(items):
        ws.cell(row=2 + i, column=6, value=item)

    for col in "ABCDE":
        ws.merge_cells("{}2:{}{}".format(col, col, last_row))

    for r in range(2, last_row + 1):
        if r in ws.row_dimensions:
            ws.row_dimensions[r].height = None

    out_path = Path(out_path)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    wb.save(out_path)
    return out_path


def run(payload, base_dir=DEFAULT_BASE_DIR):
    base_dir = Path(base_dir)
    start = parse_date(payload["start"])
    end = parse_date(payload["end"])
    period_str = fmt_short(start) + "-" + fmt_short(end)
    name = payload.get("name") or NAME
    items = payload.get("items") or []
    if not items:
        raise ValueError("详细说明不能为空")
    done = float(payload.get("done", 1))
    plan_date = parse_date(payload["plan_date"]) if payload.get("plan_date") else end

    folder = base_dir / period_str
    out_path = folder / "{}-{}-周报.xlsx".format(period_str, name)
    template = base_dir / "样例" / "周报.xlsx"
    build_report(start, end, payload.get("project", ""), payload.get("worktype", ""),
                 payload.get("demand", ""), plan_date, done, items, out_path, template)
    return {"ok": True, "path": str(out_path), "period": period_str}


def main():
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument("--base-dir", default=str(DEFAULT_BASE_DIR))
    ap.add_argument("--payload", required=True, help="payload JSON 文件路径，'-' 表示 stdin")
    args = ap.parse_args()
    try:
        if args.payload == "-":
            payload = json.loads(sys.stdin.read())
        else:
            payload = json.loads(Path(args.payload).read_text(encoding="utf-8-sig"))
        print(json.dumps(run(payload, args.base_dir), ensure_ascii=False))
    except Exception as exc:
        print(json.dumps({"ok": False, "error": str(exc)}, ensure_ascii=False))
        sys.exit(1)


if __name__ == "__main__":
    main()
