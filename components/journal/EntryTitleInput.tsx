"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

interface EntryTitleInputProps {
  value: string;
  onChange: (nextTitle: string) => void;
  onBlur?: () => void;
  onEnterKey?: () => void;
  disabled?: boolean;
  className?: string;
}

export function EntryTitleInput({
  value,
  onChange,
  onBlur,
  onEnterKey,
  disabled = false,
  className,
}: EntryTitleInputProps) {
  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      onEnterKey?.();
    }
  };

  return (
    <div className={cn("flex flex-col gap-1", className)}>
      <label htmlFor="journal-entry-title" className="sr-only">
        Entry title
      </label>
      <input
        id="journal-entry-title"
        type="text"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onBlur={onBlur}
        onKeyDown={handleKeyDown}
        disabled={disabled}
        placeholder="Untitled entry"
        autoComplete="off"
        className="w-full border-0 bg-transparent font-serif text-[26px] leading-[1.22] font-normal tracking-[-0.015em] text-foreground placeholder:text-text-muted/70 focus:outline-none disabled:opacity-60 sm:text-[32px]"
      />
    </div>
  );
}
