MPConfig = MPConfig or {}

MPConfig.Core = {
    ServerName = 'Match Point',
    PrimaryIdentifier = 'license',
    DefaultBucket = 0,
    StoreIpIdentifiers = false,
    RequiredConnectGuards = { 'bans' },
    Debug = false,
}

MPConfig.Settings = {
    showOverheadIds = { type = 'bool', default = true },
    showOwnId = { type = 'bool', default = false },
    overheadScale = { type = 'number', min = 0.6, max = 1.6, default = 1.0 },
    recoil = { type = 'int', min = 0, max = 100, default = 100 },
    language = { type = 'enum', values = { 'en', 'ar' }, default = 'en' },
}
