"""PermitPulse v2: the fitted LightGBM models from the permitpulse-model repo (train_v2.py).

Nothing is fitted here. This file loads the fitted files in model_v2/, turns a contractor's answers
into the model's inputs, and reads off the median and the percentile estimates.
"""
import json
import math
import re
from datetime import timedelta
from pathlib import Path

import lightgbm as lgb
import numpy as np

FOLDER = Path(__file__).parent / "model_v2"
SPEC = json.loads((FOLDER / "v2.json").read_text(encoding="utf-8"))
TEXT = json.loads((FOLDER / "description.json").read_text(encoding="utf-8"))
STOP_WORDS = set(TEXT["stop_words"])
# "low", "median", and "high" are the 10th, 50th, and 90th percentile models.
# The headline date uses the median. The average-wait model stays in the bundle and is not shown.
# The target in v2.json is calendar days to the first permit.
def load_model(name):
    # Git checkouts on Windows can turn the model text into CRLF, which LightGBM rejects.
    text = (FOLDER / f"{name}.txt").read_bytes().replace(b"\r\n", b"\n").decode("utf-8")
    return lgb.Booster(model_str=text)


MODELS = {name: load_model(name) for name in ("middle", "low", "median", "high")}


def category(name, label):
    levels = [level for level in SPEC["categories"][name] if level != "Unknown"]
    return {"name": name, "label": label, "type": "category", "reference": levels[0], "options": levels}


# The questions the page asks. Categories list the most common answer first.
INPUTS = [
    category("Job Type", "Job type"),
    category("Filing Review Type", "Review type"),
    category("Owner Type", "Owner type"),
    category("Review Building Code", "Building code"),
    category("Borough", "Borough"),
    {"name": "log Floor Area", "label": "Floor area", "type": "number", "log": True, "unit": "sq ft", "max": 770_010_000, "default": 1500},
    {"name": "Estimated Cost", "label": "Estimated cost", "type": "number", "log": True, "unit": "$", "max": 1_000_000_000, "default": 20000},
    {"name": "Special Inspection Count", "label": "Special inspections", "type": "number", "max": 23, "default": 0},
    {"name": "In Compliance with NYCECC", "label": "Complies with the NYC energy code", "type": "yes/no"},
    {"name": "Curb Cut", "label": "Curb cut work", "type": "yes/no"},
    {"name": "Sprinkler", "label": "Sprinkler work", "type": "yes/no"},
    {"name": "Shed", "label": "Sidewalk shed", "type": "yes/no"},
    {"name": "Job Description", "label": "Job description", "type": "text", "max": 2000, "default": ""},
]
FLAGS = [x["name"] for x in INPUTS if x["type"] == "yes/no"]


def default_value(x):
    if x["type"] == "category":
        return x["reference"]
    if x["type"] == "yes/no":
        return False
    return x["default"]


def default_inputs():
    return {x["name"]: default_value(x) for x in INPUTS}


def clean_inputs(inputs):
    """Check the answers. A question that is missing (say, from a project saved before v2) gets its default."""
    if not isinstance(inputs, dict):
        raise ValueError("Check the form and try again.")
    cleaned = {}
    for x in INPUTS:
        value = inputs.get(x["name"], default_value(x))
        if x["type"] == "category":
            if value not in x["options"]:
                raise ValueError(f"Choose a {x['label'].lower()}.")
        elif x["type"] == "yes/no":
            if not isinstance(value, bool):
                raise ValueError(f"Answer yes or no: {x['label']}.")
        elif x["type"] == "text":
            value = "" if value is None else value
            if not isinstance(value, str) or len(value) > x["max"]:
                raise ValueError(f"Keep the {x['label'].lower()} under {x['max']:,} characters.")
            value = value.strip()
        elif isinstance(value, bool) or not isinstance(value, (int, float)) or not 0 <= value <= x["max"]:
            raise ValueError(f"Enter a number from 0 to {x['max']:,} for {x['label'].lower()}.")
        cleaned[x["name"]] = value
    return cleaned


def description_score(text):
    """The fitted TF-IDF + ridge score of the job description, in days (same steps as scikit-learn)."""
    words = [w for w in re.findall(TEXT["token_pattern"], text.lower()) if w not in STOP_WORDS]
    counts = {}
    for term in words + [f"{a} {b}" for a, b in zip(words, words[1:])]:
        j = TEXT["vocabulary"].get(term)
        if j is not None:
            counts[j] = counts.get(j, 0) + 1
    weights = {j: c * TEXT["idf"][j] for j, c in counts.items()}
    norm = math.sqrt(sum(w * w for w in weights.values()))
    if norm == 0:
        return TEXT["intercept"]
    return TEXT["intercept"] + sum(TEXT["coef"][j] * w / norm for j, w in weights.items())


def model_row(answers):
    cost = answers["Estimated Cost"]
    values = {
        **{name: answers[name] for name in SPEC["categories"]},
        "log Floor Area": math.log1p(answers["log Floor Area"]),
        "Special Inspection Count": answers["Special Inspection Count"],
        **{name: 1.0 if answers[name] else 0.0 for name in FLAGS},
        "log Cost": math.log1p(cost), "Cost Missing": 0.0, "Cost Zero": 1.0 if cost == 0 else 0.0,
        "Description Score": description_score(answers["Job Description"]),
    }
    row = []
    for name in SPEC["features"]:
        if name in SPEC["categories"]:
            levels = SPEC["categories"][name]
            row.append(levels.index(values[name]) if values[name] in levels else math.nan)
        else:
            row.append(float(values[name]))
    return np.array([row])


def finite_days(value):
    """A model output in calendar days. Missing or non-finite values are rejected, not guessed."""
    try:
        number = float(value)
    except (TypeError, ValueError):
        raise ValueError("The forecast could not be calculated. Try again.") from None
    if not math.isfinite(number):
        raise ValueError("The forecast could not be calculated. Try again.")
    return number


def read_percentiles(low, median, high):
    """Return the three model outputs unchanged. Crossing is left for the page to handle."""
    return finite_days(low), finite_days(median), finite_days(high)


def add_calendar_days(start, days):
    """Add calendar days, including weekends. The fitted target is not business days."""
    return start + timedelta(days=int(days))


def forecast(inputs, filing_date, start_date):
    answers = clean_inputs(inputs)
    X = model_row(answers)
    low, median, high = read_percentiles(
        MODELS["low"].predict(X)[0],
        MODELS["median"].predict(X)[0],
        MODELS["high"].predict(X)[0],
    )
    low_days = round(low)
    days = round(median)
    high_days = round(high)
    approval_date = add_calendar_days(filing_date, days)

    return {
        "days": days,
        "unit": "calendar_days",
        "target": "first_permit_date",
        "approval_date": approval_date.isoformat(),
        "low_days": low_days,
        "high_days": high_days,
        "gap_days": (approval_date - start_date).days,
    }
