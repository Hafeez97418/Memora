"use client";

import * as React from "react";
import { Eye, EyeOff } from "lucide-react";
import { cn } from "@/lib/utils";

const PIN_LENGTH = 6;

interface PinInputProps {
  id: string;
  label: string;
  value: string;
  onChange: (nextValue: string) => void;
  disabled?: boolean;
  invalid?: boolean;
  autoFocus?: boolean;
  onComplete?: (pin: string) => void;
  className?: string;
}

export function PinInput({
  id,
  label,
  value,
  onChange,
  disabled = false,
  invalid = false,
  autoFocus = false,
  onComplete,
  className,
}: PinInputProps) {
  const [revealed, setRevealed] = React.useState(false);
  const inputRefs = React.useRef<Array<HTMLInputElement | null>>([]);

  const digits = React.useMemo(() => {
    const clean = value.replace(/\D/g, "").slice(0, PIN_LENGTH);
    return Array.from({ length: PIN_LENGTH }, (_, idx) => clean[idx] ?? "");
  }, [value]);

  React.useEffect(() => {
    if (autoFocus && !disabled) {
      inputRefs.current[0]?.focus();
    }
  }, [autoFocus, disabled]);

  const updateDigits = (nextDigits: string[]) => {
    const joined = nextDigits.join("").replace(/\D/g, "").slice(0, PIN_LENGTH);
    onChange(joined);
    if (joined.length === PIN_LENGTH && onComplete) {
      onComplete(joined);
    }
  };

  const handleDigitChange = (index: number, raw: string) => {
    const cleaned = raw.replace(/\D/g, "");
    if (!cleaned) {
      const next = [...digits];
      next[index] = "";
      updateDigits(next);
      return;
    }

    // Handle multi-digit paste or mobile autofill
    if (cleaned.length > 1) {
      const next = [...digits];
      for (let i = 0; i < cleaned.length && index + i < PIN_LENGTH; i += 1) {
        next[index + i] = cleaned[i];
      }
      updateDigits(next);
      const focusTarget = Math.min(index + cleaned.length, PIN_LENGTH - 1);
      inputRefs.current[focusTarget]?.focus();
      return;
    }

    const next = [...digits];
    next[index] = cleaned;
    updateDigits(next);

    if (index < PIN_LENGTH - 1) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleKeyDown = (
    index: number,
    event: React.KeyboardEvent<HTMLInputElement>
  ) => {
    if (event.key === "Backspace") {
      if (digits[index]) {
        const next = [...digits];
        next[index] = "";
        updateDigits(next);
      } else if (index > 0) {
        const next = [...digits];
        next[index - 1] = "";
        updateDigits(next);
        inputRefs.current[index - 1]?.focus();
      }
      event.preventDefault();
    } else if (event.key === "ArrowLeft" && index > 0) {
      inputRefs.current[index - 1]?.focus();
      event.preventDefault();
    } else if (event.key === "ArrowRight" && index < PIN_LENGTH - 1) {
      inputRefs.current[index + 1]?.focus();
      event.preventDefault();
    }
  };

  const handlePaste = (event: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = event.clipboardData
      .getData("text")
      .replace(/\D/g, "")
      .slice(0, PIN_LENGTH);
    if (!pasted) return;
    event.preventDefault();
    const next = Array.from(
      { length: PIN_LENGTH },
      (_, idx) => pasted[idx] ?? ""
    );
    updateDigits(next);
    const focusIdx = Math.min(pasted.length, PIN_LENGTH - 1);
    inputRefs.current[focusIdx]?.focus();
  };

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor={`${id}-0`}
          className="text-sm font-medium text-foreground"
        >
          {label}
        </label>
        <button
          type="button"
          onClick={() => setRevealed((prev) => !prev)}
          disabled={disabled}
          aria-label={revealed ? `Hide ${label}` : `Show ${label}`}
          className="inline-flex min-h-8 items-center gap-1 rounded-md px-2 text-xs text-text-muted transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
        >
          {revealed ? (
            <EyeOff className="size-3.5" aria-hidden="true" />
          ) : (
            <Eye className="size-3.5" aria-hidden="true" />
          )}
          <span>{revealed ? "Hide" : "Show"}</span>
        </button>
      </div>

      <div
        role="group"
        aria-label={label}
        className="grid grid-cols-6 gap-2 sm:gap-2.5"
      >
        {digits.map((digit, index) => (
          <input
            key={index}
            ref={(el) => {
              inputRefs.current[index] = el;
            }}
            id={`${id}-${index}`}
            type={revealed ? "text" : "password"}
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={PIN_LENGTH}
            autoComplete="off"
            value={digit}
            disabled={disabled}
            aria-label={`${label} digit ${index + 1} of ${PIN_LENGTH}`}
            aria-invalid={invalid || undefined}
            onChange={(event) => handleDigitChange(index, event.target.value)}
            onKeyDown={(event) => handleKeyDown(index, event)}
            onPaste={handlePaste}
            className={cn(
              "h-12 w-full rounded-lg border bg-surface text-center text-lg font-semibold text-foreground transition-colors outline-none focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-ring/35 disabled:cursor-not-allowed disabled:opacity-50",
              invalid
                ? "border-destructive focus-visible:border-destructive focus-visible:ring-destructive/25"
                : "border-border hover:border-border-strong"
            )}
          />
        ))}
      </div>
    </div>
  );
}
