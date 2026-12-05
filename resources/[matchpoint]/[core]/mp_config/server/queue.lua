MPServerConfig = MPServerConfig or {}

MPServerConfig.Queue = {
    MinWaitSeconds = 5,
    ReservedSlots = 2,
    ReservedMinRankPriority = 30,
    RankPointsMultiplier = 10,
    AgingPointsPerMinute = 5,
    MaxSize = 300,
    MaxPoints = 1000,
    SeatGraceSeconds = 180,
    JoinReserveSeconds = 60,
    CardInterval = 3,

    Tiers = {
        { label = 'Diamond', points = 750 },
        { label = 'Gold', points = 500 },
        { label = 'Silver', points = 250 },
        { label = 'Bronze', points = 100 },
    },

    Tips = {
        'Stay on this screen. Leaving and returning within 3 minutes keeps your place.',
        'Priority holders move ahead, and your place improves the longer you wait.',
        'Press F1 in game to open the menu and your ranked dashboard.',
    },
}
