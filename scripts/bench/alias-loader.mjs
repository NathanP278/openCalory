import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const fallbackRootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

function getSrcDir() {
  const cwdSrc = path.join(process.cwd(), 'src');
  try {
    if (fs.statSync(cwdSrc).isDirectory()) return cwdSrc;
  } catch {
    // fallback
  }
  return path.join(fallbackRootDir, 'src');
}

function resolveTsFile(basePath) {
  const candidates = [
    basePath,
    `${basePath}.ts`,
    `${basePath}.tsx`,
    `${basePath}.mts`,
    `${basePath}.mjs`,
    `${basePath}.js`,
    path.join(basePath, 'index.ts'),
    path.join(basePath, 'index.tsx'),
    path.join(basePath, 'index.js'),
  ];
  for (const candidate of candidates) {
    try {
      if (fs.statSync(candidate).isFile()) return pathToFileURL(candidate).href;
    } catch {
      // continue
    }
  }
  return null;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@/')) {
      const target = resolveTsFile(path.join(getSrcDir(), specifier.slice(2)));
      if (target) return { url: target, shortCircuit: true };
    }
    if ((specifier.startsWith('./') || specifier.startsWith('../')) && context.parentURL?.startsWith('file:')) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const target = resolveTsFile(path.resolve(parentDir, specifier));
      if (target) return { url: target, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});
