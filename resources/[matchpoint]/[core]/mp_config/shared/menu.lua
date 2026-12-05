MPConfig = MPConfig or {}

MPConfig.Menu = {
    Key = 'F1',
    TravelCooldown = 5,
    Travel = {
        { key = 'lobby', label = 'Lobby Spawn', description = 'Back to the arrival pad', icon = 'pin' },
        {
            key = 'streetfight',
            label = 'Street Fight',
            description = 'Open streets in the south, everyone together',
            icon = 'pin',
            zone = 'streetfight',
        },
        {
            key = 'rungun',
            label = 'Run & Gun',
            description = 'Pick a room number and fight there',
            icon = 'pin',
            zone = 'rungun',
        },
        {
            key = 'aim',
            label = 'Aim Training',
            description = 'Private range with standing targets',
            icon = 'pin',
            zone = 'aim',
        },
    },
    Settings = {
        { key = 'showOverheadIds', label = 'Player IDs above heads', description = 'Show IDs over other players' },
        { key = 'showOwnId', label = 'My own ID', description = 'Show the ID above your character' },
    },
    Keys = {
        { key = 'F1', label = 'Main menu' },
        { key = 'F2', label = 'Ranked lobby' },
        { key = 'F3', label = 'Coin shop' },
        { key = 'TAB', label = 'Inventory' },
        { key = '1-5', label = 'Hotbar' },
        { key = 'T', label = 'Chat' },
        { key = 'F10', label = 'Staff panel', staff = true },
    },
}
