"""render_creative.py のアイコン/グラフ生成ロジック(純粋なHTML文字列組み立て)の
ユニットテスト。Playwrightは使わない(ブラウザ起動なしで検証できる部分のみ)。"""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))

import render_creative  # noqa: E402


class TestRenderIconHtml(unittest.TestCase):
    def test_known_icon_renders_svg(self):
        result = render_creative._render_icon_html("check", "#1d4ed8", "#e8edf7")
        self.assertIn("<svg", result)
        self.assertIn("#1d4ed8", result)

    def test_unknown_icon_renders_nothing(self):
        self.assertEqual(render_creative._render_icon_html("not_a_real_icon", "#1d4ed8", "#e8edf7"), "")

    def test_none_icon_renders_nothing(self):
        self.assertEqual(render_creative._render_icon_html(None, "#1d4ed8", "#e8edf7"), "")


class TestRenderChartHtml(unittest.TestCase):
    def test_empty_or_none_renders_nothing(self):
        self.assertEqual(render_creative._render_chart_html(None, "#1d4ed8", "#e8edf7"), "")
        self.assertEqual(render_creative._render_chart_html([], "#1d4ed8", "#e8edf7"), "")

    def test_bars_scaled_to_max_value(self):
        data = [{"label": "改善前", "value": 4}, {"label": "改善後", "value": 13}]
        result = render_creative._render_chart_html(data, "#1d4ed8", "#e8edf7")
        self.assertIn("width:100%", result)  # 最大値のバーは100%
        self.assertIn("改善前", result)
        self.assertIn("改善後", result)

    def test_zero_value_renders_zero_width_bar(self):
        data = [{"label": "A", "value": 0}, {"label": "B", "value": 10}]
        result = render_creative._render_chart_html(data, "#1d4ed8", "#e8edf7")
        self.assertIn("width:0%", result)

    def test_label_is_html_escaped(self):
        data = [{"label": "<script>", "value": 1}]
        result = render_creative._render_chart_html(data, "#1d4ed8", "#e8edf7")
        self.assertNotIn("<script>", result)
        self.assertIn("&lt;script&gt;", result)


if __name__ == "__main__":
    unittest.main()
