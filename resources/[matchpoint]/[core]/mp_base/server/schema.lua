DbSchema = { done = false, ready = false, failure = nil }

local function splitStatements(sql)
    local lines = {}
    for line in (sql:gsub('\r\n', '\n') .. '\n'):gmatch('(.-)\n') do
        if not line:match('^%s*%-%-') then
            lines[#lines + 1] = line
        end
    end
    local statements = {}
    for statement in (table.concat(lines, '\n') .. ';'):gmatch('(.-);') do
        statement = MP.util.trim(statement)
        if statement ~= '' then
            statements[#statements + 1] = statement
        end
    end
    return statements
end

local SCHEMA_FILE = 'database/matchpoint.sql'

local function readSchema()
    local custom = GetConvar('mp_schema_file', '')
    if custom ~= '' then
        local file = io.open(custom, 'r')
        if not file then
            return nil, ('cannot open %s'):format(custom)
        end
        local sql = file:read('a')
        file:close()
        return sql, custom
    end
    local sql = LoadResourceFile(MP.resource, SCHEMA_FILE)
    if not sql then
        return nil, ('cannot read %s in %s'):format(SCHEMA_FILE, MP.resource)
    end
    return sql, SCHEMA_FILE
end

function DbSchema.apply(after)
    local sql, path = readSchema()
    if not sql then
        return false, path
    end
    if sql == '' then
        return false, ('%s is empty'):format(path)
    end
    for _, statement in ipairs(splitStatements(sql)) do
        local result, err = DB.query(statement)
        if result == nil then
            return false, ('schema statement failed: %s'):format(tostring(err))
        end
    end
    if after then
        local ok, err = after()
        if not ok then
            return false, err
        end
    end
    return true
end

function DbSchema.finish(ok, err)
    DbSchema.ready = ok == true
    DbSchema.failure = (not DbSchema.ready) and tostring(err or 'database schema failed') or nil
    DbSchema.done = true
end

exports('SchemaReady', function()
    while not DbSchema.done do
        Wait(100)
    end
    return DbSchema.ready, DbSchema.failure
end)
