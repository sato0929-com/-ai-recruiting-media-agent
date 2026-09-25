"""クリエイティブエージェントの出力(レイアウト指示)から、実際の画像・動画を生成する。

AIに画像・動画そのものを生成させるのではなく、共通のHTML/CSSテンプレートに文字を
流し込み、ヘッドレスブラウザ(Playwright)でスクリーンショットを撮る方式にしている。
Remotionは組織の売上規模によっては有料ライセンスが必要になる可能性があるため使わない。

- カルーセル画像(1080x1350): render_carousel()
- Shorts動画(1080x1920、無音): render_shorts_video()(FFmpegが別途必要)
"""
from __future__ import annotations

import html
import os
import shutil
import subprocess
from pathlib import Path

from playwright.sync_api import sync_playwright

CAROUSEL_SIZE = (1080, 1350)
SHORTS_SIZE = (1080, 1920)

# 共通テンプレート(3種類まで運用する想定。agents/05_creative.md 参照)
# 配色は青・シルバー・白を基調とする(2026-09-14変更)。
TEMPLATES = {
    "template_a": {"bg": "#ffffff", "ink": "#0b1f3a", "accent": "#1d4ed8", "accent_soft": "#e8edf7"},
    "template_b": {"bg": "#0b1f3a", "ink": "#f5f7fa", "accent": "#8fb2e8", "accent_soft": "#16305a"},
    "template_c": {"bg": "#eef0f3", "ink": "#0b1f3a", "accent": "#1d4ed8", "accent_soft": "#ffffff"},
}

_FONT_LINK = (
    '<link rel="stylesheet" '
    'href="https://fonts.googleapis.com/css2?family=Shippori+Mincho:wght@700&'
    'family=Noto+Sans+JP:wght@500;700&display=swap">'
)

# カルーセルのスライドに添えられる、シンプルな幾何学図形だけで構成したアイコン一覧
# (viewBox="0 0 100 100" 前提)。{accent} はrender時に実際の色コードへ置換する。
# agents/04_writing.md にこのキー名の一覧を明記しており、原稿エージェントはここにある
# 名前しか指定できない。
_ICONS = {
    "check": (
        '<circle cx="50" cy="50" r="46" fill="none" stroke="{accent}" stroke-width="6"/>'
        '<polyline points="30,52 44,66 72,34" fill="none" stroke="{accent}" stroke-width="8" '
        'stroke-linecap="round" stroke-linejoin="round"/>'
    ),
    "warning": (
        '<polygon points="50,12 92,84 8,84" fill="none" stroke="{accent}" stroke-width="6" '
        'stroke-linejoin="round"/>'
        '<line x1="50" y1="38" x2="50" y2="62" stroke="{accent}" stroke-width="7" stroke-linecap="round"/>'
        '<circle cx="50" cy="74" r="4.5" fill="{accent}"/>'
    ),
    "arrow_up": (
        '<circle cx="50" cy="50" r="46" fill="none" stroke="{accent}" stroke-width="6"/>'
        '<line x1="50" y1="70" x2="50" y2="32" stroke="{accent}" stroke-width="8" stroke-linecap="round"/>'
        '<polyline points="34,48 50,30 66,48" fill="none" stroke="{accent}" stroke-width="8" '
        'stroke-linecap="round" stroke-linejoin="round"/>'
    ),
    "arrow_down": (
        '<circle cx="50" cy="50" r="46" fill="none" stroke="{accent}" stroke-width="6"/>'
        '<line x1="50" y1="30" x2="50" y2="68" stroke="{accent}" stroke-width="8" stroke-linecap="round"/>'
        '<polyline points="34,52 50,70 66,52" fill="none" stroke="{accent}" stroke-width="8" '
        'stroke-linecap="round" stroke-linejoin="round"/>'
    ),
    "search": (
        '<circle cx="44" cy="44" r="28" fill="none" stroke="{accent}" stroke-width="7"/>'
        '<line x1="64" y1="64" x2="86" y2="86" stroke="{accent}" stroke-width="8" stroke-linecap="round"/>'
    ),
    "clock": (
        '<circle cx="50" cy="50" r="46" fill="none" stroke="{accent}" stroke-width="6"/>'
        '<line x1="50" y1="50" x2="50" y2="26" stroke="{accent}" stroke-width="6" stroke-linecap="round"/>'
        '<line x1="50" y1="50" x2="70" y2="58" stroke="{accent}" stroke-width="6" stroke-linecap="round"/>'
    ),
    "people": (
        '<circle cx="34" cy="36" r="14" fill="none" stroke="{accent}" stroke-width="6"/>'
        '<circle cx="68" cy="36" r="14" fill="none" stroke="{accent}" stroke-width="6"/>'
        '<path d="M14,86 C14,64 24,56 34,56 C44,56 54,64 54,86" fill="none" stroke="{accent}" '
        'stroke-width="6" stroke-linecap="round"/>'
        '<path d="M48,86 C48,64 58,56 68,56 C78,56 88,64 88,86" fill="none" stroke="{accent}" '
        'stroke-width="6" stroke-linecap="round"/>'
    ),
    "money": (
        '<circle cx="50" cy="50" r="46" fill="none" stroke="{accent}" stroke-width="6"/>'
        '<text x="50" y="67" font-size="48" font-weight="700" text-anchor="middle" '
        'fill="{accent}" font-family="Noto Sans JP, sans-serif">¥</text>'
    ),
    "idea": (
        '<circle cx="50" cy="42" r="26" fill="none" stroke="{accent}" stroke-width="6"/>'
        '<line x1="40" y1="78" x2="60" y2="78" stroke="{accent}" stroke-width="6" stroke-linecap="round"/>'
        '<line x1="43" y1="88" x2="57" y2="88" stroke="{accent}" stroke-width="6" stroke-linecap="round"/>'
        '<line x1="50" y1="62" x2="50" y2="70" stroke="{accent}" stroke-width="6" stroke-linecap="round"/>'
    ),
    "chart": (
        '<line x1="16" y1="88" x2="88" y2="88" stroke="{accent}" stroke-width="6" stroke-linecap="round"/>'
        '<rect x="26" y="56" width="14" height="32" fill="{accent}"/>'
        '<rect x="48" y="38" width="14" height="50" fill="{accent}"/>'
        '<rect x="70" y="20" width="14" height="68" fill="{accent}"/>'
    ),
}

_CAROUSEL_HTML = """<!doctype html>
<html><head><meta charset="utf-8">{font_link}
<style>
  html,body{{margin:0;padding:0;}}
  body{{
    width:{w}px;height:{h}px;background:{bg};color:{ink};
    font-family:"Noto Sans JP",sans-serif;
    display:flex;flex-direction:column;
    box-sizing:border-box;padding:120px 110px;
  }}
  .eyebrow{{font-size:26px;color:{accent};font-weight:700;letter-spacing:.14em;}}
  .content{{flex:1;display:flex;flex-direction:column;justify-content:center;}}
  .icon-badge{{
    width:96px;height:96px;border-radius:50%;background:{accent_soft};
    display:flex;align-items:center;justify-content:center;margin-bottom:32px;
  }}
  h1{{
    font-family:"Shippori Mincho",serif;font-size:62px;line-height:1.55;
    margin:0;color:{ink};white-space:pre-line;
  }}
  p{{
    font-size:32px;line-height:1.95;margin:48px 0 0;color:{ink};
    white-space:pre-line;
  }}
  .chart{{margin-top:48px;}}
  .chart-row{{display:flex;align-items:center;gap:20px;margin-top:20px;}}
  .chart-label{{width:220px;font-size:26px;color:{ink};}}
  .chart-track{{flex:1;height:32px;background:{accent_soft};border-radius:16px;overflow:hidden;}}
  .chart-bar{{height:100%;background:{accent};border-radius:16px;}}
  .chart-value{{width:90px;text-align:right;font-size:26px;font-weight:700;color:{accent};}}
  .footer{{
    display:flex;justify-content:space-between;align-items:center;
    font-size:22px;color:{accent};padding-top:32px;border-top:1px solid {accent_soft};
  }}
  .pagebox{{
    border:1px solid {accent};color:{accent};border-radius:999px;padding:8px 24px;font-weight:700;
  }}
</style></head>
<body>
  <div class="eyebrow">採用AIメディア</div>
  <div class="content">
    {icon_html}
    <h1>{heading}</h1>
    <p>{body}</p>
    {chart_html}
  </div>
  <div class="footer">
    <span>採用・転職・AI活用の実務メディア</span>
    <span class="pagebox">{slide_no} / {slide_total}</span>
  </div>
</body></html>
"""

# 1枚目(サムネイル)専用テンプレート。フィード上で目に留まることが目的なので、
# アイコンやグラフは入れず、タイポグラフィだけで引きを作る。
_CAROUSEL_COVER_HTML = """<!doctype html>
<html><head><meta charset="utf-8">{font_link}
<style>
  html,body{{margin:0;padding:0;}}
  body{{
    width:{w}px;height:{h}px;background:{bg};color:{ink};
    font-family:"Noto Sans JP",sans-serif;
    display:flex;flex-direction:column;
    box-sizing:border-box;padding:130px 100px;
    position:relative;
  }}
  .accent-bar{{position:absolute;top:0;left:0;right:0;height:14px;background:{accent};}}
  .eyebrow{{font-size:26px;color:{accent};font-weight:700;letter-spacing:.14em;}}
  .content{{flex:1;display:flex;flex-direction:column;justify-content:center;}}
  h1{{
    font-family:"Shippori Mincho",serif;font-size:88px;line-height:1.4;font-weight:700;
    margin:0;color:{ink};white-space:pre-line;
  }}
  .subtitle{{
    font-size:36px;font-weight:700;color:{accent};margin-top:44px;white-space:pre-line;
  }}
  .footer{{font-size:22px;color:{accent};}}
</style></head>
<body>
  <div class="accent-bar"></div>
  <div class="eyebrow">採用AIメディア</div>
  <div class="content">
    <h1>{heading}</h1>
    {subtitle_html}
  </div>
  <div class="footer">採用・転職・AI活用の実務メディア</div>
</body></html>
"""

_SHORTS_FRAME_HTML = """<!doctype html>
<html><head><meta charset="utf-8">{font_link}
<style>
  html,body{{margin:0;padding:0;}}
  body{{
    width:{w}px;height:{h}px;background:{bg};color:{ink};
    font-family:"Noto Sans JP",sans-serif;
    display:flex;align-items:center;justify-content:center;
    box-sizing:border-box;padding:160px 130px;
  }}
  p{{
    font-family:"Shippori Mincho",serif;font-size:68px;line-height:1.7;
    text-align:center;color:{ink};white-space:pre-line;
  }}
  .accent-bar{{
    position:absolute;top:0;left:0;right:0;height:6px;background:{accent};
  }}
</style></head>
<body>
  <div class="accent-bar"></div>
  <p>{text}</p>
</body></html>
"""


def _render_icon_html(icon_name: str | None, accent: str, accent_soft: str) -> str:
    """スライドのiconキー(_ICONSのいずれか)を、色付きバッジのSVGに変換する。
    未指定・未知の名前の場合は何も表示しない(スライドが崩れないようにするため)。"""
    if not icon_name or icon_name not in _ICONS:
        return ""
    inner = _ICONS[icon_name].format(accent=accent)
    return (
        f'<div class="icon-badge" style="background:{accent_soft};">'
        f'<svg viewBox="0 0 100 100" width="64" height="64">{inner}</svg></div>'
    )


def _render_chart_html(chart_data: list[dict] | None, accent: str, accent_soft: str) -> str:
    """[{"label": str, "value": number}, ...] を、最大値を100%とした横棒グラフのHTMLにする。
    データが無ければ何も表示しない。"""
    if not chart_data:
        return ""
    max_value = max((item.get("value", 0) or 0 for item in chart_data), default=0) or 1
    rows = []
    for item in chart_data:
        value = item.get("value", 0) or 0
        pct = max(4, round(value / max_value * 100)) if value > 0 else 0
        rows.append(
            '<div class="chart-row">'
            f'<span class="chart-label">{html.escape(str(item.get("label", "")))}</span>'
            f'<div class="chart-track" style="background:{accent_soft};">'
            f'<div class="chart-bar" style="width:{pct}%;background:{accent};"></div></div>'
            f'<span class="chart-value">{html.escape(str(item.get("value", "")))}</span>'
            "</div>"
        )
    return f'<div class="chart">{"".join(rows)}</div>'


def _find_ffmpeg() -> str:
    found = shutil.which("ffmpeg")
    if found:
        return found
    # このClaude Code開発環境ではPlaywrightに同梱されたffmpegが使える。
    # GitHub Actions(ubuntu-latest)には標準でffmpegが入っているため、通常はshutil.whichで見つかる。
    fallback = Path("/opt/pw-browsers")
    if fallback.exists():
        for candidate in fallback.glob("ffmpeg-*/ffmpeg-linux"):
            return str(candidate)
    raise RuntimeError("ffmpegが見つかりません。`apt-get install ffmpeg` 等でインストールしてください。")


def _pinned_chromium_executable() -> str | None:
    """このClaude Code開発環境のように、pipのplaywrightパッケージが期待する
    ブラウザのリビジョンと、あらかじめ用意されたブラウザのリビジョンがずれている場合の
    救済策。GitHub Actions上では `playwright install` でリビジョンが一致するため通常は不要。"""
    base = Path("/opt/pw-browsers")
    if not base.exists():
        return None
    for candidate in base.glob("chromium-*/chrome-linux/chrome"):
        return str(candidate)
    return None


def _launch_kwargs() -> dict:
    """開発環境のようにHTTPSプロキシ経由でしか外部(Googleフォント等)に出られない場合、
    ChromiumはHTTPS_PROXY環境変数を自動では見ないため、明示的に渡す。
    GitHub Actions等プロキシのない環境では何も渡さない。"""
    proxy_url = os.environ.get("HTTPS_PROXY") or os.environ.get("https_proxy")
    if proxy_url:
        return {"proxy": {"server": proxy_url}}
    return {}


def _screenshot_html(
    html_content: str, size: tuple[int, int], output_path: Path, image_type: str = "png"
) -> None:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    launch_kwargs = _launch_kwargs()
    with sync_playwright() as p:
        try:
            browser = p.chromium.launch(**launch_kwargs)
        except Exception:
            executable_path = _pinned_chromium_executable()
            if not executable_path:
                raise
            browser = p.chromium.launch(executable_path=executable_path, **launch_kwargs)
        page = browser.new_page(viewport={"width": size[0], "height": size[1]})
        page.set_content(html_content, wait_until="networkidle")
        if image_type == "jpeg":
            page.screenshot(path=str(output_path), type="jpeg", quality=92)
        else:
            page.screenshot(path=str(output_path))
        browser.close()


def render_carousel(slides: list[dict], output_dir: Path, template: str = "template_a") -> list[Path]:
    """slides: [{"heading": str, "body": str, "icon": str?, "chart": list?}, ...]
    -> 生成したJPEGファイルパスの一覧

    1枚目は必ずサムネイル用の専用レイアウト(タイポグラフィのみ、アイコン/グラフなし)で
    描画する(agents/04_writing.md で1枚目=表紙・フックタイトルと定義しているため)。
    Instagram Graph APIの画像投稿はJPEG形式のみ受け付けるため、PNGではなくJPEGで出力する。
    """
    colors = TEMPLATES[template]
    output_dir = Path(output_dir)
    paths = []
    for i, slide in enumerate(slides, start=1):
        if i == 1:
            subtitle_html = f'<div class="subtitle">{html.escape(slide["body"])}</div>' if slide.get("body") else ""
            content = _CAROUSEL_COVER_HTML.format(
                font_link=_FONT_LINK,
                w=CAROUSEL_SIZE[0],
                h=CAROUSEL_SIZE[1],
                bg=colors["bg"],
                ink=colors["ink"],
                accent=colors["accent"],
                heading=html.escape(slide["heading"]),
                subtitle_html=subtitle_html,
            )
        else:
            icon_html = _render_icon_html(slide.get("icon"), colors["accent"], colors["accent_soft"])
            chart_html = _render_chart_html(slide.get("chart"), colors["accent"], colors["accent_soft"])
            content = _CAROUSEL_HTML.format(
                font_link=_FONT_LINK,
                w=CAROUSEL_SIZE[0],
                h=CAROUSEL_SIZE[1],
                bg=colors["bg"],
                ink=colors["ink"],
                accent=colors["accent"],
                accent_soft=colors["accent_soft"],
                icon_html=icon_html,
                heading=html.escape(slide["heading"]),
                body=html.escape(slide["body"]),
                chart_html=chart_html,
                slide_no=i,
                slide_total=len(slides),
            )
        out_path = output_dir / f"slide_{i:02d}.jpg"
        _screenshot_html(content, CAROUSEL_SIZE, out_path, image_type="jpeg")
        paths.append(out_path)
    return paths


def render_shorts_video(
    caption_chunks: list[dict], output_path: Path, template: str = "template_a", fps: int = 30
) -> Path:
    """caption_chunks: [{"text": str, "duration_sec": number}, ...] -> 生成したmp4のパス"""
    colors = TEMPLATES[template]
    output_path = Path(output_path)
    frame_dir = output_path.parent / f"{output_path.stem}_frames"
    frame_dir.mkdir(parents=True, exist_ok=True)

    frame_paths = []
    for i, chunk in enumerate(caption_chunks, start=1):
        content = _SHORTS_FRAME_HTML.format(
            font_link=_FONT_LINK,
            w=SHORTS_SIZE[0],
            h=SHORTS_SIZE[1],
            bg=colors["bg"],
            ink=colors["ink"],
            accent=colors["accent"],
            text=html.escape(chunk["text"]),
        )
        frame_path = frame_dir / f"frame_{i:03d}.png"
        _screenshot_html(content, SHORTS_SIZE, frame_path)
        frame_paths.append((frame_path, chunk.get("duration_sec", 3)))

    concat_file = frame_dir / "concat.txt"
    with open(concat_file, "w", encoding="utf-8") as f:
        for frame_path, duration in frame_paths:
            f.write(f"file '{frame_path.resolve()}'\n")
            f.write(f"duration {duration}\n")
        # ffmpeg concatの仕様上、最後のファイルはdurationが無視されるため同じ画像をもう一度書く。
        if frame_paths:
            f.write(f"file '{frame_paths[-1][0].resolve()}'\n")

    ffmpeg = _find_ffmpeg()
    subprocess.run(
        [
            ffmpeg, "-y", "-f", "concat", "-safe", "0", "-i", str(concat_file),
            "-vf", f"fps={fps},format=yuv420p",
            "-movflags", "+faststart",
            str(output_path),
        ],
        check=True,
        capture_output=True,
    )
    return output_path
