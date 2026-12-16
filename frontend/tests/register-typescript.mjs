import { readFile } from "node:fs/promises";
import { register } from "node:module";
import { isMainThread } from "node:worker_threads";
import ts from "typescript";

const frontend = new URL("../", import.meta.url);

if (isMainThread) register(import.meta.url);

// Apply the same @/ paths as tsconfig and use the existing TypeScript dependency.
export function resolve(specifier, context, nextResolve) {
  const target = specifier.startsWith("@/")
    ? new URL(`${specifier.slice(2)}.ts`, frontend).href
    : specifier;
  return nextResolve(target, context);
}

export async function load(url, context, nextLoad) {
  if (!url.startsWith(frontend.href) || !url.endsWith(".ts")) return nextLoad(url, context);
  const source = await readFile(new URL(url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  return { format: "module", source: outputText, shortCircuit: true };
}
