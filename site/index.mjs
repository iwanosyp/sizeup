// The Worker behind sizeup.au. Build first: node build.mjs writes dist/files.js.
import files from './dist/files.js';
import { serve } from './serve.mjs';

export default { fetch: (request) => serve(files, request) };
