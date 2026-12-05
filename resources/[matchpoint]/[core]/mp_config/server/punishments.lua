MPServerConfig = MPServerConfig or {}

MPServerConfig.Punishments = {
    BanMatchIdentifiers = { 'license', 'license2', 'discord', 'fivem', 'steam', 'live', 'xbl', 'token' },

    ActorLimits = {
        window = 3600,
        bans = 10,
        jails = 20,
        mutes = 30,
        kicks = 30,
        warns = 40,
        exemptLevel = 100,
    },

    WarnHoldSeconds = 10,

    MuteMaxSeconds = 30 * 86400,

    ReasonMaxLength = 200,
    ReasonMinLength = 3,
}

MPServerConfig.Jail = {
    BucketBase = 60000,
    TickInterval = 5,
    PersistInterval = 30,
    CountOffline = false,
}
