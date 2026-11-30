import { copyFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const require = createRequire(import.meta.url);
const sdk = require('@ui-sdk/web/package.json');
const target = new URL('../meeting-planner/vendor/', import.meta.url);

await build({
  stdin: {
    contents: 'import "@ui-sdk/web/date-picker"; import "@ui-sdk/web/select";',
    resolveDir: dirname(fileURLToPath(import.meta.url)),
  },
  outfile: fileURLToPath(new URL('ui-sdk.js', target)),
  bundle: true,
  format: 'esm',
  minify: true,
  banner: { js: `// UI SDK ${sdk.version} (Apache-2.0). See UI-SDK-LICENSE.txt.` },
});

await copyFile(
  join(dirname(require.resolve('@ui-sdk/web/package.json')), 'LICENSE'),
  new URL('UI-SDK-LICENSE.txt', target),
);
