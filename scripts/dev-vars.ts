/// <reference types="node" />
import { readFileSync } from 'node:fs';

/** Reads KEY=VALUE lines from .dev.vars (git-ignored). */
export function readDevVars(path = '.dev.vars'): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m) vars[m[1]] = m[2].replace(/^"(.*)"$/, '$1');
  }
  return vars;
}
