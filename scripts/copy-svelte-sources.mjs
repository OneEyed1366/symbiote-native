// `tsc` skips `.svelte` sources, but Metro needs them in the installed package
import fs from 'node:fs';
import path from 'node:path';
import { publishablePackageEntries } from './lib/publishable-packages.mjs';

export function listFilesWithSuffix(dir, suffix, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) listFilesWithSuffix(full, suffix, out);
    else if (entry.isFile() && entry.name.endsWith(suffix)) out.push(full);
  }
  return out;
}

// `emit-svelte-declarations.mjs` needs the same file list to check every copied component
export function listSvelteFiles(dir) {
  return listFilesWithSuffix(dir, '.svelte');
}

export function copySvelteSources(pkgDir) {
  const srcDir = path.join(pkgDir, 'src');
  const buildDir = path.join(pkgDir, 'build');
  let filesCopied = 0;
  for (const file of listSvelteFiles(srcDir)) {
    const relative = path.relative(srcDir, file);
    const dest = path.join(buildDir, relative);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(file, dest);
    filesCopied++;
  }
  return filesCopied;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  let totalFiles = 0;
  for (const { dir } of publishablePackageEntries()) {
    totalFiles += copySvelteSources(dir);
  }
  console.log(`.svelte files copied to build/: ${totalFiles}`);
}
