-- Starts Path of Building without a window, on Lua 5.2 in WebAssembly.
package.path = "/?.lua;/lua/?.lua;/lua/?/init.lua"
unpack = unpack or table.unpack
loadstring = loadstring or load
math.pow = math.pow or function(a, b) return a ^ b end
math.atan2 = math.atan2 or math.atan
bit = { lshift = bit32.lshift, rshift = bit32.rshift, band = bit32.band, bor = bit32.bor, bxor = bit32.bxor, bnot = bit32.bnot,
	tobit = function(v) local n = v % 0x100000000; return n >= 0x80000000 and n - 0x100000000 or n end }
package.loaded.bit = bit
jit = { version = "wasm", opt = { start = function() end, stop = function() end }, off = function() end, on = function() end }
package.loaded.jit = jit
arg = {}
dofile("_SimpleGraphic.def.lua")
Inflate, Deflate = HostInflate, HostDeflate
function GetVirtualScreenSize() return 1920, 1080 end
__callbackTable__ = {}
function runCallback(name, ...)
	if __callbackTable__[name] then return __callbackTable__[name](...)
	elseif __mainObject__ and __mainObject__[name] then return __mainObject__[name](__mainObject__, ...) end
end
local l_require = require
function require(name) if name == "lcurl.safe" then return end return l_require(name) end
dofile("Launch.lua")
__mainObject__.CheckForUpdate = function() end
runCallback("OnInit")
runCallback("OnFrame")
if __mainObject__.promptMsg then error(__mainObject__.promptMsg) end
build = __mainObject__.main.modes["BUILD"]
function newBuild()
	if GlobalCache and GlobalCache.cachedData then wipeGlobalCache() end
	__mainObject__.main:SetMode("BUILD", false, "Build")
	runCallback("OnFrame")
end
function loadBuildFromXML(xmlText, name)
	__mainObject__.main:SetMode("BUILD", false, name or "", xmlText)
	runCallback("OnFrame")
end
return "ready"
