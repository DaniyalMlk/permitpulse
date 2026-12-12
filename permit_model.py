"""PermitPulse v2: the fitted LightGBM models from the permitpulse-model repo (train_v2.py).

Nothing is fitted here. This file loads the fitted files in model_v2/, turns a contractor's answers
into the model's inputs, and reads off the forecast, the likely range, and what moves the forecast.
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
# "middle" predicts the expected wait (the forecast). The 10th, 50th and 90th percentile models
# give the likely range and the chance of approval by a given day.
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
# Which answer each model input comes from, for "what moves your forecast"
SOURCE = {
    "log Cost": "Estimated Cost", "Cost Missing": "Estimated Cost", "Cost Zero": "Estimated Cost",
    "Description Score": "Job Description",
}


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


def chance_ready(days_until_start, low, median, high):
    """Share of similar filings approved by the start day, read off the 10th, 50th and 90th percentiles."""
    median = max(median, low + 0.5)
    high = max(high, median + 0.5)
    return float(np.interp(days_until_start, [low, median, high], [0.1, 0.5, 0.9]))


def decide(approval_date, start_date):
    """Decision rule: book the crew only if the permit should be approved by the day work starts."""
    return "book" if approval_date <= start_date else "wait"


def forecast(inputs, filing_date, start_date):
    answers = clean_inputs(inputs)
    X = model_row(answers)
    expected = max(0.0, float(MODELS["middle"].predict(X)[0]))
    median = max(0.0, float(MODELS["median"].predict(X)[0]))
    low = min(max(0.0, float(MODELS["low"].predict(X)[0])), median, expected)
    high = max(float(MODELS["high"].predict(X)[0]), median, expected)
    days = round(expected)
    approval_date = filing_date + timedelta(days=days)

    # What moves the forecast: each answer's share of the gap from a typical filing (TreeSHAP)
    parts = MODELS["middle"].predict(X, pred_contrib=True)[0]
    moved = {}
    for name, part in zip(SPEC["features"], parts[:-1]):
        source = SOURCE.get(name, name)
        moved[source] = moved.get(source, 0.0) + float(part)
    drivers = [
        {"name": name, "days": round(value)}
        for name, value in sorted(moved.items(), key=lambda item: -abs(item[1]))
        if abs(value) >= 1
    ][:4]

    return {
        "days": days,
        "approval_date": approval_date.isoformat(),
        "decision": decide(approval_date, start_date),
        "low_days": round(low),
        "high_days": round(high),
        "chance_ready": round(chance_ready((start_date - filing_date).days, low, median, high), 2),
        "typical_days": round(float(parts[-1])),
        "drivers": drivers,
    }
