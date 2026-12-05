Ranked = {}

local cfg = MPConfig.Ranked
local util = MP.util

local arenas = MPConfig.Arenas
Ranked.migrated = false
local profiles = {}
local parties = {}
local partyOf = {}
local invites = {}
local queue = {}
local queued = {}
local matches = {}
local matchOf = {}
local unsettled = {}
local modes = {}
local modeKeys = {}
local modeList = {}

local function playable(mode)
    if not mode.objective then
        return true
    end
    local rules = mode.objective == 'delivery' and cfg.Delivery or nil
    if not rules or mode.size < rules.MinTeamSize then
        return false
    end
    for _, arena in ipairs(arenas) do
        if arena.delivery then
            return true
        end
    end
    return false
end

for _, mode in ipairs(cfg.Modes) do
    if playable(mode) then
        modes[mode.key] = mode
        modeKeys[#modeKeys + 1] = mode.key
        modeList[#modeList + 1] = mode
        queue[mode.key] = {}
    end
end

local function modeTitle(key)
    local mode = modes[key]
    if not mode then
        return key
    end
    return mode.tag and ('%s %s'):format(mode.tag, mode.label) or mode.label
end

local function nameOf(src)
    return util.sanitizeText(GetPlayerName(src) or 'Player', 32)
end

Ranked.arenas = arenas
Ranked.profiles = profiles
Ranked.parties = parties
Ranked.partyOf = partyOf
Ranked.invites = invites
Ranked.queue = queue
Ranked.queued = queued
Ranked.matches = matches
Ranked.matchOf = matchOf
Ranked.unsettled = unsettled
Ranked.modes = modes
Ranked.modeKeys = modeKeys
Ranked.modeList = modeList
Ranked.modeTitle = modeTitle
Ranked.nameOf = nameOf
