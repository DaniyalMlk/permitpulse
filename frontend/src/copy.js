/* Plain-English wording for each question. The values sent to the model stay the official DOB ones. */
export const PLAIN = {
  "Job Type": {
    question: "What kind of job is it?",
    options: {
      "Alteration": ["Alteration", "Changing an existing building"],
      "Alteration CO": ["Alteration CO", "A bigger change that needs a new certificate of occupancy"],
      "New Building": ["New building", "Building from the ground up"],
      "ALT-CO - New Building with Existing Elements to Remain": ["Rebuild, keeping parts", "A new building that keeps parts of the old one"],
      "Full Demolition": ["Full demolition", "Taking the whole building down"],
    },
  },
  "Filing Review Type": {
    question: "Who checks the plans?",
    hint: "Not sure? Ask your architect.",
    options: {
      "Professional Certification": ["Your architect or engineer", "They certify the plans themselves"],
      "Standard Plan Examination": ["A city plan examiner", "The Department of Buildings reviews them"],
    },
  },
  "Owner Type": {
    question: "Who owns the property?",
    options: {
      "Corporation": "Company",
      "Individual": "Private individual",
      "Partnership": "Partnership",
      "Condo Unit Owner or Co-Op Tenant-shareholder": "Condo or co-op owner",
      "Non-Profit Organization Owned and Operated": "Non-profit",
      "NYC Agency": "City agency",
      "HPD": "HPD (city housing agency)",
      "NYCHA/HHC Owned and Operated": "NYCHA or NYC Health + Hospitals",
      "School Construction Authority": "School Construction Authority",
      "Other Government Owned and Operated": "Other government body",
    },
  },
  "Review Building Code": {
    question: "Which building code do the plans follow?",
    hint: "Not sure? Keep 2022, the current code.",
    options: { "Prior to 1968": "Before 1968" },
  },
  "Borough": { question: "Which borough is the building in?" },
  "Job Description": {
    question: "Describe the work",
    hint: "One or two sentences about the work. reno and renovation are read the same way. Optional, but it makes the forecast sharper.",
    placeholder: "e.g. Interior renovation of a 2-bedroom apartment, new kitchen and bathroom, no change in use",
  },
  "log Floor Area": { question: "How much floor area does the work cover?", hint: "In square feet. A rough number is fine." },
  "Estimated Cost": { question: "What will the job cost?", hint: "Your best estimate, like the job cost on your Department of Buildings filing." },
  "Special Inspection Count": { question: "How many special inspections do the plans list?", hint: "Checks such as concrete or structural steel. Not sure? Leave it at 0." },
  extras: { question: "Does the job include any of these?", hint: "Pick any that apply, or none." },
  "In Compliance with NYCECC": ["Meets the NYC Energy Code", "The plans say they comply"],
  "Curb Cut": ["Curb cut", "Lowering the curb for a driveway"],
  "Sprinkler": ["Sprinklers", "Adding or changing a sprinkler system"],
  "Shed": ["Sidewalk shed", "A covered walkway over the sidewalk"],
};

export const QUESTION_ORDER = ["Job Type", "Filing Review Type", "Borough", "Owner Type", "Review Building Code"];
export const OPTION_ORDER = {
  "Job Type": ["Alteration", "Alteration CO", "New Building", "ALT-CO - New Building with Existing Elements to Remain", "Full Demolition"],
  "Review Building Code": ["2022", "2014", "2008", "1968", "Prior to 1968"],
  "Borough": ["Manhattan", "Brooklyn", "Queens", "Bronx", "Staten Island"],
};

export const motion = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function optionText(name, value) {
  const text = ((PLAIN[name] || {}).options || {})[value];
  return Array.isArray(text) ? text : [text || value, ""];
}

export function rank(order, value) {
  return order.includes(value) ? order.indexOf(value) : order.length;
}
