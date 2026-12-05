local SELF = GetCurrentResourceName()
local MEMORY = 'mp_lib_running'
local START_TIMEOUT = 15000
local MAX_ATTEMPTS = 3
local DEPENDENCY_KEYS = { 'dependency', 'dependencie' }

local order = {}
local known = {}
local wanted = {}
local pending = {}
local attempts = {}
local stopped = {}
local scheduled = false
local working = false

local function remember(name)
    if name == SELF then
        return
    end
    if not known[name] then
        known[name] = true
        order[#order + 1] = name
    end
    wanted[name] = true
    pending[name] = nil
    attempts[name] = nil
end

local function dependenciesOf(name)
    local list = {}
    for _, key in ipairs(DEPENDENCY_KEYS) do
        for i = 0, GetNumResourceMetadata(name, key) - 1 do
            local dependency = GetResourceMetadata(name, key, i)
            if dependency and dependency:sub(1, 1) ~= '/' and GetResourceState(dependency) ~= 'missing' then
                list[#list + 1] = dependency
            end
        end
    end
    return list
end

local function dependsOnStopped(name, visited)
    visited = visited or {}
    if visited[name] then
        return false
    end
    visited[name] = true
    for _, dependency in ipairs(dependenciesOf(name)) do
        if
            stopped[dependency]
            or GetResourceState(dependency) ~= 'started'
            or dependsOnStopped(dependency, visited)
        then
            return true
        end
    end
    return false
end

local function ready(name)
    for _, dependency in ipairs(dependenciesOf(name)) do
        if GetResourceState(dependency) ~= 'started' then
            return false
        end
    end
    return true
end

local function save()
    local list = {}
    for _, name in ipairs(order) do
        if wanted[name] then
            list[#list + 1] = name
        end
    end
    SetConvar(MEMORY, table.concat(list, ','))
end

local function startOne(name)
    attempts[name] = (attempts[name] or 0) + 1
    StartResource(name)
    local deadline = GetGameTimer() + START_TIMEOUT
    while GetResourceState(name) ~= 'started' and GetGameTimer() < deadline do
        if GetResourceState(name) == 'stopped' then
            break
        end
        Wait(50)
    end
    if GetResourceState(name) == 'started' then
        remember(name)
        return true
    end
    if attempts[name] >= MAX_ATTEMPTS then
        pending[name] = nil
        wanted[name] = nil
        print(('^1[mp_lib] %s could not be started again, check the error above^7'):format(name))
    end
    return false
end

local function recover()
    if working then
        return
    end
    working = true
    CreateThread(function()
        local restored = {}
        local progress = true
        while progress do
            progress = false
            for _, name in ipairs(order) do
                if pending[name] and GetResourceState(name) == 'stopped' and ready(name) then
                    if startOne(name) then
                        restored[#restored + 1] = name
                    end
                    progress = true
                    break
                end
            end
        end
        working = false
        save()
        if #restored > 0 then
            print(('^2[mp_lib] started again in order: %s^7'):format(table.concat(restored, ', ')))
        end
    end)
end

local function settle()
    scheduled = false
    for _, name in ipairs(order) do
        if stopped[name] and wanted[name] and GetResourceState(name) == 'stopped' then
            if dependsOnStopped(name) then
                pending[name] = true
            elseif not pending[name] then
                wanted[name] = nil
            end
        end
    end
    stopped = {}
    save()
    recover()
end

local function schedule()
    if scheduled then
        return
    end
    scheduled = true
    SetTimeout(0, settle)
end

AddEventHandler('onResourceStop', function(name)
    if name == SELF then
        return
    end
    stopped[name] = true
    schedule()
end)

AddEventHandler('onResourceStart', function(name)
    if name == SELF then
        return
    end
    remember(name)
    schedule()
end)

for name in GetConvar(MEMORY, ''):gmatch('[^,]+') do
    if GetResourceState(name) ~= 'missing' then
        remember(name)
        if GetResourceState(name) ~= 'started' then
            pending[name] = true
        end
    end
end
for i = 0, GetNumResources() - 1 do
    local name = GetResourceByFindIndex(i)
    if name and GetResourceState(name) == 'started' then
        remember(name)
    end
end
schedule()
