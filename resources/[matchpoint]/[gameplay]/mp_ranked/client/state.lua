Ranked = {}

Ranked.lobbyOpen = false
Ranked.inMatch = false
Ranked.matchUi = false
local frozen = false

local function setFrozen(value)
    if value == frozen then
        return
    end
    frozen = value
    FreezeEntityPosition(PlayerPedId(), value)
    if not value then
        return
    end
    CreateThread(function()
        local player, holdAt = PlayerId(), 0
        while frozen do
            local now = GetGameTimer()
            if now >= holdAt then
                holdAt = now + 250
                FreezeEntityPosition(PlayerPedId(), true)
            end
            DisablePlayerFiring(player, true)
            Wait(0)
        end
        FreezeEntityPosition(PlayerPedId(), false)
    end)
end

Ranked.setFrozen = setFrozen
