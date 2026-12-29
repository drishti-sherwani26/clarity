import type { ComponentProps } from "react";
import { clsx } from "clsx";
import { twMerge } from "tailwind-merge";
export function Input({ className, ...props }: ComponentProps<"input">) {
  return (
    <input
      data-slot="input"
      className={twMerge(
        clsx(
          "h-10 min-w-0 w-full rounded-xl border px-3 text-sm disabled:opacity-50",
          className,
        ),
      )}
      {...props}
    />
  );
}
