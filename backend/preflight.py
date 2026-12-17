"""Read-only startup checks. No network downloads or ONNX session."""
from importlib.metadata import version, PackageNotFoundError
from pathlib import Path
import socket
import sys


def check(port=8000):
    if sys.version_info[:2] != (3, 12):
        sys.exit("Select Python 3.12. See README.md.")
    for spec in Path(__file__).with_name("requirements.txt").read_text().splitlines():
        name, expected = spec.split("==")
        package = name.split("[")[0]
        try:
            if version(package) != expected:
                sys.exit(f"Expected {spec}. Install backend/requirements.txt in .venv.")
        except PackageNotFoundError:
            sys.exit(f"Missing {package}. Install backend/requirements.txt in .venv.")
    from .image_service import model_path
    from fastapi import HTTPException
    try:
        model_path()
    except (HTTPException, OSError):
        sys.exit("Missing, unreadable or invalid BRIA model. See README.md. No download attempted.")
    try:
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", port))
    except OSError:
        sys.exit(f"Port {port} is in use by another service or an older version of Remove BG.")
    print("Python, packages, model checksum and port OK.")


if __name__ == "__main__":
    check()
