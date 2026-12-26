-- Register once, independently of the editor page. VI:MP 0.3.8-beta.2
-- delivers key transitions and can sample short movement taps between ticks.
SceneInput = {}
local I = SceneInput
local sample = type(GetVimpMovementInput)=='function' and GetVimpMovementInput
local enabled,held,escape,confirm = false,{},false,false
local keys = {
    0x57,0x53,0x41,0x44,0x20,0x11,0x10,0x12, -- WASD, Space, Ctrl, Shift, Alt
    0x4A,0x4C,0x49,0x4B,0xBD,0xBB,0x6D,0x6B, -- JLIK, zoom
    0x52,0x46,0x21,0x22,                     -- R/F, Page Up/Down
    0x1B,0x0D,0x45,0x01                      -- Esc, Enter, E, left mouse
}

local function reset()
    held,escape,confirm = {},false,false
end

function I.enable(on)
    enabled = on
    reset()
end

function I.blocked()
    if not enabled then return true end
    if IsNuiFocused() or (IsPauseMenuActive and IsPauseMenuActive()) then
        if escape or confirm or next(held) then reset() end
        return true
    end
    return false
end

for _,vk in ipairs(keys) do
    RegisterRawKeymap('sn-scene-'..vk,function()
        if I.blocked() then return end
        held[vk] = true
        -- Preserve a complete press/release pair between two game ticks.
        if vk==0x1B then escape=true end
        if vk==0x0D or vk==0x45 or vk==0x01 then confirm=true end
    end,function()
        held[vk] = nil
    end,vk)
end

function I.down(vk)
    return held[vk]
end

function I.duration(vk,dt)
    if not sample then return held[vk] and dt or 0 end
    local down,ms = sample(vk)
    return down and dt or math.min(ms or 0,100)*.001
end

function I.escape()
    if I.blocked() then return false end
    local pressed = escape
    escape = false
    return pressed or held[0x1B]
end

function I.confirm()
    local pressed = confirm
    confirm = false
    return held[0x0D] or held[0x45] or held[0x01],pressed
end
