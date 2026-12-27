import soundfile as sf
from fastapi.testclient import TestClient

from app.main import app

from .signals import signal


def test_api(tmp_path, monkeypatch):
    monkeypatch.setenv("ENGINE_DB", str(tmp_path / "db"))
    monkeypatch.setenv("ENGINE_LIBRARY", str(tmp_path))
    monkeypatch.setenv("ENGINE_ADMIN_TOKEN", "test")
    client = TestClient(app)
    assert client.get("/health").status_code == 200
    assert client.get("/catalog/tracks").status_code == 403
    auth = {"Authorization": "Bearer test"}
    x = signal(1)
    sf.write(tmp_path / "track.wav", x, 11025)
    f = tmp_path / "q.wav"
    sf.write(f, x[35724:90849], 11025)
    assert (
        client.post("/recognize", content=f.read_bytes()).json()["reason"]
        == "empty_catalog"
    )
    assert (
        client.post("/catalog/index", headers=auth, json={"path": "../bad"}).status_code
        == 400
    )
    assert (
        client.post("/catalog/index", headers=auth, json={"path": "track.wav"}).json()[
            "id"
        ]
        == 1
    )
    assert (
        client.post("/recognize", files={"audio": f.read_bytes()}).json()["track"][
            "title"
        ]
        == "track"
    )
    assert client.post("/recognize", content=b"invalid").status_code == 422
    assert client.post("/recognize", content=b"x" * 4901001).status_code == 413
    assert client.delete("/catalog/tracks/1", headers=auth).json()["removed"] == 1
