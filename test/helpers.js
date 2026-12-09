import { create, ts } from '@custom-elements-manifest/analyzer';
// The analyzer has no exports map, so its Lit support can be loaded the way its
// CLI loads it for --litelement, and run in the same order: Lit, then plugins.
import { litPlugin } from '@custom-elements-manifest/analyzer/src/features/framework-plugins/lit/lit.js';
import { contentHintsPlugin } from '../index.js';

/**
 * Analyzes source files the way `cem analyze` does, with this plugin in the
 * config. Pass `lit: true` for `--litelement`, `plugin: false` to leave it out, and
 * `before` for plugins to run ahead of it.
 */
export function analyze(files, options = {}, { lit = false, plugin = true, before = [] } = {}) {
  const modules = Object.entries(typeof files === 'string' ? { 'src/my-element.ts': files } : files).map(
    ([path, source]) => ts.createSourceFile(path, source, ts.ScriptTarget.ES2015, true)
  );
  const plugins = [...(lit ? litPlugin() : []), ...before, ...(plugin ? [contentHintsPlugin(options)] : [])];
  return create({ modules, plugins });
}

export function declaration(manifest, name, path = 'src/my-element.ts') {
  return manifest.modules.find(module => module.path === path).declarations.find(item => item.name === name);
}

export const member = (declaration, name, kind) =>
  declaration.members?.find(item => item.name === name && (!kind || item.kind === kind));
