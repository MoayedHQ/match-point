MPConfig = MPConfig or {}
MPConfig.Settings = MPConfig.Settings or {}

local function seg(x1, y1, x2, y2)
    return ('M%g %gL%g %g'):format(x1, y1, x2, y2)
end

local function arms(gap, len, top)
    local out = seg(0, gap, 0, gap + len) .. seg(-gap, 0, -gap - len, 0) .. seg(gap, 0, gap + len, 0)
    if top == false then
        return out
    end
    return out .. seg(0, -gap, 0, -gap - len)
end

local function slants(gap, len)
    local a, b = gap * 0.7071, (gap + len) * 0.7071
    return seg(a, a, b, b) .. seg(-a, a, -b, b) .. seg(a, -a, b, -b) .. seg(-a, -a, -b, -b)
end

local function triad(gap, len)
    local a, b = gap, gap + len
    return seg(0, a, 0, b)
        .. seg(-0.866 * a, -0.5 * a, -0.866 * b, -0.5 * b)
        .. seg(0.866 * a, -0.5 * a, 0.866 * b, -0.5 * b)
end

local function ring(r)
    return ('M%g 0a%g %g 0 1 0 %g 0a%g %g 0 1 0 %g 0'):format(-r, r, r, 2 * r, r, r, -2 * r)
end
local function box(h)
    return ('M%g %gH%gV%gH%gZ'):format(-h, -h, h, h, -h)
end
local function diamond(h)
    return ('M0 %gL%g 0L0 %gL%g 0Z'):format(-h, h, h, -h)
end

local function corners(h, l)
    local i = h - l
    return ('M%g %gV%gH%g'):format(-h, -i, -h, -i)
        .. ('M%g %gH%gV%g'):format(i, -h, h, -i)
        .. ('M%g %gV%gH%g'):format(h, i, h, i)
        .. ('M%g %gH%gV%g'):format(-i, h, -h, i)
end

local DOT = ring(2)

MPConfig.Crosshair = {
    Styles = {
        { key = 'default', label = 'Game default' },
        { key = 'dotsmall', label = 'Small dot', fill = ring(2.2) },
        { key = 'dot', label = 'Dot', fill = ring(3.5) },
        { key = 'dotbig', label = 'Big dot', fill = ring(5.5) },
        { key = 'crosstight', label = 'Tight cross', stroke = arms(3, 7) },
        { key = 'cross', label = 'Cross', stroke = arms(5, 11) },
        { key = 'crosswide', label = 'Wide cross', stroke = arms(9, 9) },
        { key = 'crosslong', label = 'Long cross', stroke = arms(4, 20) },
        { key = 'dotcross', label = 'Cross + dot', stroke = arms(6, 10), fill = DOT },
        { key = 'plus', label = 'Plus', stroke = seg(0, -12, 0, 12) .. seg(-12, 0, 12, 0) },
        { key = 'tee', label = 'T shape', stroke = arms(5, 11, false) },
        { key = 'teedot', label = 'T + dot', stroke = arms(6, 10, false), fill = DOT },
        { key = 'xshape', label = 'X shape', stroke = slants(5, 11) },
        { key = 'xdot', label = 'X + dot', stroke = slants(6, 10), fill = DOT },
        { key = 'triad', label = 'Triad', stroke = triad(5, 11) },
        { key = 'triaddot', label = 'Triad + dot', stroke = triad(6, 10), fill = DOT },
        { key = 'ringsmall', label = 'Small ring', stroke = ring(6) },
        { key = 'ring', label = 'Ring', stroke = ring(11) },
        { key = 'circle', label = 'Ring + dot', stroke = ring(12), fill = DOT },
        { key = 'ringcross', label = 'Ring + cross', stroke = ring(8) .. arms(12, 8) },
        { key = 'scope', label = 'Scope', stroke = ring(14) .. arms(14, 12), fill = ring(1.6) },
        { key = 'square', label = 'Square', stroke = box(9) },
        { key = 'squaredot', label = 'Square + dot', stroke = box(9), fill = DOT },
        { key = 'diamond', label = 'Diamond', stroke = diamond(11) },
        { key = 'diamonddot', label = 'Diamond + dot', stroke = diamond(11), fill = DOT },
        { key = 'brackets', label = 'Brackets', stroke = corners(11, 6) },
        { key = 'bracketsdot', label = 'Brackets + dot', stroke = corners(11, 6), fill = DOT },
        { key = 'chevron', label = 'Chevron', stroke = 'M-10 11L0 1L10 11' },
        { key = 'chevrondot', label = 'Chevron + dot', stroke = 'M-10 14L0 5L10 14', fill = DOT },
    },
    Colors = {
        { key = 'white', label = 'White', hex = '#ffffff' },
        { key = 'gold', label = 'Gold', hex = '#f2d40c' },
        { key = 'yellow', label = 'Yellow', hex = '#fff23d' },
        { key = 'green', label = 'Green', hex = '#3dff7a' },
        { key = 'lime', label = 'Lime', hex = '#b6ff2e' },
        { key = 'cyan', label = 'Cyan', hex = '#3ddcff' },
        { key = 'blue', label = 'Blue', hex = '#4a8dff' },
        { key = 'purple', label = 'Purple', hex = '#b46bff' },
        { key = 'pink', label = 'Pink', hex = '#ff4fd8' },
        { key = 'red', label = 'Red', hex = '#ff4a4a' },
        { key = 'orange', label = 'Orange', hex = '#ff9a2e' },
        { key = 'black', label = 'Black', hex = '#0a0a0a' },
    },
    Size = { min = 50, max = 200, step = 10, default = 100 },
    Thickness = { min = 1, max = 6, step = 1, default = 3 },
    Opacity = { min = 30, max = 100, step = 5, default = 100 },
}

MPConfig.Sky = {
    Weathers = {
        { key = 'EXTRASUNNY', label = 'Extra sunny', icon = 'sun' },
        { key = 'CLEAR', label = 'Clear', icon = 'sun' },
        { key = 'NEUTRAL', label = 'Neutral', icon = 'haze' },
        { key = 'CLOUDS', label = 'Cloudy', icon = 'cloud' },
        { key = 'OVERCAST', label = 'Overcast', icon = 'cloud' },
        { key = 'SMOG', label = 'Smog', icon = 'haze' },
        { key = 'FOGGY', label = 'Foggy', icon = 'fog' },
        { key = 'CLEARING', label = 'Clearing', icon = 'rain' },
        { key = 'RAIN', label = 'Rain', icon = 'rain' },
        { key = 'THUNDER', label = 'Thunder', icon = 'bolt' },
        { key = 'SNOWLIGHT', label = 'Light snow', icon = 'snow' },
        { key = 'SNOW', label = 'Snow', icon = 'snow' },
        { key = 'BLIZZARD', label = 'Blizzard', icon = 'snow' },
        { key = 'XMAS', label = 'Xmas', icon = 'snow' },
        { key = 'HALLOWEEN', label = 'Halloween', icon = 'moon' },
    },
    Presets = {
        { label = 'Dawn', time = 360 },
        { label = 'Noon', time = 720 },
        { label = 'Sunset', time = 1170 },
        { label = 'Night', time = 0 },
    },
    Step = 30,
}

local function keysOf(list)
    local out = {}
    for i, entry in ipairs(list) do
        out[i] = entry.key
    end
    return out
end

local cross, settings = MPConfig.Crosshair, MPConfig.Settings

settings.crosshairStyle = { type = 'enum', values = keysOf(cross.Styles), default = 'default' }
settings.crosshairColor = { type = 'enum', values = keysOf(cross.Colors), default = 'white' }
settings.crosshairSize = { type = 'int', min = cross.Size.min, max = cross.Size.max, default = cross.Size.default }
settings.crosshairThickness =
    { type = 'int', min = cross.Thickness.min, max = cross.Thickness.max, default = cross.Thickness.default }
settings.crosshairOpacity =
    { type = 'int', min = cross.Opacity.min, max = cross.Opacity.max, default = cross.Opacity.default }
settings.crosshairOutline = { type = 'bool', default = false }

settings.skyCustom = { type = 'bool', default = false }
settings.skyWeather = { type = 'enum', values = keysOf(MPConfig.Sky.Weathers), default = 'EXTRASUNNY' }
settings.skyTime = { type = 'int', min = 0, max = 1439, default = 720 }
settings.skyFreeze = { type = 'bool', default = true }
