// Runs Path of Building's Lua data files in a Lua VM (wasmoon, a build-time dependency only) and hands their tables out as JSON.
// Used by data.mjs; the site itself never loads Lua.
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { LuaFactory } from 'wasmoon';

const PRELUDE = String.raw`
-- Stand-ins for what the program around the data files provides
bit = {
	bor = function(...) local r = 0 for _, v in ipairs({...}) do r = r | v end return r end,
	band = function(a, ...) for _, v in ipairs({...}) do a = a & v end return a end,
	bxor = function(a, b) return a ~ b end, bnot = function(a) return ~a end,
	lshift = function(a, b) return a << b end, rshift = function(a, b) return a >> b end,
}
unpack = table.unpack
ConPrintf = function() end
function runFile(path, ...)
	local text = readSource(path)
	if not text then error("no such file: " .. path) end
	local chunk, err = load(text, "@" .. path)
	if not chunk then error(err) end
	return chunk(...)
end
function LoadModule(path, ...)
	if path == "Modules/StatDescriber" then return function() end end
	return runFile(path:gsub("%.lua$", "") .. ".lua", ...)
end
function require(name) return LoadModule((name:gsub("%.", "/"))) end

-- Modifiers are remembered, so they can be told apart from other tables that have a name and a type
isMod = setmetatable({ }, { __mode = "k" })
function makeSkillMod(modName, modType, modVal, flags, keywordFlags, ...)
	-- One entry (AvoidStun in SkillStatMap.lua) forgets the two flag arguments; flags cannot be a table, so it is read as the tag it is meant to be
	if type(flags) == "table" then return makeSkillMod(modName, modType, modVal, 0, 0, flags, keywordFlags, ...) end
	local mod = { name = modName, type = modType, value = modVal, flags = flags or 0, keywordFlags = keywordFlags or 0, ... }
	isMod[mod] = true
	return mod
end
function makeFlagMod(modName, ...) return makeSkillMod(modName, "FLAG", true, 0, 0, ...) end
function makeSkillDataMod(dataKey, dataValue, ...) return makeSkillMod("SkillData", "LIST", { key = dataKey, value = dataValue }, 0, 0, ...) end

local escapes = { ['"'] = '\\"', ["\\"] = "\\\\", ["\n"] = "\\n", ["\r"] = "\\r", ["\t"] = "\\t" }
local function quote(s) return '"' .. s:gsub('[%c"\\]', function(c) return escapes[c] or ("\\u%04x"):format(c:byte()) end) .. '"' end
local function flagText(n) return '"' .. ("%d"):format(n) .. '"' end

-- An empty Lua table does not say whether it is a list or a map: a field is a map when it is one wherever it has contents.
local function vote(t, votes)
	for k, v in pairs(t) do
		if type(v) == "table" then
			if type(k) == "string" and next(v) ~= nil and v[1] == nil then votes[k] = true end
			vote(v, votes)
		end
	end
end

-- opts.skip[field]: leave the field out. opts.keyed[field]: numbers in this table are levels or ids and are kept as they are.
-- opts.field: the field name the whole table counts as.
-- A function is filed under the first key on the way to it, then the rest of the path.
function toJson(root, opts)
	local skip, keyed, functions, votes = opts.skip or { }, opts.keyed or { }, { }, { }
	vote(root, votes)
	local out, n = { }, 0
	local function put(s) n = n + 1 out[n] = s end
	local function key(path) return path[1] .. "/" .. table.concat(path, ".", 2) end
	local write
	local function at(path, step, v, field, row, mapped)
		path[#path + 1] = tostring(step)
		write(v, path, field, row, mapped)
		path[#path] = nil
	end
	local function fields(t, path, count, first, mapped)
		local names = { }
		for k, v in pairs(t) do
			if not (math.type(k) == "integer" and k >= 1 and k <= count) and not skip[k] then
				local kind = type(k)
				if kind ~= "string" and math.type(k) ~= "integer" then error("cannot write key " .. tostring(k) .. " at " .. table.concat(path, ".")) end
				names[#names + 1] = k
			end
		end
		table.sort(names, function(a, b)
			if type(a) == type(b) then return a < b end
			return type(a) == "number"
		end)
		for _, k in ipairs(names) do
			if not first then put(",") end
			first = false
			put(quote(tostring(k))) put(":")
			at(path, k, t[k], k, nil, mapped)
		end
	end
	write = function(v, path, field, row, mapped)
		local kind = type(v)
		if kind == "string" then put(quote(v))
		elseif kind == "boolean" then put(tostring(v))
		elseif kind == "number" then
			if v ~= v or v == math.huge or v == -math.huge then error("not a JSON number at " .. table.concat(path, ".")) end
			put(math.type(v) == "integer" and ("%d"):format(v) or ("%.17g"):format(v))
		elseif kind == "function" then
			local info = debug.getinfo(v, "S")
			functions[#functions + 1] = ("%s\t%s:%d-%d"):format(key(path), info.source:sub(2), info.linedefined, info.lastlinedefined)
			put('{"$fn":') put(quote(key(path))) put("}")
		elseif kind == "table" and isMod[v] then
			put('{"$mod":') put(quote(v.name)) put(',"type":') put(quote(v.type))
			if v.value ~= nil then put(',"value":') at(path, "value", v.value, "value") end
			if v.flags ~= 0 then put(',"flags":' .. flagText(v.flags)) end
			if v.keywordFlags ~= 0 then put(',"keywordFlags":' .. flagText(v.keywordFlags)) end
			-- #v is not safe when a call passes nil between two tags, so the highest index is looked up
			local last = 0
			for k in pairs(v) do if math.type(k) == "integer" and k > last then last = k end end
			if last > 0 then
				put(',"tags":[')
				local first = true
				for i = 1, last do
					if v[i] ~= nil then
						if not first then put(",") end
						at(path, "tags." .. (i - 1), v[i])
						first = false
					end
				end
				put("]")
			end
			put("}")
		elseif kind == "table" then
			local count, others, onlyTrue = 0, false, true
			if not keyed[field] then while v[count + 1] ~= nil do count = count + 1 if v[count] ~= true then onlyTrue = false end end end
			-- { [SkillType.Attack] = true } is a set of ids, even when the ids happen to run from 1
			if count > 0 and onlyTrue then count = 0 end
			for k in pairs(v) do if not (math.type(k) == "integer" and k >= 1 and k <= count) and not skip[k] then others = true end end
			-- The entries of a stat map are lists of modifiers, also when they only hold named fields
			local list = count > 0 or (mapped and not v[1]) or (not others and not (votes[field] or keyed[field] or row))
			if list and others then put('{"$list":') end
			if list then
				put("[")
				for i = 1, count do
					if i > 1 then put(",") end
					at(path, i - 1, v[i])
				end
				put("]")
				if others then fields(v, path, count, false) put("}") end
			else
				put("{")
				local names, first = { }, true
				if keyed[field] then
					for k in pairs(v) do names[#names + 1] = k end
					table.sort(names)
					for _, k in ipairs(names) do
						if not first then put(",") end
						first = false
						put(quote(tostring(k))) put(":")
						at(path, k, v[k], nil, field == "levels")
					end
				else
					fields(v, path, 0, true, field == "statMap")
				end
				put("}")
			end
		else error("cannot write a " .. kind .. " at " .. table.concat(path, ".")) end
	end
	write(root, { }, opts.field)
	table.sort(functions)
	return table.concat(out), table.concat(functions, "\n")
end
`;

/** A Lua VM with Path of Building's constants loaded and its source files readable. */
export async function openPob(src) {
  const git = (...args) => execFileSync('git', ['-C', src, ...args], { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] });
  // A sparse checkout may lack files that the commit has.
  const read = (path) => { try { return readFileSync(`${src}/src/${path}`, 'utf8'); } catch { try { return git('show', `HEAD:src/${path}`); } catch { return undefined; } } };
  const lua = await new LuaFactory().createEngine();
  lua.global.set('readSource', read);
  await lua.doString(PRELUDE);
  // Helpers the data files and Data.lua call, taken from Common.lua as they stand there.
  const common = read('Modules/Common.lua');
  for (const name of ['copyTable', 'isValueInArray', 'sanitiseText', 'tableConcat', 'triangular']) {
    const start = common.search(new RegExp(`^function ${name}\\(`, 'm')), end = common.indexOf('\nend', start);
    if (start < 0 || end < 0) throw new Error(`Modules/Common.lua no longer has ${name}`);
    await lua.doString(common.slice(start, end + 4));
  }
  await lua.doString('runFile("GameVersions.lua") runFile("Data/Global.lua")');
  return { lua, read, commit: git('rev-parse', 'HEAD').trim() };
}
