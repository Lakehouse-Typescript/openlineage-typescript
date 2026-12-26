import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import standaloneCode from 'ajv/dist/standalone/index.js';
import addFormats from 'ajv-formats';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const schema = JSON.parse(await readFile(path.join(root, 'spec/OpenLineage.json'), 'utf8'));
const ajv = new Ajv2020({ strict: false, allErrors: true, code: { source: true } });
addFormats(ajv, { mode: 'full' });
ajv.addSchema(schema);
const validators = { event: schema.$id };
const facets = path.join(root, 'spec/facets');
for (const file of (await readdir(facets)).sort()) {
  if (!file.endsWith('.json')) continue;
  const facet = JSON.parse(await readFile(path.join(facets, file), 'utf8'));
  ajv.addSchema(facet);
  for (const [name, definition] of Object.entries(facet.$defs)) {
    if (name.endsWith('Facet') && definition.allOf) {
      validators[name] = `${facet.$id}#/$defs/${name}`;
    }
  }
}
// Use the exact versioned schema URI. Never load custom schemas from the network.
const entries = Object.entries(validators).filter(([name]) => name !== 'event')
  .map(([name, url]) => `[${JSON.stringify(url)}, exports.${name}]`);
const code = standaloneCode(ajv, validators) +
  `\nmodule.exports = { event: exports.event, facets: new Map([${entries.join(',')}]) };`;
const bundle = await build({
  stdin: { contents: code, resolveDir: root, sourcefile: 'event-validator.cjs' },
  bundle: true,
  platform: 'browser',
  format: 'esm',
  minify: true,
  write: false,
});

const directory = path.join(root, 'src/generated');
await writeFile(path.join(directory, 'event-validator.js'),
  '// Generated from spec/OpenLineage.json and spec/facets/.\n' + bundle.outputFiles[0].text);
await writeFile(path.join(directory, 'event-validator.d.ts'), `
type Validator = {
  (value: unknown): boolean;
  errors: readonly { instancePath: string; keyword: string; message?: string }[] | null;
};
declare const validators: { event: Validator; facets: ReadonlyMap<string, Validator> };
export default validators;
`);
