// The whole bridge between the page and Lua: start a state, run a chunk, hand back one string.
#include <stdlib.h>
#include <string.h>
#include <zlib.h>
#include <emscripten.h>
#include "lua.h"
#include "lualib.h"
#include "lauxlib.h"

int luaopen_utf8(lua_State *L);
static lua_State *L;
static char *last;

static int codec(lua_State *S, int inflating) {
  size_t n; const char *in = luaL_checklstring(S, 1, &n);
  z_stream z; memset(&z, 0, sizeof z);
  if ((inflating ? inflateInit(&z) : deflateInit(&z, Z_BEST_COMPRESSION)) != Z_OK) return 0;
  luaL_Buffer b; luaL_buffinit(S, &b);
  z.next_in = (Bytef *)in; z.avail_in = (uInt)n;
  int r;
  do {
    char *out = luaL_prepbuffer(&b);
    z.next_out = (Bytef *)out; z.avail_out = LUAL_BUFFERSIZE;
    r = inflating ? inflate(&z, Z_NO_FLUSH) : deflate(&z, Z_FINISH);
    luaL_addsize(&b, LUAL_BUFFERSIZE - z.avail_out);
  } while (r == Z_OK || (r == Z_BUF_ERROR && z.avail_out == 0));
  if (inflating) inflateEnd(&z); else deflateEnd(&z);
  if (r != Z_STREAM_END) return 0;
  luaL_pushresult(&b);
  return 1;
}
static int l_inflate(lua_State *S) { return codec(S, 1); }
static int l_deflate(lua_State *S) { return codec(S, 0); }
static int traceback(lua_State *S) { luaL_traceback(S, S, lua_tostring(S, 1), 1); return 1; }

EMSCRIPTEN_KEEPALIVE int pob_start(void) {
  L = luaL_newstate();
  if (!L) return 0;
  luaL_openlibs(L);
  luaL_requiref(L, "lua-utf8", luaopen_utf8, 0); lua_pop(L, 1);
  lua_register(L, "HostInflate", l_inflate);
  lua_register(L, "HostDeflate", l_deflate);
  return 1;
}
/* Runs a chunk. The answer is its first return value as text, or "\x01" followed by the error. */
EMSCRIPTEN_KEEPALIVE const char *pob_run(const char *code) {
  free(last); last = NULL;
  lua_settop(L, 0);
  lua_pushcfunction(L, traceback);
  int failed = luaL_loadstring(L, code) || lua_pcall(L, 0, 1, 1);
  size_t n; const char *s = luaL_tolstring(L, -1, &n);
  last = malloc(n + 2);
  last[0] = 1; memcpy(last + failed, s, n + 1);
  lua_settop(L, 0);
  return last;
}
