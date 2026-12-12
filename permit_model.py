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
SCORES = json.loads((FOLDER / "scores.json").read_text(encoding="utf-8"))
TEXT = json.loads((FOLDER / "description.json").read_text(encoding="utf-8"))
STOP_WORDS = set(TEXT["stop_words"])
# "not a renovation" should not count as a renovation. These words are in the fitted stop list,
# so they never became vocabulary entries. They only change which later word is kept.
NEGATIONS = {"not", "no", "without", "never"}
# Informal spellings people type in the calculator, folded onto the filing word the ridge
# model actually estimated. Rare forms such as "reno" and "renovated" have unstable weights.
ALIASES = {
    "reno": "renovation",
    "renovations": "renovation",
    "renovate": "renovation",
    "renovated": "renovation",
    "renovating": "renovation",
    "apts": "apartment",
    "bldg": "building",
    "bldgs": "building",
    "demo": "demolition",
    "demolish": "demolition",
    "bath": "bathroom",
    "baths": "bathroom",
    "bedrooms": "bedroom",
    "kitchens": "kitchen",
    "sprinklers": "sprinkler",
    "sidewalks": "sidewalk",
    "facades": "facade",
    "alterations": "alteration",
    "remodel": "remodel",
    "remodels": "remodel",
    "remodeling": "remodel",
    "remodeled": "remodel",
    "remodelled": "remodel",
}
# Words in the description that disagree with the selected job type. Matched after aliasing.
JOB_CONFLICTS = {
    "New Building": ["renovation", "alteration", "remodel"],
    "Full Demolition": ["renovation", "alteration", "remodel"],
    "Alteration": ["new building", "full demolition"],
    "Alteration CO": ["new building", "full demolition"],
    "ALT-CO - New Building with Existing Elements to Remain": ["full demolition"],
}
JOB_LABELS = {
    "New Building": "New building",
    "Full Demolition": "Full demolition",
    "Alteration": "Alteration",
    "Alteration CO": "Alteration CO",
    "ALT-CO - New Building with Existing Elements to Remain": "Rebuild, keeping parts",
}
# A checked or unchecked yes/no option, and the description phrase that talks about it.
FLAG_CONFLICTS = {
    "Curb Cut": ("curb cut", "curb cut"),
    "Sprinkler": ("sprinkler", "sprinkler"),
    "Shed": ("shed", "sidewalk shed"),
}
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


def _alias(word):
    return ALIASES.get(word, word)


def _terms(words):
    found = set(words)
    found.update(f"{left} {right}" for left, right in zip(words, words[1:]))
    return found


def _phrase_mentioned(phrase, found):
    return phrase in found


def scan_description(text):
    """Kept words, and phrases a negation removed. Short forms are folded onto filing words."""
    raw = re.findall(TEXT["token_pattern"], text.lower())
    words = []
    negated = set()
    signals = set()
    index = 0
    while index < len(raw):
        word = raw[index]
        if word in NEGATIONS:
            index += 1
            while index < len(raw) and raw[index] in STOP_WORDS and raw[index] not in NEGATIONS:
                index += 1
            if index >= len(raw) or raw[index] in NEGATIONS:
                continue
            first = _alias(raw[index])
            nxt = index + 1
            while nxt < len(raw) and raw[nxt] in STOP_WORDS and raw[nxt] not in NEGATIONS:
                nxt += 1
            if nxt < len(raw) and raw[nxt] not in NEGATIONS:
                second = _alias(raw[nxt])
                if f"{first} {second}" in TEXT["vocabulary"] or f"{first} {second}" in {"curb cut", "sidewalk shed", "new building", "full demolition"}:
                    negated.update((first, second, f"{first} {second}"))
                    index = nxt + 1
                    continue
            negated.add(first)
            index += 1
            continue
        if word in STOP_WORDS:
            if word == "full":
                look = index + 1
                while look < len(raw) and raw[look] in STOP_WORDS and raw[look] not in NEGATIONS:
                    look += 1
                if look < len(raw) and _alias(raw[look]) == "demolition":
                    signals.add("full demolition")
            index += 1
            continue
        words.append(_alias(word))
        index += 1
    return words, negated, signals


def _mention(phrase):
    names = {
        "renovation": "a renovation",
        "alteration": "an alteration",
        "remodel": "a remodel",
        "new building": "a new building",
        "full demolition": "a full demolition",
    }
    return names.get(phrase, phrase)


def _joined(phrases):
    labels = [_mention(phrase) for phrase in phrases]
    if len(labels) == 1:
        return labels[0]
    return f"{', '.join(labels[:-1])} and {labels[-1]}"


def _without_phrases(words, phrases):
    singles = {phrase for phrase in phrases if " " not in phrase}
    pairs = {phrase for phrase in phrases if " " in phrase}
    if "full demolition" in pairs:
        singles.add("demolition")
    kept = []
    index = 0
    while index < len(words):
        if index + 1 < len(words) and f"{words[index]} {words[index + 1]}" in pairs:
            index += 2
            continue
        if words[index] in singles:
            index += 1
            continue
        kept.append(words[index])
        index += 1
    return kept


def description_conflicts(answers):
    """Sentences pointing out a description that disagrees with a selected option."""
    words, negated, signals = scan_description(answers.get("Job Description") or "")
    present = _terms(words) | signals
    messages = []
    job = answers.get("Job Type")
    job_phrases = [phrase for phrase in JOB_CONFLICTS.get(job, []) if _phrase_mentioned(phrase, present)]
    if job_phrases:
        messages.append(
            f"The description mentions {_joined(job_phrases)}, which contradicts {JOB_LABELS[job]}. Those words are left out of the forecast."
        )
    for flag, (phrase, label) in FLAG_CONFLICTS.items():
        if answers.get(flag):
            if _phrase_mentioned(phrase, negated):
                messages.append(
                    f"The description says there is no {label}, but {label[0].upper()}{label[1:]} is selected. The forecast keeps the selected option."
                )
        elif _phrase_mentioned(phrase, present):
            messages.append(
                f"The description mentions a {label}, but that option is off. Those words are left out of the forecast."
            )
    return messages


def _dropped_phrases(answers, words, signals):
    present = _terms(words) | signals
    dropped = [phrase for phrase in JOB_CONFLICTS.get(answers.get("Job Type"), []) if _phrase_mentioned(phrase, present)]
    for flag, (phrase, _label) in FLAG_CONFLICTS.items():
        if not answers.get(flag) and _phrase_mentioned(phrase, present):
            dropped.append(phrase)
    return dropped


def description_score(text, answers=None):
    """The fitted TF-IDF + ridge score of the job description, in days (same steps as scikit-learn)."""
    words, _negated, signals = scan_description(text)
    if answers:
        words = _without_phrases(words, _dropped_phrases(answers, words, signals))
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
        "Description Score": description_score(answers["Job Description"], answers),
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
        "conflicts": description_conflicts(answers),
    }
