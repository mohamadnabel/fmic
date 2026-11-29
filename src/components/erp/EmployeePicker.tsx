"use client";

import { ChevronDown } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useLanguage, useTranslation } from "./Language";
import { nationalityDisplay } from "./employee-options";
import { inputClass } from "./types";

export default function EmployeePicker({ label, value, onChange, options }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: string[];
}) {
  const t = useTranslation();
  const language = useLanguage();
  const optionLabel = (option: string) => language === "ar" && label === "Nationality"
    ? nationalityDisplay.get(option) ?? t(option) : t(option);
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [filtering, setFiltering] = useState(false);
  const [active, setActive] = useState(-1);
  const query = filtering ? value.trim().toLowerCase() : "";
  const matches = options.filter(option => option.toLowerCase().includes(query) || optionLabel(option).toLowerCase().includes(query));
  const custom = query && !matches.some(option => option.toLowerCase() === query || optionLabel(option).toLowerCase() === query);
  const choices = custom ? [...matches, value.trim()] : matches;

  useEffect(() => {
    if (open && active >= 0) list.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  function close() {
    setOpen(false);
    setFiltering(false);
    setActive(-1);
  }

  function pick(option: string) {
    onChange(option);
    close();
  }

  return <div className="fmic-picker" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) close();
  }}>
    <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-slate-700">{t(label)}</label>
    <div className="relative">
      <input ref={input} id={id} className={`${inputClass} pe-10!`} value={value} maxLength={191}
        placeholder={t("Search {field}", { field: t(label).toLowerCase() })} role="combobox" autoComplete="off"
        aria-autocomplete="list" aria-expanded={open} aria-controls={id + "-options"}
        aria-activedescendant={open && choices[active] !== undefined ? `${id}-${active}` : undefined}
        onFocus={() => setOpen(true)} onClick={() => setOpen(true)}
        onChange={event => {
          onChange(event.target.value);
          setFiltering(true);
          setOpen(true);
          setActive(-1);
        }}
        onKeyDown={event => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            setOpen(true);
            setActive(current => event.key === "ArrowDown"
              ? Math.min(current + 1, choices.length - 1)
              : current < 0 ? choices.length - 1 : Math.max(0, current - 1));
          } else if (event.key === "Enter" && open && choices[active] !== undefined) {
            event.preventDefault();
            pick(choices[active]);
          } else if (event.key === "Escape" && open) {
            event.preventDefault();
            event.stopPropagation();
            close();
          }
        }} />
      <button type="button" tabIndex={-1} aria-label={t("Toggle {field} options", { field: t(label).toLowerCase() })}
        className="absolute inset-y-0 end-0 grid w-10 place-items-center text-slate-600"
        onMouseDown={event => event.preventDefault()}
        onClick={() => {
          if (open) close();
          else {
            input.current?.focus();
            setOpen(true);
          }
        }}>
        <ChevronDown size={17} />
      </button>
    </div>
    <ul ref={list} id={id + "-options"} role="listbox" aria-labelledby={id} hidden={!open} className="fmic-picker-options">
      {open && choices.map((option, index) =>
        <li key={option} id={`${id}-${index}`} role="option" aria-selected={index === active}
          onMouseDown={event => event.preventDefault()} onClick={() => pick(option)}>
          {custom && index === choices.length - 1 ? t("Use “{value}”", { value: option }) : optionLabel(option)}
        </li>)}
    </ul>
  </div>;
}
