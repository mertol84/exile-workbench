-- What the site asks of Path of Building: load a build, change the supports of one skill, and read the sidebar back.
local json = require("dkjson")
local origin, created = {}, {}
local pristine -- the config sets as they are in the code
local byName

local function plain(s) return (tostring(s):gsub("%^x%x%x%x%x%x%x", ""):gsub("%^%d", "")) end
local function gemData(name)
	if not byName then
		byName = {}
		-- A few names belong to two gems: the real one and a copy that a unique item triggers. The real one is wanted, and the same one every time.
		local function rank(id) return ((id:find("Unique") or id:find("Triggered")) and 1000 or 0) + #id end
		local ids = {}
		for id, g in pairs(data.gems) do
			local old = ids[g.name]
			if not old or rank(id) < rank(old) or (rank(id) == rank(old) and id < old) then ids[g.name] = id; byName[g.name] = g end
		end
	end
	return byName[name]
end
local function isSupport(inst)
	local g = inst.gemData or gemData(inst.nameSpec)
	return g and g.grantedEffect and g.grantedEffect.support or false
end
local function frame() build.buildFlag = true; runCallback("OnFrame") end
local function findGroup(skill)
	for i, group in ipairs(build.skillsTab.socketGroupList) do
		if group.enabled ~= false and not group.source then
			for _, inst in ipairs(origin[group] or group.gemList) do
				if inst.nameSpec == skill and inst.enabled ~= false then return i, group end
			end
		end
	end
end
local function instance(name, level)
	local g = gemData(name)
	return { nameSpec = name, level = level or 1, quality = 0, enabled = true, count = 1, enableGlobal1 = true, enableGlobal2 = true, gemId = g and g.id, skillId = g and g.grantedEffectId }
end

-- The sidebar as Path of Building shows it, with the raw number of each row so two builds can be compared.
local function statRows(rows, list, actor, prefix)
	local out, skill = actor.output, actor.mainSkill
	for _, d in ipairs(list) do
		if not d.flag or (skill and skill.activeEffect.statSet.skillFlags[d.flag]) then
			if d.stat then
				local v = out[d.stat]
				if v and d.childStat then v = v[d.childStat] end
				if v and ((d.condFunc and d.condFunc(v, out)) or (not d.condFunc and v ~= 0)) and not d.hideStat then
					if d.stat == "SkillDPS" then
						for _, s in ipairs(out.SkillDPS) do
							rows[#rows + 1] = { label = (s.count and s.count ~= 1 and (string.format("%g", s.count) .. "x ") or "") .. plain(s.name), text = plain(build:FormatStat({ fmt = "1.f" }, s.dps * (s.count or 1))), v = s.dps * (s.count or 1), key = prefix .. "SkillDPS:" .. plain(s.name) }
						end
					elseif type(v) == "number" then
						local text = plain(build:FormatStat(d, v, out[d.overCapStat]))
						if d.suffix and (not d.suffixCondFunc or d.suffixCondFunc(v, out)) then
							local suffix = type(d.suffix) == "function" and d.suffix(v, out) or d.suffix
							if type(suffix) == "string" then text = text .. " (" .. plain(suffix) .. ")" end
						end
						local warn = out[d.stat .. "Warning"] or (d.warnFunc and d.warnColor and d.warnFunc(v, out))
						rows[#rows + 1] = { label = d.label, text = text, v = v, key = prefix .. d.stat .. (d.childStat and ("." .. d.childStat) or "") .. "|" .. d.label, lower = d.lowerIsBetter or nil, color = d.color and d.color:match("%^x(%x+)") or nil, warn = warn and true or nil }
					end
				end
			elseif d.label and d.condFunc and d.condFunc(out) then
				rows[#rows + 1] = { label = d.label, text = plain(tostring(out[d.labelStat]) .. "% (" .. tostring(d.val) .. ")"), key = prefix .. "label|" .. d.label }
			elseif #rows > 0 and not rows[#rows].gap then
				rows[#rows + 1] = { gap = true }
			end
		end
	end
end
local function sidebar()
	local rows, env = {}, build.calcsTab.mainEnv
	if env.minion then
		rows[#rows + 1] = { head = "Minion" }
		statRows(rows, build.minionDisplayStats, env.minion, "minion:")
		rows[#rows + 1] = { head = "Player" }
	end
	statRows(rows, build.displayStats, env.player, "")
	local warnings = {}
	for _, line in ipairs(build.controls.warnings and build.controls.warnings.lines or {}) do warnings[#warnings + 1] = plain(line) end
	return rows, warnings
end

local function configSets()
	local tab, out = build.configTab, {}
	for i, id in ipairs(tab.configSetOrderList) do out[i] = { id = id, title = plain(tab.configSets[id].title or "Default") } end
	return out
end
local function describe()
	local groups = {}
	for i, group in ipairs(build.skillsTab.socketGroupList) do
		if group.enabled ~= false and not group.source then
			local gems = {}
			for _, inst in ipairs(origin[group] or group.gemList) do
				if inst.enabled ~= false and inst.nameSpec and inst.nameSpec ~= "" then gems[#gems + 1] = { n = inst.nameSpec, l = inst.level, q = inst.quality, s = isSupport(inst) or nil } end
			end
			if #gems > 0 then groups[#groups + 1] = { i = i, main = i == build.mainSocketGroup or nil, gems = gems } end
		end
	end
	return { sets = configSets(), set = build.configTab.activeConfigSetId, groups = groups, level = build.characterLevel, class = build.spec and build.spec.curClassName, ascendancy = build.spec and build.spec.curAscendClassName, version = launch and launch.versionNumber }
end

function siteLoad(xml)
	ranker = nil
	origin, created = {}, {}
	if xml and xml ~= "" then loadBuildFromXML(xml, "Character") else newBuild() end
	if __mainObject__.promptMsg then local msg = __mainObject__.promptMsg; __mainObject__.promptMsg = nil; error(plain(msg)) end
	local tab = build.configTab
	pristine = { order = copyTable(tab.configSetOrderList), active = tab.activeConfigSetId, sets = {} }
	for _, id in ipairs(pristine.order) do pristine.sets[id] = copyTable(tab.configSets[id]) end
	return json.encode(describe())
end

-- The choices under the main skill in Path of Building's sidebar: stat set, skill part, stages, mines, minion and minion skill.
local PICKS = {
	{ id = "statSet", control = "statSet", label = "Part of the skill" },
	{ id = "part", control = "mainSkillPart", label = "Skill part" },
	{ id = "stages", control = "mainSkillStageCount", label = "Stages", number = true },
	{ id = "mines", control = "mainSkillMineCount", label = "Active mines", number = true },
	{ id = "minion", control = "mainSkillMinion", label = "Minion" },
	{ id = "minionSkill", control = "mainSkillMinionSkill", label = "Minion skill" },
	{ id = "minionStatSet", control = "mainSkillMinionSkillStatSet", label = "Part of the minion skill" },
}
local function optionLabel(o) return plain(type(o) == "table" and (o.label or o.val) or o) end
local function picks()
	local out = {}
	for _, p in ipairs(PICKS) do
		local c = build.controls[p.control]
		if c and c.shown == true then
			if p.number then out[#out + 1] = { id = p.id, label = p.label, number = true, value = tonumber(c.buf) }
			elseif c.list and #c.list > 1 then
				local options = {}
				for i, o in ipairs(c.list) do options[i] = optionLabel(o) end
				out[#out + 1] = { id = p.id, label = p.label, options = options, value = c.selIndex or 1 }
			end
		end
	end
	return out
end
local function choose(choices)
	local changed = false
	for _, p in ipairs(PICKS) do
		local want, c = choices[p.id], build.controls[p.control]
		if want and c and c.shown == true then
			if p.number then
				if tonumber(c.buf) ~= want and c.changeFunc then c.changeFunc(tostring(want)); changed = true end
			elseif c.list[want] and c.selIndex ~= want and c.selFunc then
				c.selFunc(want, c.list[want]); changed = true
				-- A later choice depends on this one, so the lists are made again before it is read.
				build.buildFlag = true; runCallback("OnFrame")
			end
		end
	end
	if changed then build.buildFlag = true; runCallback("OnFrame") end
end
-- The Calcs tab keeps its own choice of skill, so it is made to follow the sidebar's.
local SUFFIXED = { "skillPart", "skillStageCount", "skillMineCount", "skillMinion", "skillMinionItemSet", "skillMinionSkill", "skillMinionSkillStatSetIndexLookup" }
local function followCalcs(idx, group)
	build.calcsTab.input.skill_number = idx
	group.mainActiveSkillCalcs = group.mainActiveSkill
	local s = group.displaySkillList and group.displaySkillList[group.mainActiveSkill or 1]
	local src = s and s.activeEffect and s.activeEffect.srcInstance
	if src then
		for _, k in ipairs(SUFFIXED) do src[k .. "Calcs"] = src[k] end
		src.statSetCalcs = src.statSet and copyTable(src.statSet) or nil
	end
end

-- A gem such as Cast on Critical, which holds other skills and triggers them.
local function isMeta(name)
	local g = gemData(name)
	local types = g and g.grantedEffect and g.grantedEffect.skillTypes
	return types and types[SkillType.Meta] or false
end
-- Makes `skill` the main skill with these supports (nil keeps the ones in the build) and returns the sidebar.
-- `held` names the skills socketed in a trigger gem (nil keeps the build's), and `show` the one whose numbers are wanted.
function siteCalc(skill, level, supports, choices, held, show)
	ranker = nil
	-- Whatever an earlier question changed is undone first: groups made for it go, and the build's own groups get their gems back.
	local list = build.skillsTab.socketGroupList
	for i = #list, 1, -1 do
		local g = list[i]
		if created[g] then table.remove(list, i); created[g] = nil; origin[g] = nil
		elseif origin[g] and g.gemList ~= origin[g] then g.gemList = origin[g]; build.skillsTab:ProcessSocketGroup(g) end
	end
	local idx, group = findGroup(skill)
	if not group then
		if not gemData(skill) then error("Path of Building has no gem named " .. skill) end
		group = { label = "", enabled = true, gemList = { instance(skill, level or 20) } }
		table.insert(build.skillsTab.socketGroupList, group)
		idx = #build.skillsTab.socketGroupList
		origin[group] = { group.gemList[1] }
		created[group] = true
	end
	origin[group] = origin[group] or group.gemList
	local meta = isMeta(skill)
	if not meta then held = nil end
	local gems, kept, had, wanted, seen = {}, {}, {}, {}, {}
	for _, name in ipairs(held or {}) do wanted[name] = true end
	for _, inst in ipairs(origin[group]) do
		if isSupport(inst) then
			if supports == nil then kept[#kept + 1] = inst else had[inst.nameSpec] = inst end
		elseif inst.nameSpec == skill then
			if level then inst.level = level end
			gems[#gems + 1] = inst
		elseif held == nil or wanted[inst.nameSpec] then
			gems[#gems + 1] = inst; seen[inst.nameSpec] = true
		end
	end
	for _, name in ipairs(held or {}) do
		if not seen[name] and gemData(name) then gems[#gems + 1] = instance(name, 20); seen[name] = true end
	end
	for _, inst in ipairs(kept) do gems[#gems + 1] = inst end
	for _, name in ipairs(supports or {}) do gems[#gems + 1] = had[name] or instance(name) end
	group.gemList = gems
	build.skillsTab:ProcessSocketGroup(group)
	build.mainSocketGroup = idx
	frame()
	-- A trigger gem has no numbers of its own, so the first skill in it is shown unless another is asked for.
	local holds, holder = {}, nil
	for _, inst in ipairs(gems) do
		if not isSupport(inst) and inst.nameSpec ~= skill then
			if meta then holds[#holds + 1] = inst.nameSpec elseif isMeta(inst.nameSpec) then holder = inst.nameSpec end
		end
	end
	local target = skill
	if meta and #holds > 0 then
		target = holds[1]
		for _, name in ipairs(holds) do if name == show then target = name end end
	end
	for i, s in ipairs(group.displaySkillList or {}) do
		local src = s.activeEffect and s.activeEffect.srcInstance
		if src and src.nameSpec == target then
			if group.mainActiveSkill ~= i then group.mainActiveSkill = i; frame() end
			break
		end
	end
	if choices then choose(choices) end
	followCalcs(idx, group)
	frame()
	local rows, warnings = sidebar()
	local main = build.calcsTab.mainEnv.player.mainSkill
	local used = {}
	for _, e in ipairs(main and main.effectList or {}) do
		if e.grantedEffect and e.grantedEffect.support and e.srcInstance and isSupport(e.srcInstance) then used[#used + 1] = e.srcInstance.nameSpec end
	end
	return json.encode({ rows = rows, warnings = warnings, picks = picks(), minion = build.calcsTab.mainEnv.minion and true or nil, skill = main and main.activeEffect.grantedEffect.name, used = used, level = main and main.activeEffect.level,
		meta = meta and true or nil, holds = meta and holds or nil, shown = meta and #holds > 0 and target or nil, trigger = (main and main.triggeredBy and holder) or nil })
end
-- Which of these supports Path of Building lets support the skill that was last worked out. For a trigger gem that is the skill shown, or the gem itself.
function siteFits(names)
	local env, out = build.calcsTab.mainEnv, {}
	local main = env.player.mainSkill
	local group = build.skillsTab.socketGroupList[build.mainSocketGroup]
	local others = {}
	for _, s in ipairs(group.displaySkillList or {}) do if s ~= main then others[#others + 1] = s end end
	for _, name in ipairs(names) do
		local g = gemData(name)
		local effect = g and g.grantedEffect
		if effect and effect.support then
			local ok, fits = pcall(calcLib.canGrantedEffectSupportActiveSkill, effect, main)
			if not (ok and fits) then
				for _, s in ipairs(others) do
					local fine, yes = pcall(calcLib.canGrantedEffectSupportActiveSkill, effect, s)
					if fine and yes then fits = true; ok = true; break end
				end
			end
			if ok and fits then out[#out + 1] = name end
		end
	end
	return json.encode({ fits = out })
end

-- The Configuration tab: the options Path of Building would show for this build and skill, section by section.
local varByControl
local function configVars()
	if not varByControl then
		varByControl = {}
		local byVar = {}
		for _, v in ipairs(LoadModule("Modules/ConfigOptions")) do if v.var then byVar[v.var] = v end end
		for var, control in pairs(build.configTab.varControls) do varByControl[control] = byVar[var] end
	end
	return varByControl
end
local function configSet() return build.configTab.configSets[build.configTab.activeConfigSetId] end
function siteConfig()
	local tab, set, vars, out = build.configTab, configSet(), configVars(), {}
	for _, section in ipairs(tab.sectionList) do
		local was = section.collapsed
		section.collapsed = false; section.shown = true
		local options = {}
		for _, control in ipairs(section.varControlList or {}) do
			local v = vars[control]
			if v and v.label and v.type ~= "text" then
				local ok, shown = pcall(control.IsShown, control)
				if ok and shown then
					local o = { var = v.var, type = v.type, label = plain(v.label):gsub(":$", ""), value = set.input[v.var], placeholder = set.placeholder[v.var] }
					if type(v.tooltip) == "string" then o.tip = plain(v.tooltip)
					elseif type(v.tooltip) == "function" then local fine, tip = pcall(v.tooltip, tab.modList, build); if fine and type(tip) == "string" then o.tip = plain(tip) end end
					if v.type == "list" then
						o.options = {}
						for i, item in ipairs(v.list) do o.options[i] = { val = item.val, label = plain(item.label) } end
						if o.value == nil then o.value = tab:GetDefaultState(v.var) end
					end
					options[#options + 1] = o
				end
			end
		end
		section.collapsed = was
		if #options > 0 then out[#out + 1] = { label = plain(section.label or ""), options = options } end
	end
	local custom = set.customModsList and set.customModsList[1]
	return json.encode({ sets = configSets(), set = tab.activeConfigSetId, sections = out, custom = custom and custom.text or set.input.customMods or "" })
end
local function setOptions(set, vars, changes, custom)
	for var, value in pairs(changes or {}) do
		local v = vars[var]
		if v then
			if v.type == "check" then set.input[var] = value and true or false
			elseif value == false then set.input[var] = nil
			else set.input[var] = value end
		end
	end
	if custom then
		if set.customModsList and set.customModsList[1] then set.customModsList[1].text = custom else set.input.customMods = custom end
	end
end
-- Puts the config sets as the page wants them, always starting from the ones in the code, so the same plan gives the same result.
-- plan = { active = id, gone = { id }, sets = { { id, title, copyOf | blank, set = { option = value }, custom } } }
-- In `set`, false for a number or list means Path of Building's default.
function siteSetConfig(text)
	local plan = json.decode(text) or {}
	local tab, vars = build.configTab, {}
	for _, v in pairs(configVars()) do vars[v.var] = v end
	wipeTable(tab.configSets); wipeTable(tab.configSetOrderList)
	for _, id in ipairs(pristine.order) do
		tab.configSets[id] = copyTable(pristine.sets[id])
		tab.configSetOrderList[#tab.configSetOrderList + 1] = id
	end
	for _, s in ipairs(plan.sets or {}) do
		if s.blank then tab:NewConfigSet(s.id, s.title)
		elseif s.copyOf and pristine.sets[s.copyOf] then
			local copy = copyTable(pristine.sets[s.copyOf])
			copy.id = s.id
			tab.configSets[s.id] = copy
			tab.configSetOrderList[#tab.configSetOrderList + 1] = s.id
		end
		local set = tab.configSets[s.id]
		if set then
			if s.title then set.title = s.title end
			setOptions(set, vars, s.set, s.custom)
		end
	end
	for _, id in ipairs(plan.gone or {}) do
		for i, other in ipairs(tab.configSetOrderList) do
			if other == id and #tab.configSetOrderList > 1 then tab:DeleteConfigSet(id, i) break end
		end
	end
	tab:SetActiveConfigSet(plan.active or pristine.active, false, true)
	ranker = nil
	frame()
	return "ok"
end

-- The Calcs tab: every section with its rows, as Path of Building would draw them for the main skill.
local cells = {}
local hasBreakdown
local MODES = { UNBUFFED = true, BUFFED = true, COMBAT = true, EFFECTIVE = true }
-- `mode` is the tab's Calculation Mode. Without one, the mode in use stays. The sidebar is always worked out as Effective DPS.
function siteCalcs(showMinion, mode)
	local tab = build.calcsTab
	if MODES[mode] and tab.input.misc_buffMode ~= mode then
		tab.input.misc_buffMode = mode
		tab.calcsEnv = tab.calcs.buildOutput(build, "CALCS")
		tab.calcsOutput = tab.calcsEnv.player.output
	end
	tab.input.showMinion = showMinion and tab.calcsEnv.minion and true or false
	local actor = tab.input.showMinion and tab.calcsEnv.minion or tab.calcsEnv.player
	cells = {}
	local out = {}
	for _, section in ipairs(tab.sectionList) do
		pcall(section.UpdateSize, section)
		if section.enabled then
			local subs = {}
			for _, sub in ipairs(section.subSection) do
				local rows = {}
				for _, row in ipairs(sub.data) do
					if tab:CheckFlag(row) then
						local list = {}
						for _, col in ipairs(row) do
							if col.format and tab:CheckFlag(col) then
								local ok, text = pcall(section.FormatStr, section, col.format, actor, col)
								local cell = { text = ok and plain(text) or "" }
								-- Only values with something behind them can be opened, as in Path of Building.
								if #col > 0 then
									local fine, any = pcall(hasBreakdown, col)
									if fine and any then cells[#cells + 1] = col; cell.id = #cells end
								end
								list[#list + 1] = cell
							else
								-- An empty place keeps the values after it under their own column headings.
								list[#list + 1] = { text = "" }
							end
						end
						while #list > 0 and list[#list].text == "" and not list[#list].id do list[#list] = nil end
						if #list > 0 then rows[#rows + 1] = { label = row.label and plain(row.label) or nil, color = row.color and row.color:match("%^x(%x+)") or nil, cells = list } end
					end
				end
				if #rows > 0 then
					local extra
					if sub.data.extra then local ok, text = pcall(section.FormatStr, section, sub.data.extra, actor, {}); extra = ok and plain(text) or nil end
					subs[#subs + 1] = { label = plain(sub.label or ""), extra = extra, rows = rows }
				end
			end
			if #subs > 0 then out[#out + 1] = { subs = subs } end
		end
	end
	return json.encode({ mode = tab.input.misc_buffMode, sections = out, minion = tab.calcsEnv.minion and true or nil, showMinion = tab.input.showMinion or nil })
end
-- The lines of a Path of Building tooltip. Colour codes stay in, because they carry meaning there; `gap` is a separator.
local function tipLines(fill)
	local tip, out = new("Tooltip"):Tooltip(), {}
	fill(tip)
	for _, l in ipairs(tip.lines) do
		if l.text and not l.text:find("Press Ctrl", 1, true) then out[#out + 1] = { text = l.text, big = l.size >= 20 or nil }
		elseif not l.text and #out > 0 and not out[#out].gap then out[#out + 1] = { gap = true } end
	end
	if #out > 0 and out[#out].gap then out[#out] = nil end
	return out
end
-- A passive and the tree around it. Path of Building shows this when a passive is the source of a modifier.
local function nodeTip(node)
	local lines, map, near, half = { { text = node.dn, big = true } }, nil, {}, 900
	for _, line in ipairs(node.sd or {}) do lines[#lines + 1] = { text = line } end
	if node.x and node.y then
		local function inside(n) return n.x and n.y and n.type ~= "OnlyImage" and math.abs(n.x - node.x) <= half and math.abs(n.y - node.y) <= half end
		map = { nodes = {}, links = {} }
		for id, n in pairs(build.spec.nodes) do
			if inside(n) and n.ascendancyName == node.ascendancyName then
				near[id] = n
				map.nodes[#map.nodes + 1] = { x = (n.x - node.x) / half, y = (n.y - node.y) / half, big = (n.type == "Notable" or n.type == "Keystone") or nil, on = n.alloc or nil, here = id == node.id or nil }
			end
		end
		for id, n in pairs(near) do
			for _, other in ipairs(n.linked or {}) do
				if near[other.id] and id < other.id then
					map.links[#map.links + 1] = { (n.x - node.x) / half, (n.y - node.y) / half, (other.x - node.x) / half, (other.y - node.y) / half, n.alloc and other.alloc and 1 or 0 }
				end
			end
		end
	end
	return { lines = lines, map = map }
end
local tips = {}
local function addTip(row, key)
	local text, node = row[key .. "Tooltip"], row[key .. "Node"]
	if text then tips[#tips + 1] = function() return { lines = tipLines(text) } end
	elseif node and node.dn then tips[#tips + 1] = function() return nodeTip(node) end
	else return 0 end
	return #tips
end
function siteTip(id) return json.encode(tips[id] and tips[id]() or { lines = {} }) end
-- What Path of Building says when an option is pointed at: what it does, and what changing it would give.
-- `index` is one choice of a list; without it the note is for the choice in use.
function siteOptionTip(var, index)
	local c = build.configTab.varControls[var]
	if not c or not c.tooltipFunc then return json.encode({ lines = {} }) end
	local i = c.list and c.list[index] and index or c.selIndex
	return json.encode({ lines = tipLines(function(tip) c.tooltipFunc(tip, index and "HOVER" or "BODY", i, c.list and c.list[i]) end) })
end

-- The curves are Path of Building's own, taken from the function that draws them.
local graphConfigs
local function graphOf(g)
	if not graphConfigs then
		local draw, i = require("Modules.BreakdownGraph").DrawGraph, 1
		while true do
			local name, value = debug.getupvalue(draw, i)
			if not name then return end
			if name == "graphConfigs" then graphConfigs = value break end
			i = i + 1
		end
	end
	local kind = g.armour and "armour" or g.deflection and "deflection" or "evasion"
	local c, count = graphConfigs[kind], 120
	local from, to = c.xMin(g), c.xMax(g)
	if not (from > 0 and to > from and to < math.huge) then return end
	local points = {}
	for i = 0, count do
		local x = c.xLog and from * (to / from) ^ (i / count) or from + (to - from) * i / count
		local y = c.func(g, x)
		points[#points + 1] = { x = x, y = y, text = c.xLabel(math.floor(x)) .. ", " .. c.yLabel(math.floor(y * 100) / 100) }
	end
	local marks = kind == "armour" and { { x = g.configHit, label = "Enemy hit" }, { x = g.maxHit, label = "Max hit" } } or { { x = g.configAccuracy, label = "Enemy accuracy" } }
	local label = { armour = "Damage reduction by size of hit", deflection = "Deflect chance by enemy accuracy", evasion = "Evade chance by enemy accuracy" }
	return { label = label[kind], log = c.xLog or nil, cap = c.yCapForStat(g), points = points, marks = marks }
end

local function sectionsOf(col)
	local b = build.calcsTab.controls.breakdown
	b.clearDisplayFunc = function() end
	b.sourceData = nil
	b.sectionList = b.sectionList or {}
	b:SetBreakdownData(col, true)
	local sections = {}
	for i, s in ipairs(b.sourceData and b.sectionList or {}) do sections[i] = s end
	b:SetBreakdownData()
	return sections
end
function hasBreakdown(col) return #sectionsOf(col) > 0 end
-- How one value of the Calcs tab came about: Path of Building's own lines, tables, radius and graph for it.
local function breakdownOf(col)
	local parts = {}
	tips = {}
	for _, s in ipairs(sectionsOf(col)) do
		if s.type == "TEXT" then
			local lines = {}
			for i, line in ipairs(s.lines) do lines[i] = plain(line) end
			parts[#parts + 1] = { lines = lines }
		elseif s.type == "TABLE" then
			local cols, keys, rows, hover, any = {}, {}, {}, {}, false
			for _, c in ipairs(s.colList) do
				if c.width then cols[#cols + 1] = { label = plain(c.label), right = c.right or nil }; keys[#keys + 1] = c.key end
			end
			for _, row in ipairs(s.rowList) do
				local r, h = {}, {}
				for i, key in ipairs(keys) do
					r[i] = row[key] ~= nil and plain(row[key]) or ""
					h[i] = r[i] ~= "" and addTip(row, key) or 0
					any = any or h[i] > 0
				end
				rows[#rows + 1], hover[#hover + 1] = r, h
			end
			parts[#parts + 1] = { label = s.label and plain(s.label) or nil, footer = s.footer and plain(s.footer) or nil, cols = cols, rows = rows, tips = any and hover or nil }
		elseif s.type == "RADIUS" then
			parts[#parts + 1] = { radius = s.radius }
		elseif s.type == "GRAPH" then
			local ok, g = pcall(graphOf, s.graph)
			if ok and g then parts[#parts + 1] = { graph = g } end
		end
	end
	return parts
end
function siteBreakdown(id)
	return json.encode({ parts = cells[id] and breakdownOf(cells[id]) or {} })
end

-- What each candidate support would do to the main number, on top of the supports that are in now. Uses PoB's own quick calculator.
function siteRank(names)
	local group = build.skillsTab.socketGroupList[build.mainSocketGroup]
	-- Making the calculator costs one full calculation, so one is kept until the build or the sockets change.
	if not ranker then ranker = { build.calcsTab:GetMiscCalculator(build) } end
	local calcFunc, base = ranker[1], ranker[2]
	local fast = { nodeAlloc = true, requirementsItems = true, requirementsGems = true, skipEHP = true }
	local function score(o) return (o.Minion and o.Minion.CombinedDPS) or o.CombinedDPS or 0 end
	local function cost(o) return o.ManaCost or 0 end
	local out, list = {}, group.gemList
	for _, name in ipairs(names) do
		local g = gemData(name)
		if g then
			local inst = instance(name)
			inst.gemData = g
			list[#list + 1] = inst
			local ok, o = pcall(calcFunc, nil, false, fast)
			list[#list] = nil
			if ok then out[#out + 1] = { n = name, dps = score(o), cost = cost(o) } else out[#out + 1] = { n = name, missing = true } end
		else
			-- Path of Building is a release or two behind the game, so it does not know the newest supports.
			out[#out + 1] = { n = name, missing = true }
		end
	end
	return json.encode({ base = { dps = score(base), cost = cost(base) }, list = out })
end
return "site ready"
