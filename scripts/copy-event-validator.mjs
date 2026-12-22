import { copyFile } from 'node:fs/promises';

await copyFile(
  new URL('../src/generated/event-validator.js', import.meta.url),
  new URL('../dist/generated/event-validator.js', import.meta.url),
);
