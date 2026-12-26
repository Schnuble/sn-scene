-- Local to this resource. Restart the resource after changing these flags.
Config = Config or {}
Config.Debug = false       -- TRACE and DEBUG in the console
Config.DebugDraw = false   -- client-side geometry, independent of console output

exports('GetDebugConfig', function()
    return { Debug = Config.Debug == true, DebugDraw = Config.DebugDraw == true }
end)
