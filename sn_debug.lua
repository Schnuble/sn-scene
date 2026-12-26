-- Bundled from packages/sn-debug/runtime.lua. No core, NUI or network required.
SN = SN or {}
local resource = GetCurrentResourceName()
local levels = {'Trace', 'Debug', 'Info', 'Warn', 'Error', 'Fatal'}
local sensitive = {'password','passwd','token','secret','license','vimpid','authorization',
    'apikey','cookie','credential','session','discordid','privatekey','connectionstring','pepper','pin'}

local function clean(value, depth)
    if type(value) ~= 'table' then return value end
    if depth >= 5 then return '[...]' end
    local out = {}
    for key, v in next, value do
        local name = tostring(key):lower():gsub('[^a-z]', '')
        local hidden = false
        for _, pattern in ipairs(sensitive) do
            if name:find(pattern, 1, true) then hidden = true break end
        end
        if hidden then out[key] = '[redacted]' else out[key] = clean(v, depth + 1) end
    end
    return out
end

local function message(event, fields)
    local text = tostring(event)
    if fields ~= nil then
        local ok, data = pcall(function() return json.encode(clean(fields, 0)) end)
        text = text .. ' ' .. (ok and type(data) == 'string' and data or '[invalid fields]')
    end
    return (text:gsub('%c', ' '))
end

local function bind(owner, enabled)
    local log = { IsDebugEnabled = enabled }
    local dispatch = {}
    for i, method in ipairs(levels) do
        local level = method:upper()
        local prefix = '][' .. level .. '][' .. owner:gsub('[%[%]%c]', '_') .. '] '
        local function write(event, fields)
            if i <= 2 and not enabled() then return false end
            -- A bad field or __tostring must not swallow a fatal failure.
            local ok, text = pcall(message, event, fields)
            print('[' .. os.date('%H:%M:%S') .. prefix .. (ok and text or '[invalid message]'))
            return true
        end
        log[method], dispatch[level] = write, write
    end
    function log.Log(level, ...)
        local write = dispatch[tostring(level):upper()]
        if not write then return false end
        return write(...)
    end
    return log
end

SN.Debug = bind(resource, function() return Config.Debug == true end)
return bind
