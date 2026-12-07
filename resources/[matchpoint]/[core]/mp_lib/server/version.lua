local REPO = 'https://github.com/i-StarKK/match-point'
local MANIFEST =
    GetConvar('mp_versions_url', 'https://raw.githubusercontent.com/i-StarKK/match-point/main/versions.json')
local CACHE_MS = 10 * 60 * 1000

local remote
local fetchedAt = 0
local fetching = false
local pending = {}

local function parse(v)
    local out = {}
    for n in tostring(v or ''):gmatch('%d+') do
        out[#out + 1] = tonumber(n)
    end
    return out
end

local function older(a, b)
    local x, y = parse(a), parse(b)
    for i = 1, math.max(#x, #y) do
        local p, q = x[i] or 0, y[i] or 0
        if p ~= q then
            return p < q
        end
    end
    return false
end

local function out(res, msg)
    print(('^5[%s]^7 %s^7'):format(res, msg))
end

local function report(res)
    local current = GetResourceMetadata(res, 'version', 0) or '0.0.0'
    local latest = remote and remote[res]
    if not remote then
        out(res, ('^3v%s - update check unavailable'):format(current))
    elseif not latest then
        out(res, ('^3v%s - not listed in the update manifest'):format(current))
    elseif older(current, latest) then
        out(res, ('^1OUTDATED! ^7Please update to version ^2%s ^7(current %s)'):format(latest, current))
        out(res, ('^1Download from: ^7%s'):format(REPO))
    else
        out(res, ('^2You are running the latest version! ^7(v%s)'):format(current))
    end
end

local function flush()
    local list = {}
    for res in pairs(pending) do
        list[#list + 1] = res
    end
    pending = {}
    table.sort(list)
    for _, res in ipairs(list) do
        report(res)
    end
end

local function fetch()
    if fetching then
        return
    end
    fetching = true
    PerformHttpRequest(MANIFEST, function(status, body)
        fetching = false
        fetchedAt = GetGameTimer()
        local ok, data = false, nil
        if status == 200 and body then
            ok, data = pcall(json.decode, body)
        end
        if ok and type(data) == 'table' then
            remote = type(data.resources) == 'table' and data.resources or data
        end
        flush()
    end, 'GET', '', { ['Cache-Control'] = 'no-cache' })
end

local function queue(res)
    if res:sub(1, 3) ~= 'mp_' then
        return
    end
    if remote and GetGameTimer() - fetchedAt < CACHE_MS then
        report(res)
        return
    end
    pending[res] = true
    SetTimeout(1500, fetch)
end

AddEventHandler('onServerResourceStart', queue)

CreateThread(function()
    print('^5==============================================================^7')
    print('^5  Match Point^7  -  Engineered by ^5Moayed^7')
    print('^7  Free, Non-Commercial License. Selling or reselling any part')
    print('^7  of this software is prohibited. See LICENSE for full terms.')
    print(('^7  %s^7'):format(REPO))
    print('^5==============================================================^7')
    for i = 0, GetNumResources() - 1 do
        local res = GetResourceByFindIndex(i)
        if res and res ~= GetCurrentResourceName() and GetResourceState(res) == 'started' then
            queue(res)
        end
    end
end)
