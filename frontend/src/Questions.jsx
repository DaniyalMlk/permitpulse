import { useEffect, useId, useRef, useState } from "react";
import { OPTION_ORDER, PLAIN, QUESTION_ORDER, optionText, rank } from "./copy.js";

function Choice({ type, name, value, title, about, checked, onChange }) {
  const kind = type === "checkbox" ? "check" : about ? "radio" : "radio pill";
  return (
    <label className={"tile " + kind}>
      <input
        type={type === "checkbox" ? "checkbox" : "radio"}
        name={name}
        value={value}
        checked={checked}
        onChange={onChange}
      />
      <span className="box">
        <span className="t">{title}</span>
        {about ? <span className="d">{about}</span> : null}
        {(about || type === "checkbox") ? <span className="mark" /> : null}
      </span>
    </label>
  );
}

function Question({ name, hint, children, fieldset }) {
  const info = PLAIN[name] || {};
  const title = info.question || name;
  const note = hint || info.hint;
  if (fieldset) {
    return (
      <fieldset className="q">
        <legend>
          <span className="q-label">{title}</span>
          {note ? <span className="q-hint">{note}</span> : null}
        </legend>
        {children}
      </fieldset>
    );
  }
  return (
    <div className="q">
      <span className="q-label">{title}</span>
      {note ? <span className="q-hint">{note}</span> : null}
      {children}
    </div>
  );
}

function Dropdown({ name, options, value, onChange }) {
  const reactId = useId().replace(/:/g, "");
  const id = "pick-" + reactId;
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const wrapRef = useRef(null);

  useEffect(() => {
    const close = (event) => {
      if (!wrapRef.current.contains(event.target)) setOpen(false);
    };
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, []);

  function highlight(index) {
    const next = (index + options.length) % options.length;
    setActive(next);
    document.getElementById(`${id}-${next}`)?.scrollIntoView({ block: "nearest" });
  }

  function choose(index) {
    onChange(options[index]);
    setOpen(false);
  }

  function onKeyDown(event) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (open) highlight(active + (event.key === "ArrowDown" ? 1 : -1));
      else {
        setActive(Math.max(0, options.indexOf(value)));
        setOpen(true);
      }
    } else if ((event.key === "Enter" || event.key === " ") && open) {
      event.preventDefault();
      choose(active);
    } else if (event.key === "Escape") setOpen(false);
  }

  return (
    <Question name={name}>
      <div className={open ? "select open control" : "select control"} ref={wrapRef}>
        <button
          type="button"
          id={id}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={id + "-list"}
          aria-activedescendant={open ? `${id}-${active}` : undefined}
          onClick={() => setOpen((isOpen) => !isOpen)}
          onKeyDown={onKeyDown}
          onBlur={() => setOpen(false)}
        >
          {optionText(name, value)[0]}
        </button>
        <ul id={id + "-list"} role="listbox" tabIndex={-1}>
          {options.map((option, index) => (
            <li
              key={option}
              id={`${id}-${index}`}
              role="option"
              aria-selected={option === value}
              className={open && index === active ? "active" : undefined}
              onMouseDown={(event) => { event.preventDefault(); choose(index); }}
              onMouseMove={() => setActive(index)}
            >
              {optionText(name, option)[0]}
            </li>
          ))}
        </ul>
      </div>
    </Question>
  );
}

function categoryOptions(input) {
  const order = OPTION_ORDER[input.name];
  const others = input.options.filter((option) => option !== input.reference);
  if (order) return [...input.options].sort((a, b) => rank(order, a) - rank(order, b));
  return [input.reference, ...others.sort((a, b) => optionText(input.name, a)[0].localeCompare(optionText(input.name, b)[0]))];
}

export function JobQuestions({ model, values, onChange }) {
  const categories = model.inputs
    .filter((input) => input.type === "category")
    .sort((a, b) => rank(QUESTION_ORDER, a.name) - rank(QUESTION_ORDER, b.name));
  return categories.map((input) => {
    const options = categoryOptions(input);
    if (options.length > 6) {
      return <Dropdown key={input.name} name={input.name} options={options} value={values[input.name]} onChange={(value) => onChange(input.name, value)} />;
    }
    const described = options.some((value) => optionText(input.name, value)[1]);
    return (
      <Question key={input.name} name={input.name} fieldset>
        <div className={described ? "tiles control" : "pills control"}>
          {options.map((value) => {
            const [title, about] = optionText(input.name, value);
            return (
              <Choice
                key={value}
                type="radio"
                name={input.name}
                value={value}
                title={title}
                about={about}
                checked={values[input.name] === value}
                onChange={() => onChange(input.name, value)}
              />
            );
          })}
        </div>
      </Question>
    );
  });
}

export function SizeQuestions({ model, values, onChange }) {
  return model.inputs.filter((input) => input.type === "number").map((input) => {
    const id = "n-" + input.name.replace(/\W/g, "");
    const set = (delta) => onChange(input.name, Math.max(0, Math.min(input.max, Math.round(Number(values[input.name]) || 0) + delta)));
    const control = input.unit ? (
      <div className={input.unit === "$" ? "unit prefix narrow control" : "unit narrow control"}>
        <input id={id} type="number" min={0} max={input.max} value={values[input.name]} inputMode="numeric" required onChange={(event) => onChange(input.name, event.target.value === "" ? "" : Number(event.target.value))} />
        <span aria-hidden="true">{input.unit}</span>
      </div>
    ) : (
      <div className="stepper narrow control">
        <button type="button" aria-label="One fewer" onClick={() => set(-1)}>−</button>
        <input id={id} type="number" min={0} max={input.max} value={values[input.name]} inputMode="numeric" required onChange={(event) => onChange(input.name, event.target.value === "" ? "" : Number(event.target.value))} />
        <button type="button" aria-label="One more" onClick={() => set(1)}>+</button>
      </div>
    );
    return <Question key={input.name} name={input.name}>{control}</Question>;
  });
}

export function ExtraQuestions({ model, values, onChange }) {
  return (
    <Question name="extras" fieldset>
      <div className="tiles control">
        {model.inputs.filter((input) => input.type === "yes/no").map((input) => {
          const text = PLAIN[input.name] || [input.label, ""];
          const [title, about] = Array.isArray(text) ? text : [text, ""];
          return (
            <Choice
              key={input.name}
              type="checkbox"
              name={input.name}
              value="yes"
              title={title}
              about={about}
              checked={Boolean(values[input.name])}
              onChange={(event) => onChange(input.name, event.target.checked)}
            />
          );
        })}
      </div>
    </Question>
  );
}

export function DescriptionQuestion({ model, values, onChange, conflicts }) {
  const input = model.inputs.find((x) => x.type === "text");
  if (!input) return null;
  const info = PLAIN[input.name] || {};
  return (
    <div className="q">
      <label className="q-label" htmlFor="job_description">{info.question || input.label}</label>
      {info.hint ? <span className="q-hint">{info.hint}</span> : null}
      <textarea
        id="job_description"
        className="control"
        rows={3}
        maxLength={input.max}
        placeholder={info.placeholder}
        value={values[input.name] ?? ""}
        onChange={(event) => onChange(input.name, event.target.value)}
      />
      {(conflicts || []).map((text) => <p className="conflict" role="status" key={text}>{text}</p>)}
    </div>
  );
}
