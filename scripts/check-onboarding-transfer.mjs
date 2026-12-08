import assert from 'node:assert/strict';
import {test} from 'node:test';
import {build} from 'esbuild';

const bundled = await build({
  entryPoints: [new URL('../app/lib/onboarding-copy.ts', import.meta.url).pathname],
  bundle: true, format: 'esm', platform: 'node', write: false,
});
const {copyLimit, exportOnboardingCopy, importOnboardingCopy} = await import(
  'data:text/javascript;base64,' + Buffer.from(bundled.outputFiles[0].contents).toString('base64')
);

const copy = {approved: 'Benvenutə.\n\nSee you at the "archive" 🌵', declined: 'Gracias.\nHasta pronto.'};
const document = {version: 1, ...copy};

test('only editable wording travels, including line breaks and Unicode', () => {
  const file = exportOnboardingCopy({...copy, revision: 'old-revision', credentials: {test: true}});
  assert.deepEqual(JSON.parse(file), document);
  assert.deepEqual(importOnboardingCopy(file), copy);
});

test('unsupported formats and extra metadata cannot become an imported draft', () => {
  for (const invalid of [
    '', '{', 'null', '[]', '1', JSON.stringify(copy),
    JSON.stringify({...document, version: 2}),
    JSON.stringify({...document, version: '1'}),
    JSON.stringify({...document, revision: 'old-revision'}),
    JSON.stringify({...document, credentials: {test: true}}),
    JSON.stringify({...document, ['__proto__']: {unexpected: true}}),
  ]) {
    assert.throws(() => importOnboardingCopy(invalid));
  }
});

test('either invalid message rejects the entire file', () => {
  for (const field of ['approved', 'declined']) {
    const exact = {...document, [field]: 'x'.repeat(copyLimit)};
    assert.equal(importOnboardingCopy(JSON.stringify(exact))[field], exact[field]);
    for (const value of [undefined, null, [], {}, 20, '', ' \n ', 'x'.repeat(copyLimit + 1)]) {
      assert.throws(() => importOnboardingCopy(JSON.stringify({...document, [field]: value})));
    }
  }
});

test('a valid document padded past the file-size limit is rejected', () => {
  assert.throws(() => importOnboardingCopy(' '.repeat(16 * 1024) + JSON.stringify(document)));
});
