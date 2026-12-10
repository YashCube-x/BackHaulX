"use client";

import { useState, type InputHTMLAttributes } from "react";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "value"> & { value: number };

/**
 * Drop-in `<input type="number">` for numeric state. Keeps the typed text locally so clearing the
 * field shows an empty box (not a stuck "0") and typing never produces "05". The parent still gets
 * the normal change event (`Number(e.target.value)` is 0 when empty).
 */
export function NumInput({ value, onChange, ...rest }: Props) {
  const [text, setText] = useState(String(value));
  const [prev, setPrev] = useState(value);

  // Re-sync when the parent changes the value itself (e.g. hub select), not while the user is typing.
  if (value !== prev) {
    setPrev(value);
    if (Number(text === "" ? 0 : text) !== value) setText(String(value));
  }

  return (
    <input
      {...rest}
      type="number"
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        setPrev(Number(e.target.value));
        onChange?.(e);
      }}
    />
  );
}
