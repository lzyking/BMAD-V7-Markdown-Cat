#!/usr/bin/env python3
"""Build a self-contained single-file HTML workshop report.

Merges:
1. Antigravity session transcripts (`transcript_full.jsonl` / `transcript.jsonl`)
2. Milestone decision cards (`docs/workshop-trail/decisions/*.md`)
3. Screenshots (`docs/workshop-trail/screenshots/*.png|jpg|jpeg|webp`),
   resized and WebP-compressed inline as base64 data URIs.
"""

from __future__ import annotations

import argparse
import base64
from dataclasses import dataclass
from datetime import datetime, timezone, timedelta
import html
import io
import json
from pathlib import Path
import re
from typing import Iterable

from PIL import Image

LOCAL_TZ = timezone(timedelta(hours=8))
DEFAULT_MAX_WIDTH = 1400
DEFAULT_WEBP_QUALITY = 80
IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp"}


@dataclass
class TimelineItem:
    """A single chronological event in the workshop report."""

    timestamp: datetime
    kind: str  # "user", "assistant", "decision", "screenshot"
    title: str
    body: str
    phase: str = ""
    meta: str = ""
    image_data_uri: str = ""


def parse_iso_timestamp(raw: str) -> datetime:
    """Parse an ISO-8601 timestamp string and normalize to local timezone."""
    cleaned = raw.strip()
    if cleaned.endswith("Z"):
        cleaned = cleaned[:-1] + "+00:00"
    dt = datetime.fromisoformat(cleaned)
    if dt.tzinfo is None:
        return dt.replace(tzinfo=LOCAL_TZ)
    return dt.astimezone(LOCAL_TZ)


def parse_filename_timestamp(name: str) -> datetime:
    """Extract YYYY-MM-DD-HHMMSS prefix from a filename, or fallback to epoch."""
    match = re.match(r"^(\d{4}-\d{2}-\d{2})-(\d{6})", name)
    if match:
        dt = datetime.strptime(f"{match.group(1)} {match.group(2)}", "%Y-%m-%d %H%M%S")
        return dt.replace(tzinfo=LOCAL_TZ)
    return datetime.now(LOCAL_TZ)


def clean_user_content(text: str) -> str:
    """Strip internal Antigravity XML wrappers from USER_INPUT text."""
    req_match = re.search(r"<USER_REQUEST>\s*(.*?)\s*</USER_REQUEST>", text, re.DOTALL)
    if req_match:
        return req_match.group(1).strip()
    cleaned = re.sub(r"<ADDITIONAL_METADATA>.*?</ADDITIONAL_METADATA>", "", text, flags=re.DOTALL)
    cleaned = re.sub(r"<USER_SETTINGS_CHANGE>.*?</USER_SETTINGS_CHANGE>", "", cleaned, flags=re.DOTALL)
    return cleaned.strip()


def load_session_ids(sessions_file: Path, cli_sessions: list[str]) -> list[str]:
    """Collect unique session IDs from CLI args and sessions.txt."""
    ids: list[str] = []
    if sessions_file.exists():
        for line in sessions_file.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if line and not line.startswith("#") and line not in ids:
                ids.append(line)
    for sid in cli_sessions:
        if sid not in ids:
            ids.append(sid)
    return ids


def load_transcript_items(brain_dir: Path, session_ids: list[str]) -> list[TimelineItem]:
    """Read USER_INPUT and PLANNER_RESPONSE entries from Antigravity logs."""
    items: list[TimelineItem] = []
    for sid in session_ids:
        logs_dir = brain_dir / sid / ".system_generated" / "logs"
        log_path = logs_dir / "transcript_full.jsonl"
        if not log_path.exists():
            log_path = logs_dir / "transcript.jsonl"
        if not log_path.exists():
            print(f"[warn] Transcript not found for session {sid}: {logs_dir}")
            continue

        short_sid = sid[:8]
        for line in log_path.read_text(encoding="utf-8").splitlines():
            if not line.strip():
                continue
            entry = json.loads(line)
            etype = entry.get("type")
            content = (entry.get("content") or "").strip()
            created_at = entry.get("created_at")
            if not created_at or not content:
                continue

            ts = parse_iso_timestamp(created_at)
            if etype == "USER_INPUT":
                cleaned = clean_user_content(content)
                if cleaned:
                    items.append(
                        TimelineItem(
                            timestamp=ts,
                            kind="user",
                            title="用户输入 / 决策",
                            body=cleaned,
                            meta=f"Session {short_sid}",
                        )
                    )
            elif etype == "PLANNER_RESPONSE":
                # Skip intermediate tool-only planner turns without user-facing text
                if entry.get("tool_calls") and not content:
                    continue
                items.append(
                    TimelineItem(
                        timestamp=ts,
                        kind="assistant",
                        title="BMAD / Agent 回复",
                        body=content,
                        meta=f"Session {short_sid}",
                    )
                )
    return items


def parse_frontmatter(text: str) -> tuple[dict[str, str], str]:
    """Parse simple key: value YAML frontmatter from a Markdown file."""
    match = re.match(r"^---\s*\n(.*?)\n---\s*\n(.*)$", text, re.DOTALL)
    if not match:
        return {}, text.strip()
    meta: dict[str, str] = {}
    for line in match.group(1).splitlines():
        if ":" in line:
            key, val = line.split(":", 1)
            meta[key.strip()] = val.strip()
    return meta, match.group(2).strip()


def load_decision_items(decisions_dir: Path) -> list[TimelineItem]:
    """Load milestone decision Markdown cards."""
    items: list[TimelineItem] = []
    if not decisions_dir.exists():
        return items
    for md_file in sorted(decisions_dir.glob("*.md")):
        raw = md_file.read_text(encoding="utf-8")
        meta, body = parse_frontmatter(raw)
        ts = parse_iso_timestamp(meta["timestamp"]) if "timestamp" in meta else parse_filename_timestamp(md_file.name)
        items.append(
            TimelineItem(
                timestamp=ts,
                kind="decision",
                title=meta.get("title", md_file.stem),
                body=body,
                phase=meta.get("phase", ""),
                meta=meta.get("bmad_capability", "Milestone Decision"),
            )
        )
    return items


def encode_image_webp(image_path: Path, max_width: int, quality: int) -> str:
    """Resize image if wider than max_width and encode as base64 WebP data URI."""
    with Image.open(image_path) as img:
        if img.mode not in ("RGB", "RGBA"):
            img = img.convert("RGB")
        if img.width > max_width:
            ratio = max_width / img.width
            new_size = (max_width, int(img.height * ratio))
            img = img.resize(new_size, Image.Resampling.LANCZOS)
        buf = io.BytesIO()
        img.save(buf, format="WEBP", quality=quality, method=6)
        b64 = base64.b64encode(buf.getvalue()).decode("ascii")
        return f"data:image/webp;base64,{b64}"


def load_screenshot_items(screenshots_dir: Path, max_width: int, quality: int) -> list[TimelineItem]:
    """Load and WebP-compress screenshots."""
    items: list[TimelineItem] = []
    if not screenshots_dir.exists():
        return items
    for img_path in sorted(screenshots_dir.iterdir()):
        if img_path.suffix.lower() not in IMAGE_EXTS:
            continue
        ts = parse_filename_timestamp(img_path.name)
        slug = re.sub(r"^\d{4}-\d{2}-\d{2}-\d{6}-?", "", img_path.stem).replace("-", " ").strip()
        title = slug or img_path.name
        data_uri = encode_image_webp(img_path, max_width=max_width, quality=quality)
        items.append(
            TimelineItem(
                timestamp=ts,
                kind="screenshot",
                title=f"界面截屏：{title}",
                body=img_path.name,
                meta="Auto Screenshot (WebP)",
                image_data_uri=data_uri,
            )
        )
    return items


def format_body_html(text: str) -> str:
    """Escape text safely for HTML and preserve line breaks."""
    escaped = html.escape(text)
    return escaped.replace("\n", "<br>\n")


def render_cards(items: Iterable[TimelineItem]) -> str:
    """Render timeline items into HTML card blocks."""
    blocks: list[str] = []
    for item in items:
        ts_str = item.timestamp.strftime("%Y-%m-%d %H:%M:%S")
        badge = {
            "user": "用户输入",
            "assistant": "BMAD / Agent",
            "decision": "里程碑决策",
            "screenshot": "自动截屏",
        }.get(item.kind, item.kind)
        phase_html = f'<span class="tag phase">{html.escape(item.phase)}</span>' if item.phase else ""
        meta_html = f'<span class="tag meta">{html.escape(item.meta)}</span>' if item.meta else ""
        img_html = (
            f'<div class="shot-wrap"><img src="{item.image_data_uri}" alt="{html.escape(item.title)}" loading="lazy"></div>'
            if item.image_data_uri
            else ""
        )
        long_class = " is-long" if len(item.body) > 900 else ""
        blocks.append(
            f"""
            <article class="card kind-{item.kind}{long_class}" data-kind="{item.kind}">
              <header class="card-head">
                <div class="card-tags">
                  <span class="tag kind">{badge}</span>
                  {phase_html}
                  {meta_html}
                </div>
                <time class="ts">{ts_str}</time>
              </header>
              <h3 class="card-title">{html.escape(item.title)}</h3>
              <div class="card-body">{format_body_html(item.body)}</div>
              {img_html}
            </article>
            """
        )
    return "\n".join(blocks)


def build_html(project_title: str, items: list[TimelineItem]) -> str:
    """Assemble the complete self-contained single-file HTML report."""
    counts = {
        "all": len(items),
        "decision": sum(1 for i in items if i.kind == "decision"),
        "screenshot": sum(1 for i in items if i.kind == "screenshot"),
        "user": sum(1 for i in items if i.kind == "user"),
        "assistant": sum(1 for i in items if i.kind == "assistant"),
    }
    cards_html = render_cards(items)
    generated_at = datetime.now(LOCAL_TZ).strftime("%Y-%m-%d %H:%M:%S %Z")
    return f"""<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>{html.escape(project_title)} — BMAD V7 Workshop 全流程记录</title>
  <style>
    :root {{
      --bg: #f6f7fb;
      --card: #ffffff;
      --text: #1e293b;
      --muted: #64748b;
      --border: #e2e8f0;
      --user: #2563eb;
      --assistant: #0f766e;
      --decision: #d97706;
      --screenshot: #7c3aed;
    }}
    * {{ box-sizing: border-box; }}
    body {{
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Microsoft YaHei", sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.65;
    }}
    .topbar {{
      position: sticky;
      top: 0;
      z-index: 10;
      background: rgba(255, 255, 255, 0.94);
      backdrop-filter: blur(8px);
      border-bottom: 1px solid var(--border);
      padding: 16px 24px;
    }}
    .topbar-inner {{
      max-width: 1040px;
      margin: 0 auto;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }}
    h1 {{ margin: 0; font-size: 20px; }}
    .subtitle {{ color: var(--muted); font-size: 13px; }}
    .filters {{ display: flex; flex-wrap: wrap; gap: 8px; }}
    .filter-btn {{
      border: 1px solid var(--border);
      background: #fff;
      color: var(--text);
      padding: 6px 12px;
      border-radius: 999px;
      font-size: 13px;
      cursor: pointer;
    }}
    .filter-btn.active {{
      background: #0f172a;
      color: #fff;
      border-color: #0f172a;
    }}
    .container {{
      max-width: 1040px;
      margin: 24px auto 64px;
      padding: 0 20px;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }}
    .card {{
      background: var(--card);
      border: 1px solid var(--border);
      border-left: 4px solid var(--border);
      border-radius: 12px;
      padding: 16px 20px;
      box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
    }}
    .card.kind-user {{ border-left-color: var(--user); }}
    .card.kind-assistant {{ border-left-color: var(--assistant); }}
    .card.kind-decision {{ border-left-color: var(--decision); background: #fffbeb; }}
    .card.kind-screenshot {{ border-left-color: var(--screenshot); }}
    .card-head {{
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      margin-bottom: 8px;
      flex-wrap: wrap;
    }}
    .card-tags {{ display: flex; flex-wrap: wrap; gap: 6px; }}
    .tag {{
      font-size: 12px;
      padding: 2px 8px;
      border-radius: 6px;
      background: #f1f5f9;
      color: #334155;
      font-weight: 500;
    }}
    .kind-user .tag.kind {{ background: #dbeafe; color: #1d4ed8; }}
    .kind-assistant .tag.kind {{ background: #ccfbf1; color: #0f766e; }}
    .kind-decision .tag.kind {{ background: #fef3c7; color: #b45309; }}
    .kind-screenshot .tag.kind {{ background: #ede9fe; color: #6d28d9; }}
    .ts {{ font-size: 12px; color: var(--muted); font-variant-numeric: tabular-nums; }}
    .card-title {{ margin: 0 0 8px; font-size: 16px; }}
    .card-body {{ font-size: 14px; word-break: break-word; }}
    .card.is-long .card-body {{
      max-height: 260px;
      overflow: hidden;
      position: relative;
    }}
    .card.is-long.expanded .card-body {{ max-height: none; }}
    .expand-btn {{
      margin-top: 8px;
      border: none;
      background: none;
      color: var(--user);
      cursor: pointer;
      padding: 0;
      font-size: 13px;
      font-weight: 500;
    }}
    .shot-wrap {{ margin-top: 12px; }}
    .shot-wrap img {{
      width: 100%;
      height: auto;
      border-radius: 8px;
      border: 1px solid var(--border);
      display: block;
    }}
  </style>
</head>
<body>
  <header class="topbar">
    <div class="topbar-inner">
      <div>
        <h1>{html.escape(project_title)} — BMAD V7 Workshop 全流程</h1>
        <div class="subtitle">生成时间：{generated_at} · 共 {counts['all']} 条记录</div>
      </div>
      <div class="filters">
        <button class="filter-btn active" data-filter="all">全部 ({counts['all']})</button>
        <button class="filter-btn" data-filter="decision">里程碑决策 ({counts['decision']})</button>
        <button class="filter-btn" data-filter="screenshot">界面截屏 ({counts['screenshot']})</button>
        <button class="filter-btn" data-filter="user">用户输入 ({counts['user']})</button>
        <button class="filter-btn" data-filter="assistant">BMAD 回复 ({counts['assistant']})</button>
      </div>
    </div>
  </header>
  <main class="container">
    {cards_html}
  </main>
  <script>
    document.querySelectorAll('.filter-btn').forEach(btn => {{
      btn.addEventListener('click', () => {{
        document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const target = btn.dataset.filter;
        document.querySelectorAll('.card').forEach(card => {{
          card.style.display = (target === 'all' || card.dataset.kind === target) ? '' : 'none';
        }});
      }});
    }});
    document.querySelectorAll('.card.is-long').forEach(card => {{
      const btn = document.createElement('button');
      btn.className = 'expand-btn';
      btn.textContent = '展开全文';
      btn.addEventListener('click', () => {{
        const expanded = card.classList.toggle('expanded');
        btn.textContent = expanded ? '收起内容' : '展开全文';
      }});
      card.appendChild(btn);
    }});
  </script>
</body>
</html>
"""


def main() -> None:
    parser = argparse.ArgumentParser(description="Build single-file BMAD Workshop HTML report.")
    parser.add_argument("--title", default="BMAD V7 - Markdown Cat", help="Report title")
    parser.add_argument("--sessions", nargs="*", default=[], help="Extra Antigravity session IDs")
    parser.add_argument("--max-width", type=int, default=DEFAULT_MAX_WIDTH, help="Max screenshot width")
    parser.add_argument("--quality", type=int, default=DEFAULT_WEBP_QUALITY, help="WebP quality (1-100)")
    parser.add_argument(
        "--output",
        default="docs/workshop-trail/workshop-report.html",
        help="Output single-file HTML path",
    )
    args = parser.parse_args()

    root = Path.cwd()
    trail_dir = root / "docs" / "workshop-trail"
    brain_dir = Path.home() / ".gemini" / "antigravity" / "brain"

    session_ids = load_session_ids(trail_dir / "sessions.txt", args.sessions)
    items: list[TimelineItem] = []
    items.extend(load_transcript_items(brain_dir, session_ids))
    items.extend(load_decision_items(trail_dir / "decisions"))
    items.extend(load_screenshot_items(trail_dir / "screenshots", args.max_width, args.quality))
    items.sort(key=lambda item: item.timestamp)

    output_path = root / args.output
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(build_html(args.title, items), encoding="utf-8")
    size_kb = output_path.stat().st_size / 1024
    print(f"Generated {output_path} ({len(items)} items, {size_kb:.1f} KB)")


if __name__ == "__main__":
    main()
