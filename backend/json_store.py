"""Serialize JSON updates in the threaded Web server and replace complete files."""
import json
import os
import tempfile
from functools import wraps
from threading import RLock

_lock = RLock()


def serialized(operation):
    @wraps(operation)
    def locked(*args, **kwargs):
        with _lock:
            return operation(*args, **kwargs)
    return locked


@serialized
def read_json(path, default):
    try:
        with open(path, encoding="utf-8") as source:
            return json.load(source)
    except FileNotFoundError:
        return default


@serialized
def write_json(path, data):
    directory = os.path.dirname(path)
    descriptor, temporary = tempfile.mkstemp(dir=directory)
    try:
        with os.fdopen(descriptor, "w", encoding="utf-8") as target:
            json.dump(data, target, ensure_ascii=False, indent=2)
        os.replace(temporary, path)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)
