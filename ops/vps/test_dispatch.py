import json
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

import dispatch


NOW = datetime(2026, 12, 14, 6, 9, tzinfo=timezone.utc)


def run(minutes, status="completed", conclusion="success"):
    created = NOW - timedelta(minutes=minutes)
    return dict(created_at=created.isoformat(), status=status, conclusion=conclusion)


class TimerTests(unittest.TestCase):
    def setUp(self):
        mock = patch.object(dispatch, "HTTPSConnection", autospec=True)
        self.addCleanup(mock.stop)
        self.connection = mock.start()
        self.api = self.connection.return_value
        self.response = self.api.getresponse.return_value
        self.response.status = 200

    def serve(self, *runs):
        self.response.read.side_effect = [
            json.dumps({"workflow_runs": runs}).encode(),
            b'{"workflow_run_id":42}',
        ]

    def test_hourly(self):
        self.serve(run(60))
        self.assertIn("42", dispatch.dispatch("test", NOW))
        self.assertEqual(self.api.request.call_count, 2)
        for connection in self.connection.call_args_list:
            self.assertEqual(connection.args[0], "api.github.com")
        check, launch = self.api.request.call_args_list
        self.assertEqual(check.args, ("GET", dispatch.WORKFLOW + "/runs?branch=main&per_page=30"))
        self.assertEqual(launch.args, ("POST", dispatch.WORKFLOW + "/dispatches"))
        self.assertEqual(json.loads(launch.kwargs["body"]), {"ref": "main"})
        self.assertEqual(launch.kwargs["headers"]["X-GitHub-Api-Version"], "2026-03-10")
        self.assertEqual(launch.kwargs["headers"]["Authorization"], "Bearer test")

    def test_duplicate(self):
        for recent in [run(9), run(12, "queued"), run(10, "waiting"), run(2, "in_progress")]:
            with self.subTest(recent=recent):
                self.api.reset_mock()
                self.serve(recent, run(60))
                dispatch.dispatch("test", NOW)
                self.assertEqual(self.api.request.call_count, 1)

    def test_backup(self):
        for age, calls in [(30, 1), (59, 1), (60, 2), (70, 2)]:
            with self.subTest(age=age):
                self.api.reset_mock()
                self.serve(run(age))
                dispatch.dispatch("test", NOW, backup=True)
                self.assertEqual(self.api.request.call_count, calls)

    def test_failed_or_first(self):
        for history in [[], [run(3, conclusion="failure")]]:
            self.serve(*history)
            self.assertIn("42", dispatch.dispatch("test", NOW))

    def test_no_dispatch_on_http_error_or_redirect(self):
        for code in [301, 401, 403, 429, 503]:
            self.api.reset_mock()
            self.response.status = code
            with self.assertRaisesRegex(SystemExit, "HTTP " + str(code)):
                dispatch.dispatch("test", NOW)
            self.assertEqual(self.api.request.call_count, 1)


if __name__ == "__main__":
    unittest.main()
