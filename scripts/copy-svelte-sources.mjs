// `tsc` skips `.svelte` sources, but Metro needs them in the installed package
import fs from 'node:fs';
import path from 'node:path';
import { publishablePackageEntries } from './lib/publishable-packages.mjs';

const PORT_TEMPLATES = path.resolve(
  import.meta.dirname,
  '../packages/react-migrator/src/port/svelte/runtime',
);

// `emit-svelte-declarations.mjs` needs the same file list to check every copied component
export function listSvelteFiles(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    // The migrator copies these templates into apps alongside their generated imports
    if (path.resolve(full) === PORT_TEMPLATES) continue;
    if (entry.isDirectory()) out.push(...listSvelteFiles(full));
    else if (entry.isFile() && entry.name.endsWith('.svelte')) out.push(full);
  }
  return out;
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
