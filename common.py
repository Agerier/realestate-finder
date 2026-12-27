"""Общие функции: пути и нормализация латышских адресов."""
import re
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data"
DB = DATA / "realestate.db"

_POSTCODE = re.compile(r",?\s*LV-\d{4}\s*$", re.I)


def fold(s):
    """Brīvības -> brivibas: поиск работает и без латышских букв."""
    s = unicodedata.normalize("NFKD", s)
    return "".join(c for c in s if not unicodedata.combining(c)).lower()


def tokens(s):
    s = re.sub(r"\bk\s*-\s*(?=\d)", "k", fold(s))  # корпус «k-2» - одно слово, иначе «2» находит все корпуса
    return re.findall(r"[^\W_]+", s)


def strip_postcode(s):
    return _POSTCODE.sub("", s).strip()
