"""Fail when the customer router is available in tests but missing in production."""
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient


class GarageMount(unittest.TestCase):
    def test_production_routes_require_login(self):
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ, {
            "MEDIA_ROOT": tmp, "GARAGE_PRIVATE_ROOT": tmp,
            "POSTGRES_HOST": "", "DATABASE_URL": "sqlite:///" + tmp + "/test.sqlite",
        }):
            from app.main import app

            # Deliberately skip lifespan. Startup runs migrations and scheduled jobs.
            client = TestClient(app)
            self.addCleanup(client.close)
            paths = app.openapi()["paths"]
            for route, verb in (("/garage", "get"), ("/garage/profile/avatar", "post"),
                                ("/garage/vehicles", "post"), ("/garage/services", "post"),
                                ("/staff/garage", "get")):
                self.assertIn(verb, paths.get(route, {}), route)
            for route in ("/garage", "/staff/garage"):
                self.assertEqual(client.get(route).status_code, 401, route)

    def test_private_volume_survives_redeployment(self):
        root = Path(__file__).resolve().parents[2]
        for compose in ("docker-compose.yml", "docker-compose.prod.yml"):
            with self.subTest(compose=compose):
                self.assertIn("garage_private:/app/private-garage",
                              (root / compose).read_text(encoding="utf-8"))
