import { clsx, type ClassValue } from 'clsx'

/** Joins class names, skipping falsy values. */
export function cn(...inputs: ClassValue[]): string {
  return clsx(inputs)
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}
