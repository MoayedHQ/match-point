MPConfig = MPConfig or {}

MPConfig.Lobby = {
    Center = { x = 2800.0, y = -3800.0, z = 500.0 },
    HalfExtent = 72.0,
    FallZ = 490.0,
    BlockCombat = true,
    Night = { StartHour = 19, EndHour = 6 },
    FightRing = { Enabled = true, Offset = { 0.0, 0.0 }, HalfSize = 4.5, MinZ = 1.5, MaxZ = 5.0 },
    RescuePoint = { x = 2800.0, y = -3830.0, z = 501.0, heading = 0.0 },

    Screens = {
        DrawDistance = 130.0,
        PlaqueDistance = 45.0,
        Wide = { Width = 2048, Height = 936 },
        Tall = { Width = 512, Height = 1584 },
        Plaques = { Width = 1024, Height = 1536 },
        Plaque = {
            Size = { 0.9, 0.45 },
            Lift = 0.14,
            List = { { 0.0, 48.33, 4.88 }, { -3.8, 48.33, 4.58 }, { 3.8, 48.33, 4.33 } },
        },
        List = {
            { view = 'Wide', pos = { 0.0, 57.25, 13.5 }, right = { 1.0, 0.0 }, size = { 26.0, 11.7 } },
            { view = 'Wide', pos = { -57.25, 0.0, 12.2 }, right = { 0.0, 1.0 }, size = { 18.0, 8.1 } },
            { view = 'Wide', pos = { 57.25, 0.0, 12.2 }, right = { 0.0, -1.0 }, size = { 18.0, 8.1 } },
        },
    },
}
