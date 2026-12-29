import { useState } from "react";
export function useLocal<T>(key: string, seed: T) {
  const [value, set] = useState<T>(() => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? "null") ?? seed;
    } catch {
      return seed;
    }
  });
  return [
    value,
    (next: T) => {
      set(next);
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        alert("Storage unavailable. Changes will only last for this session.");
      }
    },
  ] as const;
}
