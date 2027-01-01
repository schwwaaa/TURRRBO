/* src/components/Art.tsx
   The small pieces every panel uses. All the pictures in this interface were made
   by TURRRBO's own models, then cut up. */
import { CSSProperties, ReactNode, useEffect, useState } from "react";
import { useGeneratorStore } from "../store/generatorStore";
import type { LockId } from "../store/hallucinate";

const eyes = Object.values(
  import.meta.glob("../assets/gui/eye*.png", { eager: true, import: "default" }) as Record<string, string>);
const faces = Object.values(
  import.meta.glob("../assets/gui/go*.jpg", { eager: true, import: "default" }) as Record<string, string>);

/** Every slider gets its own eye, and keeps it. */
export const eyeFor = (name: string) =>
  `url(${eyes[[...name].reduce((n, c) => n + c.charCodeAt(0) * 7, 0) % eyes.length]})`;

/** The face on the big button. It comes apart while an image is being made. */
export function useFace(melting: boolean) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (!melting) { setI(0); return; }
    setI(1);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setInterval(() => setI((n) => (n % (faces.length - 1)) + 1), 450);
    return () => clearInterval(timer);
  }, [melting]);
  return faces[i];
}

interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  show?: string;
  ends?: string[];
  /** Where the colored part starts. ψ grows from 0, in the middle. */
  from?: number;
  disabled?: boolean;
  onChange: (value: number) => void;
}

export function Slider({ label, value, min, max, step, show, ends, from = min, disabled, onChange }: SliderProps) {
  const at = (v: number) => ((Math.min(max, Math.max(min, v)) - min) / (max - min)) * 100;
  const [a, b] = [at(from), at(value)].sort((x, y) => x - y);
  return (
    <label className={"slider" + (disabled ? " slider--off" : "")}>
      <span className="slider__name">{label}</span>
      <output className="slider__value">{show ?? value.toFixed(2)}</output>
      <input type="range" aria-label={label} min={min} max={max} step={step} value={value} disabled={disabled}
        style={{ "--a": `${a}%`, "--b": `${b}%`, "--eye": eyeFor(label) } as CSSProperties}
        onChange={(e) => onChange(parseFloat(e.target.value))} />
      {ends && <span className="slider__ends">{ends.map((e) => <span key={e}>{e}</span>)}</span>}
    </label>
  );
}

/** One choice out of a few, as a row of pills. */
export function Pills<T extends string | number>({ label, options, value, onChange, disabled }: {
  label: string; options: [T, string][]; value: T | null; onChange: (v: T) => void; disabled?: boolean;
}) {
  return (
    <div className="pills" role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} type="button" className="pill" aria-pressed={v === value} disabled={disabled}
          onClick={() => onChange(v)}>{text}</button>
      ))}
    </div>
  );
}

/** A padlock. Hallucinate leaves locked things alone. */
export function Lock({ id, name }: { id: LockId; name: string }) {
  const { locks, toggleLock } = useGeneratorStore();
  const on = locks.includes(id);
  return (
    <button type="button" className="lock" aria-pressed={on} aria-label={`Lock ${name}`}
      title={on ? "Locked. Hallucinate won't touch it." : "Lock it, so Hallucinate leaves it alone"} onClick={() => toggleLock(id)}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={on ? "M7.5 11V8a4.5 4.5 0 0 1 9 0v3" : "M7.5 11V7a4.5 4.5 0 0 1 8.7-1.6"} fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
        <rect x="4.5" y="10.5" width="15" height="10.5" rx="3.2" fill="currentColor" />
      </svg>
    </button>
  );
}

/** A heading with its padlock. */
export function Heading({ children, lock, name, htmlFor }: { children: ReactNode; lock: LockId; name: string; htmlFor?: string }) {
  return (
    <div className="group__head">
      {htmlFor ? <label className="group__name" htmlFor={htmlFor}>{children}</label> : <h3 className="group__name">{children}</h3>}
      <Lock id={lock} name={name} />
    </div>
  );
}
