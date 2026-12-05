MPConfig = MPConfig or {}

MPConfig.World = {
    DisableWeaponWheel = true,
    DisableWeaponHotkeys = true,
    HideHudComponents = { 1, 2, 3, 4, 6, 7, 8, 9, 13, 17, 19, 20, 21, 22 },

    PedDensity = 0.0,
    VehicleDensity = 0.0,
    ParkedVehicleDensity = 0.0,
    ScenarioPedDensity = 0.0,
    DisableScenarios = true,
    DisableDispatch = true,
    MaxWantedLevel = 0,
    DisableVehicleRewards = true,
    DisableWeaponPickups = true,
    DisableHealthRegen = true,
    DisableIdleCamera = true,
    DisableAmbientSirens = true,
    DisableRandomTrains = true,
    DisablePopulationServerSide = true,
}

MPConfig.Crouch = {
    Enabled = true,
    Key = 'LCONTROL',
    CooldownMs = 500,
    DisableStealth = true,
}

MPConfig.Weather = {
    Default = { hour = 12, minute = 0, weather = 'EXTRASUNNY', freeze = false },
    MinutesPerSecond = 0.5,
    TransitionSeconds = 12.0,
    Types = {
        'EXTRASUNNY',
        'CLEAR',
        'NEUTRAL',
        'CLOUDS',
        'OVERCAST',
        'CLEARING',
        'SMOG',
        'FOGGY',
        'RAIN',
        'THUNDER',
        'SNOWLIGHT',
        'SNOW',
        'BLIZZARD',
        'XMAS',
        'HALLOWEEN',
    },
}

MPConfig.Recoil = {
    Enabled = true,
    DefaultKick = 0.35,
    FirstPersonScale = 1.3,
    Groups = {
        GROUP_PISTOL = 0.32,
        GROUP_SMG = 0.24,
        GROUP_RIFLE = 0.3,
        GROUP_MG = 0.28,
        GROUP_SHOTGUN = 0.9,
        GROUP_SNIPER = 1.4,
    },
}
