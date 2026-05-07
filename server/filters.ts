export const ignoredNames = new Set([
  ".git",
  ".hg",
  ".svn",
  "node_modules",
  "dist",
  "build",
  "coverage",
  ".next",
  ".nuxt",
  ".svelte-kit",
  ".cache",
  ".turbo",
  ".vite",
  ".agent-command",
  "__pycache__",
  ".venv",
  "venv",
  "target"
]);

const ignoredExactFiles = new Set([".env", ".env.local", ".env.production", ".env.development"]);

export function shouldIgnorePathSegment(name: string): boolean {
  const normalized = name.toLowerCase();
  if (ignoredNames.has(name) || ignoredNames.has(normalized) || ignoredExactFiles.has(name) || ignoredExactFiles.has(normalized)) {
    return true;
  }
  return normalized.endsWith(".pem") || normalized.endsWith(".key") || normalized.includes("secret") || normalized.includes("token");
}
