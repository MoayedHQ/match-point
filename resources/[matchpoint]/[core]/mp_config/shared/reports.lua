MPConfig = MPConfig or {}

MPConfig.Reports = {
    Command = 'report',
    CooldownSeconds = 60,
    MaxOpenPerPlayer = 3,
    RecentMinutes = 30,
    MessageMin = 5,
    MessageMax = 300,
    NoteMax = 200,
    EvidenceChatLines = 12,
    EvidenceChatMinutes = 10,
    Categories = {
        { key = 'cheating', label = 'Cheating' },
        { key = 'toxicity', label = 'Toxicity' },
        { key = 'griefing', label = 'Griefing' },
        { key = 'camping', label = 'Spawn camping' },
        { key = 'teaming', label = 'Teaming' },
        { key = 'exploit', label = 'Bug abuse' },
        { key = 'other', label = 'Other' },
    },
}
