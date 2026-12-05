DB = {}

local function report(sql, err)
    print(('^1[%s] database error: %s^7\n%s'):format(MP.resource, tostring(err), sql))
end

local function run(method, sql, params)
    local ok, result = pcall(method.await, sql, params)
    if not ok then
        report(sql, result)
        return false, result
    end
    return true, result
end

function DB.query(sql, params)
    local ok, result = run(MySQL.query, sql, params)
    if not ok then
        return nil, result
    end
    return result or {}
end

function DB.single(sql, params)
    local ok, result = run(MySQL.single, sql, params)
    if not ok then
        return nil, result
    end
    return result or false
end

function DB.scalar(sql, params)
    local ok, result = run(MySQL.scalar, sql, params)
    if not ok then
        return nil, result
    end
    if result == nil then
        return false
    end
    return result
end

function DB.insert(sql, params)
    local ok, result = run(MySQL.insert, sql, params)
    if not ok then
        return nil, result
    end
    return result
end

function DB.update(sql, params)
    local ok, result = run(MySQL.update, sql, params)
    if not ok then
        return nil, result
    end
    return result or 0
end

function DB.transaction(queries)
    local ok, result = pcall(MySQL.transaction.await, queries)
    if not ok then
        report('transaction', result)
        return false, result
    end
    return result == true
end

function DB.atomic(fn)
    local failure
    local ok, committed = pcall(MySQL.startTransaction, function(query)
        local success, result = pcall(fn, function(sql, params)
            local rows = query(sql, params)
            if type(rows) == 'table' and rows[1] ~= nil and type(rows[2]) == 'table' and rows.affectedRows == nil then
                return rows[1]
            end
            return rows
        end)
        if not success then
            failure = result
            return false
        end
        if result == false then
            return false
        end
        return true
    end)
    if not ok then
        return false, committed
    end
    if failure then
        return false, failure
    end
    return committed == true
end

function DB.placeholders(count)
    if count <= 0 then
        return ''
    end
    return string.rep('?,', count - 1) .. '?'
end

function DB.isDuplicate(err)
    return type(err) == 'string' and (err:find('ER_DUP_ENTRY', 1, true) or err:find('Duplicate entry', 1, true)) ~= nil
end
