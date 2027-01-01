"use client";

import { childPictureOptions, type ChildPictureId } from "../lib/child-picture-login";

type Props = {
  value: ChildPictureId[];
  onChange: (value: ChildPictureId[]) => void;
  disabled?: boolean;
};

export default function PictureSequencePicker({ value, onChange, disabled = false }: Props) {
  const toggle = (id: ChildPictureId) => {
    if (disabled) return;
    if (value.includes(id)) {
      onChange(value.filter((item) => item !== id));
      return;
    }
    if (value.length < childPictureOptions.length) onChange([...value, id]);
  };

  return (
    <div className="child-picture-picker">
      <div className="child-picture-grid" role="group" aria-label="Vælg billeder i rækkefølge">
        {childPictureOptions.map((option) => {
          const position = value.indexOf(option.id);
          const selected = position >= 0;
          return (
            <button
              key={option.id}
              type="button"
              className={selected ? "child-picture-option selected" : "child-picture-option"}
              aria-pressed={selected}
              aria-label={`${option.label}${selected ? `, valgt som nummer ${position + 1}` : ""}`}
              disabled={disabled || (!selected && value.length >= childPictureOptions.length)}
              onClick={() => toggle(option.id)}
            >
              <span className="child-picture-icon" aria-hidden="true">{option.icon}</span>
              <span>{option.label}</span>
              {selected && <span className="child-picture-position" aria-hidden="true">{position + 1}</span>}
            </button>
          );
        })}
      </div>
      <div className="child-picture-sequence" aria-live="polite">
        <strong>Din rækkefølge ({value.length}/9)</strong>
        {value.length === 0 ? <span>Vælg mindst 6 billeder. Tryk igen på et billede for at fjerne det.</span> : (
          <ol>
            {value.map((id) => {
              const option = childPictureOptions.find((item) => item.id === id)!;
              return <li key={id}><span aria-hidden="true">{option.icon}</span> {option.label}</li>;
            })}
          </ol>
        )}
        {value.length > 0 && <button type="button" className="text-link" disabled={disabled} onClick={() => onChange([])}>Nulstil rækkefølgen</button>}
      </div>
    </div>
  );
}
