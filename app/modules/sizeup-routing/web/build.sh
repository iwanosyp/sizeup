#!/usr/bin/env bash
# Builds sizeup-routing.mjs and .wasm: Valhalla 3.9.3 for the browser (S28, D44). About 20 minutes
# on 4 cores. Needs cmake, ninja, git, curl and a C++ compiler for the host protoc. W is a work folder.
#   bash build.sh [W]
# The same Valhalla version as pyvalhalla 3.9.3, which builds the packs' routing.tar, so the tiles match.
set -euo pipefail
H=$(cd "$(dirname "$0")" && pwd); W=${1:-$HOME/valhalla-wasm}; mkdir -p "$W"; cd "$W"
[ -d emsdk ] || git clone -q --depth 1 https://github.com/emscripten-core/emsdk.git
(cd emsdk && ./emsdk install latest >/dev/null && ./emsdk activate latest >/dev/null)
source emsdk/emsdk_env.sh >/dev/null 2>&1; C=$(em-config CACHE); EH=-fwasm-exceptions
embuilder build zlib boost_headers >/dev/null
# Protobuf 21, the last before Abseil: protoc for this machine, the library for the browser.
[ -d protobuf-3.21.12 ] || curl -sL https://github.com/protocolbuffers/protobuf/releases/download/v21.12/protobuf-cpp-3.21.12.tar.gz | tar xz
(cd protobuf-3.21.12 && cmake -S . -B host -G Ninja -Dprotobuf_BUILD_TESTS=OFF -DCMAKE_BUILD_TYPE=Release -DCMAKE_INSTALL_PREFIX="$W/host" >/dev/null && ninja -C host install >/dev/null)
(cd protobuf-3.21.12 && emcmake cmake -S . -B wasm -G Ninja -Dprotobuf_BUILD_TESTS=OFF -Dprotobuf_BUILD_PROTOC_BINARIES=OFF -DCMAKE_BUILD_TYPE=Release -DCMAKE_CXX_FLAGS=$EH -DCMAKE_INSTALL_PREFIX="$W/sysroot" >/dev/null && ninja -C wasm install >/dev/null)
mkdir -p sysroot/lib/pkgconfig; printf 'Name: zlib\nDescription: zlib, emscripten port\nVersion: 1.3.1\nLibs: -sUSE_ZLIB=1\nCflags: -sUSE_ZLIB=1\n' > sysroot/lib/pkgconfig/zlib.pc
[ -d valhalla ] || git clone -q --depth 1 --branch 3.9.3 --recurse-submodules --shallow-submodules https://github.com/valhalla/valhalla
export PKG_CONFIG_PATH="$W/sysroot/lib/pkgconfig" PKG_CONFIG_LIBDIR="$W/sysroot/lib/pkgconfig"
(cd valhalla && emcmake cmake -S . -B build -G Ninja -DCMAKE_BUILD_TYPE=Release -DCMAKE_CXX_FLAGS=$EH \
  -DENABLE_TOOLS=OFF -DENABLE_DATA_TOOLS=OFF -DENABLE_SERVICES=OFF -DENABLE_HTTP=OFF -DENABLE_PYTHON_BINDINGS=OFF -DENABLE_TESTS=OFF \
  -DENABLE_GEOTIFF=OFF -DENABLE_LZ4=OFF -DENABLE_CCACHE=OFF -DENABLE_STATIC_LIBRARY_MODULES=ON -DENABLE_BENCHMARKS=OFF \
  -DBoost_INCLUDE_DIR="$C/sysroot/include" -DProtobuf_DIR="$W/sysroot/lib/cmake/protobuf" -DProtobuf_PROTOC_EXECUTABLE="$W/host/bin/protoc" \
  -DCMAKE_FIND_ROOT_PATH="$W/sysroot;$C/sysroot" >/dev/null && ninja -C build valhalla >/dev/null)
B=$W/valhalla/build; V=$W/valhalla; T=$V/third_party
L=""; for m in tyr thor odin loki meili sif skadi baldr midgard; do L="$L $B/src/$m/libvalhalla-$m.a"; done
em++ -O3 -std=c++20 $EH "$H/sizeup_routing.cc" -I"$V" -I"$V/valhalla" -I"$B" -I"$B/src" -I"$B/valhalla" -I"$W/sysroot/include" \
  -I"$T/rapidjson/include" -I"$T/date/include" -I"$T/unordered_dense/include" -I"$T/protozero/include" \
  -sUSE_ZLIB=1 -sUSE_BOOST_HEADERS=1 -lembind -Wl,--start-group $L "$B/src/libvalhalla.a" "$B/src/valhalla/proto/libvalhalla-proto.a" "$W/sysroot/lib/libprotobuf-lite.a" -Wl,--end-group \
  -sALLOW_MEMORY_GROWTH=1 -sMODULARIZE=1 -sEXPORT_ES6=1 -sEXPORTED_RUNTIME_METHODS=FS -sENVIRONMENT=web,worker,node -o "$H/sizeup-routing.mjs"
ls -la "$H"/sizeup-routing.*
