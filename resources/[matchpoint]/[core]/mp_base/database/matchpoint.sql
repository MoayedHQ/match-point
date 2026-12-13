SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS mp_accounts (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    license VARCHAR(64) NOT NULL,
    name VARCHAR(64) NOT NULL DEFAULT '',
    avatar VARCHAR(160) NULL,
    settings LONGTEXT NULL,
    playtime_seconds INT UNSIGNED NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_seen_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_mp_accounts_license (license),
    KEY idx_mp_accounts_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS mp_account_identifiers (
    account_id INT UNSIGNED NOT NULL,
    identifier VARCHAR(128) NOT NULL,
    first_seen_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_seen_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (account_id, identifier),
    KEY idx_mp_identifiers_identifier (identifier),
    CONSTRAINT fk_mp_identifiers_account FOREIGN KEY (account_id) REFERENCES mp_accounts (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS mp_staff (
    account_id INT UNSIGNED NOT NULL,
    rank_name VARCHAR(32) NOT NULL,
    granted_by INT UNSIGNED NULL,
    granted_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (account_id),
    CONSTRAINT fk_mp_staff_account FOREIGN KEY (account_id) REFERENCES mp_accounts (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS mp_audit_logs (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    actor_account_id INT UNSIGNED NULL,
    actor_name VARCHAR(64) NOT NULL,
    action VARCHAR(64) NOT NULL,
    target_account_id INT UNSIGNED NULL,
    details LONGTEXT NULL,
    PRIMARY KEY (id),
    KEY idx_mp_audit_target (target_account_id, id),
    KEY idx_mp_audit_actor (actor_account_id, id),
    KEY idx_mp_audit_action (action, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS mp_role_state (
    account_id INT UNSIGNED NOT NULL,
    discord_id VARCHAR(20) NULL,
    rank_name VARCHAR(32) NOT NULL,
    role_ids TEXT NULL,
    verified_at DATETIME NOT NULL,
    PRIMARY KEY (account_id),
    KEY idx_mp_role_state_rank (rank_name),
    CONSTRAINT fk_mp_role_state_account FOREIGN KEY (account_id) REFERENCES mp_accounts (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS mp_queue_priority (
    account_id INT UNSIGNED NOT NULL,
    points SMALLINT UNSIGNED NOT NULL,
    note VARCHAR(120) NULL,
    granted_by INT UNSIGNED NULL,
    expires_at DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (account_id),
    KEY idx_mp_queue_priority_expires (expires_at),
    CONSTRAINT fk_mp_queue_priority_account FOREIGN KEY (account_id) REFERENCES mp_accounts (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS mp_player_sessions (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    account_id INT UNSIGNED NOT NULL,
    name VARCHAR(64) NOT NULL,
    joined_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    left_at DATETIME NULL,
    reason VARCHAR(120) NULL,
    PRIMARY KEY (id),
    KEY idx_mp_sessions_account (account_id, id),
    KEY idx_mp_sessions_joined (joined_at),
    KEY idx_mp_sessions_open (left_at),
    CONSTRAINT fk_mp_sessions_account FOREIGN KEY (account_id) REFERENCES mp_accounts (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS mp_online_samples (
    sampled_at DATETIME NOT NULL,
    online SMALLINT UNSIGNED NOT NULL,
    PRIMARY KEY (sampled_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS mp_chat_logs (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    kind VARCHAR(12) NOT NULL DEFAULT 'chat',
    account_id INT UNSIGNED NULL,
    name VARCHAR(64) NOT NULL,
    label VARCHAR(32) NULL,
    role VARCHAR(64) NULL,
    message VARCHAR(255) NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_mp_chat_logs_created (created_at),
    KEY idx_mp_chat_logs_account (account_id, id),
    KEY idx_mp_chat_logs_kind (kind, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS mp_ranks (
    name VARCHAR(32) NOT NULL,
    label VARCHAR(32) NOT NULL,
    color CHAR(7) NOT NULL DEFAULT '#9a9da0',
    priority INT UNSIGNED NOT NULL,
    inherits VARCHAR(32) NULL,
    permissions TEXT NOT NULL,
    max_ban_seconds INT UNSIGNED NULL,
    max_jail_seconds INT UNSIGNED NULL,
    queue_points INT UNSIGNED NULL,
    reserved_slot TINYINT(1) NOT NULL DEFAULT 0,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (name),
    UNIQUE KEY uq_mp_ranks_priority (priority)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS mp_account_ranks (
    account_id INT UNSIGNED NOT NULL,
    rank_name VARCHAR(32) NOT NULL,
    granted_by VARCHAR(64) NULL,
    granted_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at DATETIME NULL,
    PRIMARY KEY (account_id),
    KEY idx_mp_account_ranks_rank (rank_name),
    CONSTRAINT fk_mp_account_ranks_account FOREIGN KEY (account_id) REFERENCES mp_accounts (id) ON DELETE CASCADE,
    CONSTRAINT fk_mp_account_ranks_rank FOREIGN KEY (rank_name) REFERENCES mp_ranks (name) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS mp_display_ids (
    account_id INT UNSIGNED NOT NULL,
    display_id INT NOT NULL,
    updated_by INT UNSIGNED NULL,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (account_id),
    UNIQUE KEY uq_mp_display_ids_display (display_id),
    CONSTRAINT fk_mp_display_ids_account FOREIGN KEY (account_id) REFERENCES mp_accounts (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS mp_name_styles (
    account_id INT UNSIGNED NOT NULL,
    name VARCHAR(96) NULL,
    color CHAR(7) NULL,
    font VARCHAR(24) NULL,
    bold TINYINT(1) NOT NULL DEFAULT 1,
    prefix VARCHAR(64) NULL,
    suffix VARCHAR(64) NULL,
    updated_by INT UNSIGNED NULL,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (account_id),
    CONSTRAINT fk_mp_name_styles_account FOREIGN KEY (account_id) REFERENCES mp_accounts (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS mp_punishments (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    type ENUM('ban', 'warn', 'kick', 'jail', 'mute') NOT NULL,
    account_id INT UNSIGNED NOT NULL,
    reason VARCHAR(255) NOT NULL,
    actor_account_id INT UNSIGNED NULL,
    actor_name VARCHAR(64) NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    duration_seconds INT UNSIGNED NULL,
    expires_at DATETIME NULL,
    completed_at DATETIME NULL,
    revoked_at DATETIME NULL,
    revoked_by_account_id INT UNSIGNED NULL,
    revoked_by_name VARCHAR(64) NULL,
    revoke_reason VARCHAR(255) NULL,
    metadata LONGTEXT NULL,
    PRIMARY KEY (id),
    KEY idx_mp_punishments_account (account_id, type, revoked_at),
    KEY idx_mp_punishments_active (type, revoked_at, expires_at),
    CONSTRAINT fk_mp_punishments_account FOREIGN KEY (account_id) REFERENCES mp_accounts (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS mp_appearances (
    account_id INT UNSIGNED NOT NULL,
    model VARCHAR(32) NOT NULL,
    data LONGTEXT NOT NULL,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (account_id),
    CONSTRAINT fk_mp_appearances_account FOREIGN KEY (account_id) REFERENCES mp_accounts (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS mp_inventories (
    id VARCHAR(64) NOT NULL,
    items LONGTEXT NOT NULL,
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS mp_jail_state (
    account_id INT UNSIGNED NOT NULL,
    punishment_id INT UNSIGNED NOT NULL,
    remaining_seconds INT UNSIGNED NOT NULL,
    total_seconds INT UNSIGNED NOT NULL,
    reason VARCHAR(255) NOT NULL,
    jailed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (account_id),
    KEY idx_mp_jail_punishment (punishment_id),
    CONSTRAINT fk_mp_jail_account FOREIGN KEY (account_id) REFERENCES mp_accounts (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS mp_rank_profiles (
    account_id INT UNSIGNED NOT NULL,
    rating INT NOT NULL DEFAULT 1000,
    wins INT UNSIGNED NOT NULL DEFAULT 0,
    losses INT UNSIGNED NOT NULL DEFAULT 0,
    draws INT UNSIGNED NOT NULL DEFAULT 0,
    kills INT UNSIGNED NOT NULL DEFAULT 0,
    deaths INT UNSIGNED NOT NULL DEFAULT 0,
    matches INT UNSIGNED NOT NULL DEFAULT 0,
    streak INT UNSIGNED NOT NULL DEFAULT 0,
    best_streak INT UNSIGNED NOT NULL DEFAULT 0,
    queue_ban_until BIGINT UNSIGNED NOT NULL DEFAULT 0,
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (account_id),
    KEY idx_mp_rank_rating (rating, wins),
    KEY idx_mp_rank_streak (streak, best_streak)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS mp_rank_matches (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    mode VARCHAR(16) NOT NULL,
    arena VARCHAR(32) NOT NULL,
    winner CHAR(1) NULL,
    score_a TINYINT UNSIGNED NOT NULL,
    score_b TINYINT UNSIGNED NOT NULL,
    PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS mp_rank_match_players (
    match_id BIGINT UNSIGNED NOT NULL,
    account_id INT UNSIGNED NOT NULL,
    team CHAR(1) NOT NULL,
    kills SMALLINT UNSIGNED NOT NULL,
    deaths SMALLINT UNSIGNED NOT NULL,
    rating_before INT NOT NULL,
    rating_after INT NOT NULL,
    left_early TINYINT(1) NOT NULL DEFAULT 0,
    PRIMARY KEY (match_id, account_id),
    KEY idx_mp_rank_player (account_id, match_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS mp_friends (
    account_id INT UNSIGNED NOT NULL,
    friend_id INT UNSIGNED NOT NULL,
    status ENUM('accepted', 'outgoing', 'incoming') NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (account_id, friend_id),
    KEY idx_mp_friends_friend (friend_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS mp_rank_kills (
    match_id BIGINT UNSIGNED NOT NULL,
    killer_id INT UNSIGNED NOT NULL,
    victim_id INT UNSIGNED NOT NULL,
    kills SMALLINT UNSIGNED NOT NULL,
    PRIMARY KEY (match_id, killer_id, victim_id),
    KEY idx_mp_rank_kills_killer (killer_id, victim_id),
    KEY idx_mp_rank_kills_victim (victim_id, killer_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS mp_coins (
    account_id INT UNSIGNED NOT NULL,
    balance INT UNSIGNED NOT NULL DEFAULT 0,
    earned_total INT UNSIGNED NOT NULL DEFAULT 0,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (account_id),
    KEY idx_mp_coins_earned (earned_total),
    CONSTRAINT fk_mp_coins_account FOREIGN KEY (account_id) REFERENCES mp_accounts (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS mp_coin_log (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    account_id INT UNSIGNED NOT NULL,
    amount INT NOT NULL,
    reason VARCHAR(32) NOT NULL,
    reference VARCHAR(96) NULL,
    actor_name VARCHAR(64) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_mp_coin_log_reference (reference),
    KEY idx_mp_coin_log_account (account_id, id),
    CONSTRAINT fk_mp_coin_log_account FOREIGN KEY (account_id) REFERENCES mp_accounts (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS mp_coin_pending (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    identifier VARCHAR(128) NOT NULL,
    amount INT UNSIGNED NOT NULL,
    reference VARCHAR(96) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_mp_coin_pending_reference (reference),
    KEY idx_mp_coin_pending_identifier (identifier)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS mp_shop_items (
    account_id INT UNSIGNED NOT NULL,
    item_key VARCHAR(48) NOT NULL,
    price INT UNSIGNED NOT NULL,
    equipped TINYINT(1) NOT NULL DEFAULT 0,
    bought_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (account_id, item_key),
    CONSTRAINT fk_mp_shop_items_account FOREIGN KEY (account_id) REFERENCES mp_accounts (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS mp_chat_blocks (
    account_id INT UNSIGNED NOT NULL,
    blocked_id INT UNSIGNED NOT NULL,
    blocked_name VARCHAR(64) NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (account_id, blocked_id),
    KEY idx_mp_chat_blocks_blocked (blocked_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS mp_player_notes (
    account_id INT UNSIGNED NOT NULL,
    note TEXT NOT NULL,
    author_name VARCHAR(64) NOT NULL,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (account_id),
    CONSTRAINT fk_mp_player_notes_account FOREIGN KEY (account_id) REFERENCES mp_accounts (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS mp_player_note_log (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    account_id INT UNSIGNED NOT NULL,
    author_account INT UNSIGNED NULL,
    author_name VARCHAR(64) NOT NULL,
    note VARCHAR(500) NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_mp_player_note_log_account (account_id, id),
    CONSTRAINT fk_mp_player_note_log_account FOREIGN KEY (account_id) REFERENCES mp_accounts (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO mp_player_note_log (account_id, author_name, note, created_at)
SELECT n.account_id, n.author_name, LEFT(n.note, 500), n.updated_at FROM mp_player_notes n
WHERE NOT EXISTS (SELECT 1 FROM mp_player_note_log l WHERE l.account_id = n.account_id);

DELETE n FROM mp_player_notes n JOIN mp_player_note_log l ON l.account_id = n.account_id;

CREATE TABLE IF NOT EXISTS mp_security_events (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    account_id INT UNSIGNED NULL,
    server_id INT UNSIGNED NULL,
    player_name VARCHAR(64) NULL,
    resource VARCHAR(64) NOT NULL,
    category VARCHAR(64) NOT NULL,
    severity TINYINT UNSIGNED NOT NULL,
    details LONGTEXT NULL,
    PRIMARY KEY (id),
    KEY idx_mp_security_account (account_id, id),
    KEY idx_mp_security_category (category, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS mp_combat_stats (
    account_id INT UNSIGNED NOT NULL,
    hits INT UNSIGNED NOT NULL DEFAULT 0,
    head_hits INT UNSIGNED NOT NULL DEFAULT 0,
    kills INT UNSIGNED NOT NULL DEFAULT 0,
    head_kills INT UNSIGNED NOT NULL DEFAULT 0,
    player_kills INT UNSIGNED NOT NULL DEFAULT 0,
    long_kills INT UNSIGNED NOT NULL DEFAULT 0,
    kill_distance DOUBLE NOT NULL DEFAULT 0,
    deaths INT UNSIGNED NOT NULL DEFAULT 0,
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (account_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS mp_combat_kills (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    attacker_account INT UNSIGNED NOT NULL,
    victim_account INT UNSIGNED NULL,
    weapon INT UNSIGNED NOT NULL,
    distance DECIMAL(7, 1) NOT NULL,
    headshot TINYINT(1) NOT NULL DEFAULT 0,
    bucket INT NOT NULL DEFAULT 0,
    attacker_x DECIMAL(9, 1) NOT NULL,
    attacker_y DECIMAL(9, 1) NOT NULL,
    attacker_z DECIMAL(9, 1) NOT NULL,
    victim_x DECIMAL(9, 1) NOT NULL,
    victim_y DECIMAL(9, 1) NOT NULL,
    victim_z DECIMAL(9, 1) NOT NULL,
    PRIMARY KEY (id),
    KEY idx_mp_combat_attacker (attacker_account, id),
    KEY idx_mp_combat_victim (victim_account, id),
    KEY idx_mp_combat_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS mp_reports (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    reporter_account INT UNSIGNED NOT NULL,
    reporter_name VARCHAR(64) NOT NULL,
    target_account INT UNSIGNED NULL,
    target_name VARCHAR(64) NOT NULL,
    category VARCHAR(24) NOT NULL,
    message VARCHAR(320) NOT NULL,
    status ENUM('open', 'claimed', 'resolved', 'rejected') NOT NULL DEFAULT 'open',
    claimed_by INT UNSIGNED NULL,
    claimed_name VARCHAR(64) NULL,
    claimed_at DATETIME(3) NULL,
    closed_by INT UNSIGNED NULL,
    closed_name VARCHAR(64) NULL,
    closed_at DATETIME(3) NULL,
    note VARCHAR(220) NULL,
    evidence LONGTEXT NULL,
    PRIMARY KEY (id),
    KEY idx_mp_reports_status (status, id),
    KEY idx_mp_reports_target (target_account, id),
    KEY idx_mp_reports_reporter (reporter_account, status),
    KEY idx_mp_reports_closer (closed_by, closed_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS mp_radio_channels (
    frequency SMALLINT UNSIGNED NOT NULL,
    mode ENUM('blocked', 'restricted') NOT NULL,
    label VARCHAR(32) NULL,
    updated_by INT UNSIGNED NULL,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (frequency)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS mp_radio_access (
    frequency SMALLINT UNSIGNED NOT NULL,
    account_id INT UNSIGNED NOT NULL,
    granted_by INT UNSIGNED NULL,
    granted_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (frequency, account_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
