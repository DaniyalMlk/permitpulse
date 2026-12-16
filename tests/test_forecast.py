from datetime import date
from pathlib import Path

import pytest

from permit_model import SPEC, add_calendar_days, default_inputs, finite_days, forecast, read_percentiles


def test_model_target_is_calendar_days_to_first_permit():
    assert "calendar" in SPEC["outcome"].lower()
    assert "business" not in SPEC["outcome"].lower()


def test_calendar_addition_keeps_the_weekend():
    friday = date(2026, 12, 11)
    assert add_calendar_days(friday, 1) == date(2026, 12, 12)
    assert add_calendar_days(friday, 3) == date(2026, 12, 14)


def test_crossed_percentiles_are_not_rewritten():
    assert read_percentiles(80, 10, 40) == (80, 10, 40)


def test_negative_model_output_is_kept():
    assert read_percentiles(-5, -1, 4) == (-5, -1, 4)


def test_missing_model_output_is_rejected():
    with pytest.raises(ValueError):
        finite_days(float("nan"))
    with pytest.raises(ValueError):
        finite_days(None)


def test_live_forecast_dates_and_gap():
    filing = date(2026, 12, 11)
    start = date(2027, 2, 9)
    body = forecast(default_inputs(), filing, start)
    assert "drivers" not in body
    assert "typical_days" not in body
    assert body["unit"] == "calendar_days"
    approval = date.fromisoformat(body["approval_date"])
    assert approval == add_calendar_days(filing, body["days"])
    assert body["gap_days"] == (approval - start).days


def test_frontend_copy_does_not_repeat_unsupported_claims():
    # The page says "Book the crew" or "Don't book yet" from the median date (a team decision, Dec 14).
    # It still states no probability, no coverage figure it can't back, no crew cost, and no feature contributions.
    text = "\n".join(path.read_text(encoding="utf-8") for path in Path("frontend/src").glob("*.jsx"))
    text += "\n" + Path("frontend/src/forecastCopy.js").read_text(encoding="utf-8")
    assert "Illustrative example" in text
    assert "8 in 10" not in text
    assert "sit idle" not in text
    assert "% chance" not in text
    assert "similar filings took" not in text
    assert "What shifts" not in text
    assert "drivers" not in text


def test_a_contradicting_description_is_pointed_out():
    answers = default_inputs()
    answers["Job Type"] = "New Building"
    answers["Job Description"] = "Interior renovation of an apartment"
    body = forecast(answers, date(2026, 12, 11), date(2027, 2, 9))
    assert body["conflicts"]
    assert "renovation" in body["conflicts"][0]
    assert forecast(default_inputs(), date(2026, 12, 11), date(2027, 2, 9))["conflicts"] == []
