"""publishing.py の日付スケジュール判定ロジック・エラー分類ロジックのユニットテスト。
ネットワークアクセス・課金なしで実行できる(requestsをモックしAPIは一切呼ばない)。"""
import sys
import unittest
from datetime import timedelta
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))

import publishing  # noqa: E402


class _FakeResponse:
    def __init__(self, status_code: int, payload: dict):
        self.status_code = status_code
        self.ok = status_code < 400
        self._payload = payload
        self.text = str(payload)

    def json(self):
        return self._payload


class TestIsDue(unittest.TestCase):
    def test_empty_value_is_always_due(self):
        self.assertTrue(publishing._is_due(""))

    def test_unparseable_value_is_due(self):
        self.assertTrue(publishing._is_due("来週の月曜"))

    def test_past_date_is_due(self):
        yesterday = (publishing._today_jst() - timedelta(days=1)).isoformat()
        self.assertTrue(publishing._is_due(yesterday))

    def test_today_is_due(self):
        today = publishing._today_jst().isoformat()
        self.assertTrue(publishing._is_due(today))

    def test_future_date_is_not_due(self):
        tomorrow = (publishing._today_jst() + timedelta(days=1)).isoformat()
        self.assertFalse(publishing._is_due(tomorrow))


class TestPossiblyAlreadyPublished(unittest.TestCase):
    """media_publishが「実際には投稿済みなのにエラーを返す」ことが既知のsubcode(2207051)を
    返した場合、通常のエラーとして再試行させてはいけない(重複投稿になるため)。"""

    def _request_side_effect(self, media_publish_response):
        def _side_effect(method, url, **kwargs):
            if url.endswith("/media") and kwargs.get("data", {}).get("is_carousel_item") != "true":
                return _FakeResponse(200, {"id": "creation123"})
            if "is_carousel_item" in kwargs.get("data", {}):
                return _FakeResponse(200, {"id": "child123"})
            if url.endswith("status_code") or "status_code" in kwargs.get("params", {}).get("fields", ""):
                return _FakeResponse(200, {"status_code": "FINISHED"})
            if url.endswith("/media_publish"):
                return media_publish_response
            return _FakeResponse(200, {"id": "media123"})

        return _side_effect

    def test_known_subcode_raises_non_retryable_error(self):
        error_payload = {
            "error": {
                "message": "We restrict certain activity to protect our community.",
                "code": 4,
                "error_subcode": 2207051,
                "fbtrace_id": "abc123",
            }
        }
        with patch("publishing.requests.request") as mock_request:
            mock_request.side_effect = self._request_side_effect(_FakeResponse(400, error_payload))
            with self.assertRaises(publishing.PublishOutcomeUncertain):
                publishing._post_instagram_carousel(["https://example.com/a.jpg"], "caption")

    def test_unknown_subcode_raises_normal_retryable_error(self):
        error_payload = {
            "error": {
                "message": "The media could not be fetched from this URI",
                "code": 100,
                "error_subcode": None,
                "fbtrace_id": "def456",
            }
        }
        with patch("publishing.requests.request") as mock_request:
            mock_request.side_effect = self._request_side_effect(_FakeResponse(400, error_payload))
            with self.assertRaises(publishing.GraphAPIError) as ctx:
                publishing._post_instagram_carousel(["https://example.com/a.jpg"], "caption")
            self.assertNotIsInstance(ctx.exception, publishing.PublishOutcomeUncertain)


if __name__ == "__main__":
    unittest.main()
