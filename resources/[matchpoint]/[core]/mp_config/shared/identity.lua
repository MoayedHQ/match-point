MPConfig = MPConfig or {}

MPConfig.Identity = {
    PermanentIdStart = 1000,
    CustomIdRange = { min = -9999, max = 999 },
    AllowZero = false,

    Overhead = {
        Enabled = true,
        Distance = 15.0,
        StaffDistance = 500.0,
        RequireLineOfSight = true,
        ScanInterval = 400,
        Scale = 0.32,
        HeightOffset = 0.32,
        Font = 4,
        Color = { 255, 255, 255, 235 },
    },

    Names = {
        Separator = ' | ',
        MaxNameLength = 24,
        MaxEmojiLength = 8,
        DefaultColor = '#FFFFFF',
        DefaultFont = 'barlow',
        Fonts = {
            { key = 'barlow', label = 'Barlow' },
            { key = 'anton', label = 'Anton' },
            { key = 'segoe', label = 'Segoe UI' },
            { key = 'impact', label = 'Impact' },
            { key = 'georgia', label = 'Georgia' },
            { key = 'mono', label = 'Courier' },
            { key = 'trebuchet', label = 'Trebuchet' },
            { key = 'comic', label = 'Comic' },
        },
    },
}
