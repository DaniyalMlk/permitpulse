"""The job-description box folds short forms and honors a negation, using the fitted weights."""
import permit_model


def test_renovation_spellings_share_one_score():
    expected = permit_model.description_score("renovation")
    for word in ("reno", "renovations", "renovate", "renovated", "renovating"):
        assert permit_model.description_score(word) == expected


def test_short_form_inside_a_sentence_matches_the_full_word():
    informal = permit_model.description_score("interior reno of a kitchen")
    formal = permit_model.description_score("interior renovation of a kitchen")
    assert informal == formal


def test_negation_drops_the_phrase_it_cancels():
    blank = permit_model.description_score("")
    assert permit_model.description_score("not a renovation") == blank
    assert permit_model.description_score("no curb cut") == blank


def test_negation_keeps_the_rest_of_the_sentence():
    assert permit_model.description_score("kitchen, not a renovation") == permit_model.description_score("kitchen")


def test_other_short_forms_use_the_common_filing_word():
    assert permit_model.description_score("bldg") == permit_model.description_score("building")
    assert permit_model.description_score("bath") == permit_model.description_score("bathroom")
    assert permit_model.description_score("sprinklers") == permit_model.description_score("sprinkler")
    assert permit_model.description_score("demo") == permit_model.description_score("demolition")


def _answers(**overrides):
    answers = permit_model.default_inputs()
    answers.update(overrides)
    return answers


def test_new_building_leaves_out_a_renovation():
    answers = _answers(**{"Job Type": "New Building", "Job Description": "interior reno of a kitchen"})
    messages = permit_model.description_conflicts(answers)
    assert messages and "renovation" in messages[0] and "New building" in messages[0]
    kept = permit_model.description_score("interior reno of a kitchen", answers)
    assert kept == permit_model.description_score("interior kitchen")
    assert kept != permit_model.description_score("interior reno of a kitchen")


def test_alteration_still_counts_a_renovation():
    answers = _answers(**{"Job Type": "Alteration", "Job Description": "interior renovation of a kitchen"})
    assert permit_model.description_conflicts(answers) == []
    assert permit_model.description_score(answers["Job Description"], answers) == permit_model.description_score(answers["Job Description"])


def test_rebuild_can_mention_a_renovation():
    answers = _answers(**{
        "Job Type": "ALT-CO - New Building with Existing Elements to Remain",
        "Job Description": "renovation of the remaining floors",
    })
    assert permit_model.description_conflicts(answers) == []


def test_unchecked_curb_cut_is_left_out_of_the_score():
    answers = _answers(**{"Job Description": "curb cut at the corner", "Curb Cut": False})
    messages = permit_model.description_conflicts(answers)
    assert messages and "curb cut" in messages[0]
    assert permit_model.description_score(answers["Job Description"], answers) == permit_model.description_score("corner")


def test_selected_curb_cut_contradicted_by_the_description():
    answers = _answers(**{"Job Description": "no curb cut", "Curb Cut": True})
    messages = permit_model.description_conflicts(answers)
    assert messages and "Curb cut is selected" in messages[0]
