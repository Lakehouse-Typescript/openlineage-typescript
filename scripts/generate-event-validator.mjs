import { readFile, writeFile } from 'node:fs/promises';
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
const validate = ajv.compile(schema);
const code = standaloneCode(ajv, validate);
const bundle = await build({
  stdin: { contents: code, resolveDir: root, sourcefile: 'event-validator.cjs' },
  bundle: true,
  platform: 'browser',
  format: 'esm',
  write: false,
});

const directory = path.join(root, 'src/generated');
await writeFile(path.join(directory, 'event-validator.js'),
  '// Generated from spec/OpenLineage.json.\n' + bundle.outputFiles[0].text);
await writeFile(path.join(directory, 'event-validator.d.ts'), `
declare const validateEvent: {
  (value: unknown): boolean;
  errors: readonly { instancePath: string; keyword: string; message?: string }[] | null;
};
export default validateEvent;
`);
