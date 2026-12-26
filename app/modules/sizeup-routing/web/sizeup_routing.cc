// Valhalla for the browser (S28, D44): the same open / route / matrix as the Android module.
#include <emscripten/bind.h>
#include <boost/property_tree/json_parser.hpp>
#include <valhalla/tyr/actor.h>
#include <memory>
#include <sstream>
#include <string>

static std::unique_ptr<valhalla::tyr::actor_t> actor;

// config: Valhalla's config as JSON, with mjolnir.tile_extract naming a tar already written to the FS.
bool open_tiles(const std::string& config) {
  std::stringstream ss(config);
  boost::property_tree::ptree pt;
  boost::property_tree::read_json(ss, pt);
  actor = std::make_unique<valhalla::tyr::actor_t>(pt, true);
  return true;
}
// Errors come back as {"error": "..."} so JavaScript gets Valhalla's own message.
template <typename F> std::string guarded(F f) {
  try { return f(); } catch (const std::exception& e) {
    std::string m = e.what(), out = "{\"error\":\"";
    for (char c : m) { if (c == '"' || c == '\\') out += '\\'; out += (c == '\n' ? ' ' : c); }
    return out + "\"}";
  }
}
std::string route(const std::string& req) { return guarded([&] { return actor->route(req); }); }
std::string matrix(const std::string& req) { return guarded([&] { return actor->matrix(req); }); }
void close_tiles() { actor.reset(); }

EMSCRIPTEN_BINDINGS(sizeup_routing) {
  emscripten::function("open", &open_tiles);
  emscripten::function("route", &route);
  emscripten::function("matrix", &matrix);
  emscripten::function("close", &close_tiles);
}
