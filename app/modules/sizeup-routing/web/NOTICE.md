# The browser routing engine

`sizeup-routing.wasm` and `.mjs` are built by `build.sh` from:

- Valhalla 3.9.3, MIT licence, © Valhalla contributors (https://github.com/valhalla/valhalla), with its bundled
  rapidjson (MIT), date (MIT), unordered_dense (MIT) and protozero (BSD-2-Clause)
- Protocol Buffers 3.21.12, BSD-3-Clause, © Google
- Boost headers, Boost Software Licence 1.0; zlib, zlib licence (through Emscripten)
- Emscripten's runtime, MIT

`node check.mjs path/to/routing.tar` routes across the Bellarine test area (13.11 km on 26 Dec 2026,
the same as pyvalhalla 3.9.3 on the same tiles).

`config.json` is pyvalhalla's default config with the tiles at `/t/routing.tar` and smaller label reserves
(`thor.max_reserved_labels_count_*`): the defaults reserve more than a browser's 2 GB on a 20-hydrant table.
