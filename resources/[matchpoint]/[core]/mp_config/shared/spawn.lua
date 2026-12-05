MPConfig = MPConfig or {}

MPConfig.Spawn = {
    Selection = 'random',
    Points = {
        { x = 2800.0, y = -3830.0, z = 501.0, heading = 0.0, label = 'Lobby' },
        { x = 2794.0, y = -3836.0, z = 501.0, heading = 0.0, label = 'Lobby' },
        { x = 2798.0, y = -3836.0, z = 501.0, heading = 0.0, label = 'Lobby' },
        { x = 2802.0, y = -3836.0, z = 501.0, heading = 0.0, label = 'Lobby' },
        { x = 2806.0, y = -3836.0, z = 501.0, heading = 0.0, label = 'Lobby' },
        { x = 2794.0, y = -3833.0, z = 501.0, heading = 0.0, label = 'Lobby' },
        { x = 2798.0, y = -3833.0, z = 501.0, heading = 0.0, label = 'Lobby' },
        { x = 2802.0, y = -3833.0, z = 501.0, heading = 0.0, label = 'Lobby' },
        { x = 2806.0, y = -3833.0, z = 501.0, heading = 0.0, label = 'Lobby' },
        { x = 2794.0, y = -3830.0, z = 501.0, heading = 0.0, label = 'Lobby' },
        { x = 2806.0, y = -3830.0, z = 501.0, heading = 0.0, label = 'Lobby' },
        { x = 2794.0, y = -3827.0, z = 501.0, heading = 0.0, label = 'Lobby' },
        { x = 2806.0, y = -3827.0, z = 501.0, heading = 0.0, label = 'Lobby' },
    },
    CreationPoint = { x = 2800.0, y = -3824.0, z = 501.0, heading = 0.0, label = 'Lobby' },
    CreationBucketBase = 50000,
    RespawnDelay = 5000,
    CollisionTimeout = 15000,
    Zones = {
        UserBucketBase = 1000,
        MaxUserBucket = 999,
        PrivateBucketBase = 80000,
        List = {
            streetfight = {
                label = 'Street Fight',
                bucket = 'shared',
                vehicles = true,
                points = {
                    { x = 104.0, y = -1940.0, z = 21.8, heading = 50.0 },
                    { x = 86.0, y = -1952.0, z = 21.8, heading = 320.0 },
                    { x = 118.0, y = -1950.0, z = 21.7, heading = 50.0 },
                    { x = 126.0, y = -1930.0, z = 21.4, heading = 120.0 },
                },
            },
            rungun = {
                label = 'Run & Gun',
                bucket = 'choose',
                vehicles = false,
                points = {
                    { x = 1718.0, y = 3255.0, z = 42.2, heading = 105.0 },
                    { x = 1690.0, y = 3248.0, z = 42.0, heading = 285.0 },
                    { x = 1705.0, y = 3280.0, z = 42.2, heading = 195.0 },
                    { x = 1735.0, y = 3290.0, z = 42.2, heading = 195.0 },
                },
            },
            aim = {
                label = 'Aim Training',
                bucket = 'private',
                vehicles = false,
                points = { { x = -1336.0, y = -3044.0, z = 14.9, heading = 330.0 } },
                targets = {
                    model = 'a_m_y_business_01',
                    respawn = 1500,
                    list = {
                        { x = -1328.0, y = -3030.0, z = 13.94, heading = 150.0 },
                        { x = -1320.0, y = -3020.0, z = 13.94, heading = 150.0 },
                        { x = -1338.0, y = -3024.0, z = 13.94, heading = 150.0 },
                        { x = -1312.0, y = -3008.0, z = 13.94, heading = 150.0 },
                    },
                },
            },
        },
    },
}
