-- Variables to control the overall image
local spriteWidth = 480
local spriteHeight = 240

local startX = 221  -- X position in image to begin creating grid from
local startY = 47   -- Y position in image to begin creating grid from

local gridWidth = 7
local gridHeight = 7

-- The world map is mapSize x mapSize locations: letters A to H and numbers 1 to 8 make 8; going to I9 makes 9. The minimap's nodes are placed
-- from this. (The minimap's background art has to be drawn for the same size.)
local mapSize = 9

local offsetX = 18 -- offset per tile image when drawing grid
local offsetY = 10

-- Settings for the character sheet
-- Defeated (0 HP) enemies are never drawn. Defeated players are drawn as corpses and do not get a cycle image of their own.
local drawPlayerCorpses = true    -- false = leave player corpses out of the picture
-- The "misc" folder holds the generic sprites: corpse.png (one sprite, drawn once per corpse) and the stranger sprites (see below).
-- If corpse.png is missing no corpses are drawn, and the console says so once per run.
local miscPath = "C:\\Users\\Admin\\Pictures\\aseprite\\lua testing\\misc\\"
local corpseSpritePath = miscPath .. "corpse.png"

-- Player sprites are made again from the character sheet every run, so a changed weapon shows up straight away.
-- They are written to the output folder with the names the pictures use: "<Name> SW.png", SE, NE and NW.
local regeneratePlayerSprites = true  -- false = use the sprites already in the output folder, as before
local spriteArtPath = "C:\\Users\\Admin\\Pictures\\aseprite\\lua testing\\"            -- holds the skin, hair, upper, lower, accessory over, accessory under, weapon over and weapon under folders
local playerSpritePath = "C:\\Users\\Admin\\Pictures\\aseprite\\lua testing\\output\\" -- where the finished player sprites go

-- Identity-obscuring items: the items in this list, worn as a trinket, make the wearer appear in everyone else's picture as a generic
-- stranger instead (they still see themselves normally). The art needed is misc\Stranger SW.png, SE, NE and NW (the name is below).
-- If that art is missing, the console says "Player sprite not found" for the stranger and they are left out of other people's pictures.
local disguiseItems = {}
disguiseItems["Stranger Ring"] = true
local disguiseSpriteName = "Stranger"  -- the file name, without the direction, of the generic stranger sprite (in the misc folder)

-- Players stand in the SAME place in every picture of a location: a player's side depends only on where THEY came from, never on who is
-- looking. Enemies are the exception on purpose: they stand on the side OPPOSITE whoever's picture it is, and face them.
-- (Before, a player who had not moved was re-rolled for every picture.)
-- A player who has not moved has no side of their own. Stationary players are spread over the four sides, always the same way:
-- each goes to the side with the fewest players so far, and ties go in this order.
local stationaryDirectionOrder = {"SE", "NW", "SW", "NE"}

-- The centre tile holds the NPC or point of interest of the location (the two are treated as the same thing). Which one is read from the
-- location's own CSV: the decoration tile image on the tile labelled D4, the same place the cycle message page reads it. That name (without
-- ".png") is the file drawn from the folder below, on the centre tile of every picture of that location, so Ball.png on D4 draws
-- "Ball.png" in the folder below. A blank cell or none.png means nothing is drawn. A sprite missing from the folder is reported once per run.
local locationsPath = "C:\\Users\\Admin\\Pictures\\aseprite\\lua testing\\locations\\"
-- The art is on a 161 x 121 canvas. It is the SAME image the location sheet already names in its decoration tile column, so it is drawn once, here, and
-- the ordinary decoration pass skips that cell (otherwise it would be drawn twice). The folders are tried in order and the first that has the file
-- is used: the decorations folder where every other decoration lives, then the lua testing folder, then the old "NPCs and POIs" subfolder.
local centreSpritePaths = {
    "C:\\Users\\Admin\\Pictures\\aseprite\\lua testing\\decorations\\",
    "C:\\Users\\Admin\\Pictures\\aseprite\\lua testing\\",
    "C:\\Users\\Admin\\Pictures\\aseprite\\lua testing\\NPCs and POIs\\",
}
local centreTileLabel = "D4"

-- Diagnostic, leave off normally: draws small squares on every picture to show where things are placed.
--   red = each player tile's draw point   magenta = each enemy tile's   white = the centre tile's   blue = the standing spot, the point + (16, 44): a player's feet, and where enemy feet are put
--   yellow cross = the origin of each tile                cyan square = the centre of each tile if it is a 36 x 20 diamond (origin + 18, 10)
--   (a tile's centre is also the next tile's origin, so most points show a cyan square with yellow arms)
local drawPlacementMarkers = false

-- PARTIES. Up to three players can travel together and get ONE picture between them. Groups.csv has a row per party:
--   Group Name, Member1Name, Member2Name, Member3Name      (it starts with every player in Member1 and players are moved along as they join up)
-- The names are looked up on the character sheet. With no Groups.csv, every player has a picture of their own, as before.
-- The first member stands for the party where it matters (which way the party is facing, whose map is shown).
local groupsPath = "C:\\Users\\Admin\\Pictures\\aseprite\\lua testing\\SRP2 - Groups.csv"
-- Each member after the first has their two panels moved: the status panel (name, HP, equipment, status icons: bottom left) UP by
-- partyStatusStep per member, so member 2 is moved once and member 3 twice.
-- The inventory panel (name, items, likes: top right) goes DOWN by an amount of its own: the SECOND member is moved partyInventoryFirstOffset,
-- and each member after that a further partyInventoryStep. (Found by testing: the first extension sits 1 higher than the step alone gives.)
local partyStatusStep = 58
local partyInventoryFirstOffset = 71
local partyInventoryStep = 73
-- Extended frame art for the members after the first. Each sits over the top of the existing UI (frames.png), in the place where the first
-- member's panel is, moved the same way but with numbers of its own (the frame's height less 1 is the step, so neighbouring frames share a
-- border row: status 59 - 1, inventory 74 - 1). A member's frames are the bottom layers of their folder, so they lie over the previous
-- member's layers and under their own.
local extendedFrameStatusPath = "C:\\Users\\Admin\\Pictures\\aseprite\\lua testing\\ui\\extended frame status.png"        -- 134 x 59
local extendedFrameInventoryPath = "C:\\Users\\Admin\\Pictures\\aseprite\\lua testing\\ui\\extended frame inventory.png"  -- 98 x 74
local extendedFrameStatusStep = 58
local extendedFrameInventoryFirstOffset = 72
local extendedFrameInventoryStep = 73
-- The top-left corner of each frame at the FIRST member's position (it is never drawn there, it is the position the offsets move it from).
-- Set from testing.
local extendedFrameStatusOrigin = { 5, 173 }
local extendedFrameInventoryOrigin = { 377, 21 }

-- Status icons: small images in the UI folder named "status <Name>.png" (4 x 4), drawn on the status panel when the character sheet's
-- "Status <Name>" column is TRUE for that player, and not drawn when it is FALSE. Every status has a slot of its own, in this order, so an
-- icon is always in the same place. The first slot's top-left corner is for the FIRST member; it moves up with each member's status panel.
local statusSpriteFolder = "C:\\Users\\Admin\\Pictures\\aseprite\\lua testing\\ui\\"
local statusSpriteOrder = { "Burned", "Frozen", "Charged", "Poison", "Parasite", "Vampire", "Zombie", "Blind" }
local statusSpriteOrigin = { 92, 195 }
local statusSpriteSlotWidth = 4 + 1   -- the icon's width plus a gap of 1

-- Each digit of a status bonus (attack, defence, speed) is drawn on a solid black box this size, so it stays readable over the art behind it.
-- The box starts statBackingOffset from where the character does; characters are 6 pixels apart, so the boxes of one number touch and make a single black strip.
local statBackingSize = { 6, 8 }               -- width, height in pixels
local statBackingColour = { 0, 0, 0 }          -- red, green, blue
local statBackingOffset = { 2, 0 }             -- how far right and down from the character's own corner the box starts (2 right, 0 down)
-- A negative number (such as a bonus of -2) is drawn with the font recoloured: each pair is { colour in the font images, colour to draw instead }.
-- Colours are written as hex, with or without the #. Only those exact colours change; anything else in the font image stays as it is.
local negativeNumberRecolour = {
    { "#FFFFFF", "#d95763" },
    { "#696a6a", "#45283c" },
}

--------------------------------------------------------------------------------------------------------------------------------
-- Who stands where
-- Every character stands on a TILE of the 7 x 7 grid, written (row, col): row 0 is the top tile, rows run down-left and columns run
-- down-right, the same numbering the tiles are drawn with.
--   players : the two outer rings, on the side they came from. Six tiles per side, filled in the order written here. The same in
--             every picture, whoever is looking.
--   enemies : the ring around the centre. Three tiles per side. They stand on the side OPPOSITE the player whose picture it is, and
--             face that player, so they move from picture to picture.
--   centre  : the tile (3, 3) is kept for an NPC or a point of interest (one per location).
--   corpses : lying beneath everyone, in the same place in every picture: first on the 16 corner tiles nobody ever stands on, then on
--             any free player tile, then anywhere else except the centre.
-- The sides are named for the direction of travel, so SE is where players who travelled SE stand: the side they came FROM.
--------------------------------------------------------------------------------------------------------------------------------
local playerTiles = {
    SE = { {3, 1}, {2, 1}, {4, 1}, {3, 0}, {2, 0}, {4, 0} },
    SW = { {1, 3}, {1, 2}, {1, 4}, {0, 3}, {0, 2}, {0, 4} },
    NE = { {5, 3}, {5, 4}, {5, 2}, {6, 3}, {6, 4}, {6, 2} },
    NW = { {3, 5}, {2, 5}, {4, 5}, {3, 6}, {2, 6}, {4, 6} },
}
local enemyTiles = {
    SE = { {3, 2}, {2, 2}, {4, 2} },
    SW = { {2, 3}, {2, 2}, {2, 4} },
    NE = { {4, 3}, {4, 4}, {4, 2} },
    NW = { {3, 4}, {2, 4}, {4, 4} },
}
local centreTile = {3, 3}

-- The point a figure standing on a tile is placed from: the tile's origin plus this offset. A tile's centre is its origin + (18, 10), so this
-- is the centre of the tile, 1 pixel lower. (The old slot table held exactly these points, give or take a pixel, once it had subtracted
-- the player sprite's size.) A player sprite's top-left corner goes here; see "WHERE FIGURES STAND" for the other kinds of figure.
-- If figures ever seem to sit off their tiles, this is the one pair of numbers to change, and it moves every figure the same way.
local slotOffsetX, slotOffsetY = 18, 11
local function tilePoint(row, col)
    return startX - row * offsetX + col * offsetX + slotOffsetX,
           startY + row * offsetY + col * offsetY + slotOffsetY
end

-- Enemies face whoever's picture it is, which is the opposite of the way that viewer faces.
local oppositeDirection = { SE = "NW", NW = "SE", NE = "SW", SW = "NE" }

local enemiesPath = "C:\\Users\\Admin\\Pictures\\aseprite\\lua testing\\enemies\\"

-- The tiles nobody ever stands on: the 16 corner tiles of the outer two rings (not a player tile, an enemy tile or the centre).
-- Corpses go here first, so they lie in the same place in every picture and never under anyone.
local cornerTiles = {}
do
    local used = { [centreTile[1] .. "," .. centreTile[2]] = true }
    for _, tiles in pairs(playerTiles) do
        for _, tile in ipairs(tiles) do used[tile[1] .. "," .. tile[2]] = true end
    end
    for _, tiles in pairs(enemyTiles) do
        for _, tile in ipairs(tiles) do used[tile[1] .. "," .. tile[2]] = true end
    end
    for row = 0, gridWidth - 1 do
        for col = 0, gridWidth - 1 do
            if not used[row .. "," .. col] then table.insert(cornerTiles, {row, col}) end
        end
    end
end

-- Function to load images and their cels
local function loadImage(path)
    local image = app.open(path)
    local imageCel = image.cels[1].image
    return image, imageCel
end

-- Functions to read CSV files. The parser understands quoted cells ("Kusarigama, Sickle"), blank cells, a UTF-8 BOM and CRLF,
-- so a comma or an empty cell can no longer shift the columns.
-- Quote-aware CSV parser: handles "quoted, commas", "" for a literal quote, empty cells, CRLF, a UTF-8 BOM,
-- a missing final newline, and line breaks inside quoted cells. Returns a list of rows, each a list of strings.
local function parseCSV(text)
    if text:sub(1, 3) == "\239\187\191" then text = text:sub(4) end   -- strip a UTF-8 BOM (Excel adds one)
    local rows, row, field = {}, {}, {}
    local inQuotes = false
    local i, n = 1, #text

    local function endField()
        row[#row + 1] = table.concat(field)
        field = {}
    end
    local function endRow()
        endField()
        if not (#row == 1 and row[1] == "") then   -- ignore completely blank lines
            rows[#rows + 1] = row
        end
        row = {}
    end

    while i <= n do
        local c = text:sub(i, i)
        if inQuotes then
            if c == '"' then
                if text:sub(i + 1, i + 1) == '"' then   -- "" inside quotes is one literal quote
                    field[#field + 1] = '"'
                    i = i + 1
                else
                    inQuotes = false
                end
            else
                field[#field + 1] = c
            end
        else
            if c == '"' then
                inQuotes = true
            elseif c == "," then
                endField()
            elseif c == "\n" then
                endRow()
            elseif c ~= "\r" then
                field[#field + 1] = c
            end
        end
        i = i + 1
    end
    if #field > 0 or #row > 0 then endRow() end   -- last line had no trailing newline
    return rows
end

-- Drop-in replacement for readCSV: same return shape as before (rows of fields, header removed),
-- but returns nil plus a message when the file is missing, which is what the callers already expect.
local function readCSV(path)
    local file = io.open(path, "r")
    if not file then
        return nil, "Could not open CSV file: " .. path
    end
    local text = file:read("*a")
    file:close()
    local rows = parseCSV(text)
    table.remove(rows, 1)    -- header
    return rows
end

-- Reads a CSV whose first row is a header. Returns a list of records keyed by column name (record["Current location"]),
-- then nil, then the header names. On failure returns nil plus a message.
local function readSheet(path)
    local file = io.open(path, "r")
    if not file then
        return nil, "Could not open CSV file: " .. path
    end
    local text = file:read("*a")
    file:close()
    local rows = parseCSV(text)
    local header = table.remove(rows, 1)
    if not header then
        return nil, "CSV file is empty: " .. path
    end
    for i, name in ipairs(header) do
        header[i] = (name:gsub("^%s+", ""):gsub("%s+$", ""))   -- tolerate stray spaces around header names
    end
    local records = {}
    for _, row in ipairs(rows) do
        local record = {}
        for i, name in ipairs(header) do
            record[name] = row[i] or ""
        end
        records[#records + 1] = record
    end
    return records, nil, header
end

-- Small helpers for the character sheet
local function rtrim(s)
    return (s:gsub("%s+$", ""))
end

-- Anything that is not an "Enemy" counts as a player (a blank Entity Type is a player), matching the Cycle Messages page
local function isEnemy(character)
    return ((character["Entity Type"] or "Player"):gsub("^%s+", ""):gsub("%s+$", "")):lower() == "enemy"
end

-- 0 HP or less. (A blank or non-numeric HP is not treated as defeated.)
local function isDefeated(character)
    local hp = tonumber(character["Current HP"])
    return hp ~= nil and hp <= 0
end

-- A file name from a sheet means "draw this" unless it is blank or "none.png"
local function hasImage(fileName)
    return fileName ~= "" and fileName:lower() ~= "none.png"
end

-- Function to create a new sprite with the necessary dimensions
local function createNewSprite()
    local newSprite = Sprite(spriteWidth, spriteHeight)

    -- Add background layer filled with black
    local bgLayer = newSprite:newLayer()
    bgLayer.name = "Background"
    local bgCel = newSprite:newCel(bgLayer, 1)
    local bgImage = Image(spriteWidth, spriteHeight, ColorMode.RGB)
    bgImage:clear(Color(0, 0, 0))
    bgCel.image = bgImage

    -- Create the parent group/folder for tiles and decorations
    local parentGroup = newSprite:newGroup()
    parentGroup.name = "Tiles and decorations"

    return newSprite, parentGroup
end

-- Function to create a new layer with a specific name under the parent group
local function createNamedLayer(sprite, parentGroup, name)
    local layer = sprite:newLayer()
    layer.name = name
    layer.parent = parentGroup
    return layer
end

-- Function to place the image into the new image and assign it to a cel
local function placeImageOnLayer(layer, imageCel, x, y)
    if layer.isGroup then
        print("Cannot place image on group layer: " .. layer.name)
        return
    end
    local newImage = Image(layer.sprite.width, layer.sprite.height)
    newImage:drawImage(imageCel, Point(x, y))
    
    local cel = layer:cel(1)
    if cel == nil then
        cel = layer.sprite:newCel(layer, 1, newImage, Point(0, 0))
    else
        cel.image:drawImage(newImage)
    end
end

-- WHERE FIGURES STAND. A tile's point (see tilePoint) is where the TOP-LEFT corner of a PLAYER sprite goes: that is how the layout was
-- worked out and checked by eye. The player sprites are 32 x 64 with their feet 20 pixels above the bottom, so a player's feet are 16 pixels
-- across and 44 down from that corner, which makes the spot a figure's feet stand on the tile's point + (16, 44). (The old slot table wrote
-- every slot as "feet - (16, 44)": the same thing.)
-- Each kind of figure is placed on its OWN terms: none depends on another kind's art or size.
--   "topLeft"  the sprite's top-left corner goes on the tile's point (players; also corpses, until their art is settled)
--   "centre"   the middle of the sprite's canvas goes on the tile's point (the centre entity)
--   "feet"     the sprite's feet go on the standing spot. Its feet are centred across its canvas and `margin` pixels above the bottom of it.
--              Enemy art is a 48 x 48 canvas with the feet 8 to 12 pixels from the bottom, so `margin` is 10, the middle of that.
-- `nudge` is {x, y} in pixels, to shift a whole kind of figure if its art needs it (a negative y lifts it).
local standingPointX, standingPointY = 16, 44
local placement = {
    Player = { mode = "topLeft", nudge = {0, 0} },
    Enemy  = { mode = "feet", margin = 10, nudge = {0, 0} },
    Corpse = { mode = "topLeft", nudge = {0, 0} },
    Centre = { mode = "centre", nudge = {14, 22} },   -- ONLY the NPC / point of interest: the canvas's centre on the tile's centre, then 48 left and 25 up
}
local sizesSeen = {}                  -- for the summary at the end: kind -> "width x height" -> true

local function placeStandingImage(layer, imageCel, pointX, pointY, kind)
    local rule = placement[kind] or placement.Player
    local x, y = pointX, pointY
    if rule.mode == "centre" then
        x = pointX - math.floor(imageCel.width / 2)
        y = pointY - math.floor(imageCel.height / 2)
    elseif rule.mode == "feet" then
        x = pointX + standingPointX - math.floor(imageCel.width / 2)
        y = pointY + standingPointY - (imageCel.height - (rule.margin or 0))
    end
    sizesSeen[kind] = sizesSeen[kind] or {}
    sizesSeen[kind][imageCel.width .. " x " .. imageCel.height] = true
    placeImageOnLayer(layer, imageCel, x + rule.nudge[1], y + rule.nudge[2])
end

-- So that what the script drew can be checked against the art, the sizes it saw are printed once, at the end of a run.
local function printPlacementSummary()
    local parts = {}
    for _, kind in ipairs({ "Player", "Enemy", "Corpse", "Centre" }) do
        local sizes = {}
        for size in pairs(sizesSeen[kind] or {}) do sizes[#sizes + 1] = size end
        table.sort(sizes)
        local label = ({ Player = "players", Enemy = "enemies", Corpse = "corpses", Centre = "centre entity" })[kind]
        if #sizes > 0 then parts[#parts + 1] = label .. " " .. table.concat(sizes, " / ") end
    end
    if #parts > 0 then print("Figure sizes seen: " .. table.concat(parts, ", ") .. ".") end
end

-- Function to determine the direction a player travelled, from previous and current location.
-- Seen on the minimap (the grid turned 45 degrees clockwise: letters run down-right, numbers run down-left):
--     letter up   (A -> B) = SE        letter down   (B -> A) = NW
--     number up   (1 -> 2) = SW        number down   (2 -> 1) = NE
-- The label is the way the character faces (it names the image file) and it picks the slot set. The slots sit on the side
-- the character came from, so someone who travelled SE stands towards the upper left of the picture.
-- Assumes moves go along a row or a column.
-- Returns nil for a player who has not moved (or has no previous location): they have no direction of travel, so
-- assignPlayerDirections() gives them a side. Nothing in this script is random.
local function determineDirection(prevLocation, currLocation)
    if prevLocation == nil or prevLocation == "" or prevLocation == currLocation then
        return nil
    end

    -- Determine the direction based on the movement from previous to current location
    if prevLocation < currLocation then
        if prevLocation:sub(1, 1) == currLocation:sub(1, 1) then
            return "SW" -- the number went up
        else
            return "SE" -- the letter went up
        end
    else
        if prevLocation:sub(1, 1) == currLocation:sub(1, 1) then
            return "NE" -- the number went down
        else
            return "NW" -- the letter went down
        end
    end
end

-- Which sprite stands for this player in the viewer's picture: normally their own. The identity-obscuring items
-- (disguiseItems, currently empty) make everyone else see a stranger instead.
local function spriteNameFor(player, viewerName)
    if player.trinket ~= "" and disguiseItems[player.trinket] and player.playerName ~= viewerName then
        return disguiseSpriteName
    end
    return player.playerName
end

-- Function to load text character images only when needed
local missingGlyphs = {}  -- characters already reported, so each one is named once per run

-- When a font image is missing, say what is actually in that folder, because the usual causes are a different folder, a file
-- whose real name is "-.png.png" (Windows hides the .png), or a look-alike character in the file name.
local function describeFontFolder(charImagePath)
    local folder = charImagePath:match("^(.*)\\[^\\]*$")
    local okDir, isDir = pcall(app.fs.isDirectory, folder)
    if okDir and not isDir then
        return " The font folder itself does not exist: " .. tostring(folder)
    end
    local okList, files = pcall(app.fs.listFiles, folder)
    if not okList or type(files) ~= "table" then
        return ""
    end
    local unusual = {}
    for _, name in ipairs(files) do
        if not name:match("^%w%.png$") then table.insert(unusual, name) end   -- anything but a plain letter or digit image
    end
    return " That folder holds " .. #files .. " files. Names that are not a plain letter or digit: " ..
           (#unusual > 0 and ("\"" .. table.concat(unusual, "\", \"") .. "\"") or "none")
end

local function getTextImage(char)
    local charImagePath 
    if char == "/" then
        charImagePath = "C:\\Users\\Admin\\Pictures\\aseprite\\lua testing\\font outline\\forward slash.png"
    else 
        charImagePath = "C:\\Users\\Admin\\Pictures\\aseprite\\lua testing\\font outline\\" .. char .. ".png"
    end
    if app.fs.isFile(charImagePath) then
        return loadImage(charImagePath)
    end
    -- A character with no image is simply left out of the text. Say so once, because for "-" that turns a negative
    -- bonus into a positive-looking number.
    if not missingGlyphs[char] then
        missingGlyphs[char] = true
        -- (a byte that is only part of a multi-byte character is shown as ? so the console never gets invalid text)
        local shown = (char:byte() >= 32 and char:byte() < 127) and char or "?"
        local shownPath = charImagePath:sub(1, #charImagePath - #char - 4) .. shown .. ".png"   -- the path again, without the raw byte
        print("No font image for \"" .. shown .. "\" (character code " .. string.format("%02X", char:byte()) .. "), so it is left out of the text: " ..
              shownPath .. (char == "-" and " (negative bonuses will be drawn WITHOUT their minus sign)" or "") ..
              (char:byte() > 126 and " (this is part of a non-ASCII character, such as a typographic minus sign; the sheet should use a plain hyphen)" or "") ..
              describeFontFolder(charImagePath))
    end
    return nil, nil
end

-- Function to calculate text width
local function getTextWidth(text)
    local width = 0
    for char in text:gmatch(".") do
        if char == "I" or char == "i"
        or char == "M" or char == "m"
        or char == "T" or char == "t"
        or char == "W" or char == "w" then
            width = width + 7  -- Wider letters
        elseif char == " " then
            width = width + 6  -- Space character
        else
            width = width + 6  -- Normal character width
        end
    end
    return width
end

-- Hex colour ("#d95763" or "d95763") to red, green, blue; nil if it is not six hex digits.
local function hexToRGB(hex)
    local digits = tostring(hex):gsub("^#", "")
    if not digits:match("^%x%x%x%x%x%x$") then return nil end
    return tonumber(digits:sub(1, 2), 16), tonumber(digits:sub(3, 4), 16), tonumber(digits:sub(5, 6), 16)
end

-- Recolour an image in place: every pixel whose colour is a pair's first colour becomes its second, keeping its transparency.
-- Used on a freshly opened font image that is closed straight after being drawn, so the font files themselves are never changed.
local function recolourImage(image, pairs_)
    if image.colorMode ~= nil and ColorMode ~= nil and image.colorMode ~= ColorMode.RGB then return end   -- only RGB images can be matched by colour
    local swaps = {}
    for _, pair in ipairs(pairs_) do
        local fr, fg, fb = hexToRGB(pair[1])
        local tr, tg, tb = hexToRGB(pair[2])
        if fr and tr then swaps[#swaps + 1] = { fr, fg, fb, tr, tg, tb } end
    end
    for y = 0, image.height - 1 do
        for x = 0, image.width - 1 do
            local pixel = image:getPixel(x, y)
            local alpha = app.pixelColor.rgbaA(pixel)
            if alpha > 0 then
                local r, g, b = app.pixelColor.rgbaR(pixel), app.pixelColor.rgbaG(pixel), app.pixelColor.rgbaB(pixel)
                for _, swap in ipairs(swaps) do
                    if r == swap[1] and g == swap[2] and b == swap[3] then
                        image:putPixel(x, y, app.pixelColor.rgba(swap[4], swap[5], swap[6], alpha))
                        break
                    end
                end
            end
        end
    end
end

-- Function to draw text on any layer with alignment.
-- options.backing: draw a solid box (statBackingSize) under every character before the character itself.
-- A text that is a negative number ("-2") is drawn in the negativeNumberRecolour colours.
local function drawTextOnLayer(targetLayer, text, startX, startY, align, options)
    options = options or {}
    local asNumber = tonumber(text)
    local isNegative = asNumber ~= nil and asNumber < 0

    app.fgColor = Color { r = 255, g = 255, b = 255, a = 255 } -- White with full opacity

    -- Determine full text width
    local totalWidth = getTextWidth(text)

    -- Adjust starting position based on alignment
    if align == "centre" then
        startX = math.floor(startX - (totalWidth / 2))   -- whole pixels: a text of odd width (the letter I is 7 wide, so "I9") would otherwise land on half a pixel
    elseif align == "right" then
        startX = startX - totalWidth
    end

    -- Draw text
    local x, y = startX, startY
    for char in text:gmatch(".") do
        if char ~= " " then

            local charImage, charImageCel = getTextImage(char)
            if charImage and charImageCel then

                if isNegative then recolourImage(charImageCel, negativeNumberRecolour) end
                if options.backing then
                    local box = Image(statBackingSize[1], statBackingSize[2])
                    local boxColour = app.pixelColor.rgba(statBackingColour[1], statBackingColour[2], statBackingColour[3], 255)
                    for by = 0, statBackingSize[2] - 1 do
                        for bx = 0, statBackingSize[1] - 1 do box:putPixel(bx, by, boxColour) end
                    end
                    placeImageOnLayer(targetLayer, box, x + statBackingOffset[1], y + statBackingOffset[2])
                end
                placeImageOnLayer(targetLayer, charImageCel, x, y)
                charImage:close()
                
                -- Adjust the spacing based on the character
                if char == "I" or char == "i"
                or char == "M" or char == "m"
                or char == "T" or char == "t"
                or char == "W" or char == "w" then
                    x = x + 7  -- Reduced spacing by 3 (total 7 pixels)
                else
                    x = x + 6  -- Reduced spacing by 4 (total 6 pixels)
                end
            end
        else
            x = x + 6  -- Space for the space character
        end
    end
end

local function truncateString(str, maxLength)
    if #str > maxLength then
        return str:sub(1, maxLength)  -- Cut the string at maxLength
    else
        return str  -- Return as-is if it's already short enough
    end
end

-- Function to draw player name, HP and bonuses to the UI layer
-- statusDY and inventoryDY move this player's status panel (name, HP, bonuses) and inventory panel (name tab) in a party; both are 0 for a single player.
-- Only the first player's panel carries the "Inventory" title.
local function addPlayerDetails(uiLayer, playerName, currentHP, maxHP, attackBonus, defenceBonus, speedBonus, statusDY, inventoryDY, withInventoryLabel)
    statusDY = statusDY or 0
    inventoryDY = inventoryDY or 0

    -- Inventory label
    if withInventoryLabel ~= false then drawTextOnLayer(uiLayer, "Inventory", 424, 10, "centre") end

    -- Add player name
    drawTextOnLayer(uiLayer, truncateString(playerName, 12), 9, 179 + statusDY, "left")  -- Player status tab, 12 char max
    drawTextOnLayer(uiLayer, truncateString(playerName, 14), 380, 23 + inventoryDY, "left") -- Player inventory tab, 14 char max

    -- Add HP
    drawTextOnLayer(uiLayer, currentHP .. "/" .. maxHP, 108, 185 + statusDY, "centre")

    -- Add HP current
    --drawTextOnLayer(uiLayer, currentHP, 105, 185, "right")

    -- Add HP max
    --drawTextOnLayer(uiLayer, maxHP, 111, 185, "left")

    -- Add attack bonus
    if tonumber(attackBonus) ~= 0 then
        drawTextOnLayer(uiLayer, attackBonus, 32, 191 + statusDY, "right", { backing = true })
    end

    -- Add defence bonus
    if tonumber(defenceBonus) ~= 0 then
        drawTextOnLayer(uiLayer, defenceBonus, 57, 191 + statusDY, "right", { backing = true })
    end

    -- Add speed bonus
    if tonumber(speedBonus) ~= 0 then
        drawTextOnLayer(uiLayer, speedBonus, 82, 191 + statusDY, "right", { backing = true })
    end


end

local function round(x)
    return math.floor(x + 0.5)  -- Adds 0.5 before flooring
end


--------------------------------------------------------------------------------------------------------------------------------------------------

-- Load the character sheet. Columns are looked up by header name, so their order in the sheet does not matter.
local playerListFilename = "C:\\Users\\Admin\\Pictures\\aseprite\\lua testing\\character-sheets-updated.csv"
local playerData, err, sheetHeader = readSheet(playerListFilename)
if not playerData then
    print(err)
    return
end

-- Stop with a clear message if the sheet is missing a column this script reads.
-- ("Entity Type" and "Base Name" are optional: without them every row counts as a player and sprites use Name.)
do
    local requiredColumns = {
        "Name", "Current location", "Previous location", "Current HP", "Max HP", "Attack Bonus", "Defence Bonus", "Speed Bonus",
        "Equipped weapon", "Equipped armour", "Equipped trinket",
        "Inventory slot 1", "Inventory slot 2", "Inventory slot 3", "Inventory slot 4", "Inventory slot 5", "Inventory slot 6",
        "Likes", "Cycle"
    }
    local present = {}
    for _, name in ipairs(sheetHeader) do present[name] = true end
    local missing = {}
    for _, name in ipairs(requiredColumns) do
        if not present[name] then table.insert(missing, name) end
    end
    if #missing > 0 then
        print("The character sheet is missing these columns: " .. table.concat(missing, ", "))
        return
    end
end

--------------------------------------------------------------------------------------------------------------------------------
-- Player sprites
-- Each living player's four sprites (SW, SE, NE, NW) are built from the character sheet every run, so they always match the
-- weapon the player is holding. The art is layered bottom to top like this (the order the old sprite script used):
--     weapon under, skin, lower, upper, accessory under, hair, accessory over, weapon over
-- Each art file holds two poses side by side: the left one becomes SW (and SE, mirrored), the right one NE (and NW, mirrored),
-- each with 8 pixels trimmed off its outer edge.
-- Art that is missing is left out and listed in the console; the player is still made. Without skin art there is nothing to
-- draw on, so that player is skipped (their existing sprites, if any, are used).
--------------------------------------------------------------------------------------------------------------------------------

-- The sheet columns that say how a player looks. Colour cells can say "Option3" or just 3.
local appearanceColumns = {
    "Hairstyle", "Skin tone", "Hair colour", "Upper colour", "Lower colour", "Accessory over", "Accessory under", "Accessory colour"
}

local spriteTrim = 8  -- pixels trimmed off the outer edge of each pose
local lastPlayerSpriteSize = nil  -- "W x H" of the sprites just made, shown on the summary line

local function trimText(s)
    return ((s or ""):gsub("^%s+", ""):gsub("%s+$", ""))
end

-- "Option3" -> "3", "3" -> "3", anything without a number -> nil
local function optionNumber(value)
    return (tostring(value or ""):match("%d+"))
end

-- Blank, "None" and "none" all mean "nothing"
local function isNone(value)
    local v = trimText(value)
    return v == "" or v:lower() == "none"
end

-- The art files for one player, bottom to top. Returns nil and a reason if a cell the file names depend on is blank.
local function describeSpriteLayers(player)
    local skin = optionNumber(player["Skin tone"])
    local hairColour = optionNumber(player["Hair colour"])
    local upper = optionNumber(player["Upper colour"])
    local lower = optionNumber(player["Lower colour"])
    local hairstyle = trimText(player["Hairstyle"]):lower()
    if not (skin and hairColour and upper and lower) or hairstyle == "" then
        return nil, "hairstyle, skin tone, hair, upper or lower colour is blank in the sheet"
    end

    local accessoryColour = optionNumber(player["Accessory colour"])
    local accessoryOver = trimText(player["Accessory over"]):lower()
    local accessoryUnder = trimText(player["Accessory under"]):lower()
    if (not isNone(accessoryOver) or not isNone(accessoryUnder)) and not accessoryColour then
        return nil, "an accessory is chosen but Accessory colour is blank in the sheet"
    end

    local weapon = trimText(player["Equipped weapon"]):lower()   -- the weapon held right now; art is named after the item
    local layers = {}
    local function add(folder, fileName, required)
        layers[#layers + 1] = {
            label = folder .. "\\" .. fileName .. ".png",
            path = spriteArtPath .. folder .. "\\" .. fileName .. ".png",
            required = required,
        }
    end
    if not isNone(weapon) then add("weapon under", weapon) end
    add("skin", "skin" .. skin, true)
    add("lower", "lower" .. lower)
    add("upper", "upper" .. upper)
    if not isNone(accessoryUnder) then add("accessory under", "accessory " .. accessoryUnder .. accessoryColour) end
    add("hair", "hair " .. hairstyle .. hairColour)
    if not isNone(accessoryOver) then add("accessory over", "accessory " .. accessoryOver .. accessoryColour) end
    if not isNone(weapon) then add("weapon over", weapon) end
    return layers
end

local function flipImageHorizontally(image)
    local width = image.width
    local height = image.height
    local flipped = Image(width, height)
    for y = 0, height - 1 do
        for x = 0, width - 1 do
            flipped:putPixel(x, y, image:getPixel(width - 1 - x, y))
        end
    end
    return flipped
end

-- Builds and saves the four sprites for one player. Returns true if they were made.
local function makePlayerSprite(player, missingArt)
    local name = rtrim(player["Name"])
    local layers, reason = describeSpriteLayers(player)
    if not layers then
        print("No sprites made for " .. name .. ": " .. reason .. ". Their existing sprites, if any, are used.")
        return false
    end

    -- Open the art that exists, and note what is missing
    local opened, skinSprite = {}, nil
    for _, layer in ipairs(layers) do
        if app.fs.isFile(layer.path) then
            local sprite = app.open(layer.path)
            opened[#opened + 1] = sprite
            if layer.required then skinSprite = sprite end
        else
            missingArt[layer.label] = missingArt[layer.label] or {}
            table.insert(missingArt[layer.label], name)
        end
    end
    if not skinSprite then
        for _, sprite in ipairs(opened) do sprite:close() end
        print("No sprites made for " .. name .. ": their skin art is missing. Their existing sprites, if any, are used.")
        return false
    end

    -- Composite: everything drawn on top of each other, the size of the skin art
    local width, height = skinSprite.width, skinSprite.height
    local composite = Image(width, height)
    for _, sprite in ipairs(opened) do
        composite:drawImage(sprite.cels[1].image, 0, 0)
        sprite:close()
    end

    -- Split into the two poses, trimming the outer edge of each
    local half = math.floor(width / 2)
    local poseWidth = half - spriteTrim
    lastPlayerSpriteSize = poseWidth .. " x " .. height
    local southWest = Image(poseWidth, height)
    local northEast = Image(poseWidth, height)
    for y = 0, height - 1 do
        for x = 0, poseWidth - 1 do
            southWest:putPixel(x, y, composite:getPixel(x + spriteTrim, y))
            northEast:putPixel(x, y, composite:getPixel(x + half, y))
        end
    end

    local poses = {
        { "SW", southWest },
        { "SE", flipImageHorizontally(southWest) },
        { "NE", northEast },
        { "NW", flipImageHorizontally(northEast) },
    }
    local allSaved = true
    for _, pose in ipairs(poses) do
        local path = playerSpritePath .. name .. " " .. pose[1] .. ".png"
        local saved, problem = pcall(function() pose[2]:saveAs(path) end)
        if not saved then
            print("Could not save " .. path .. ": " .. tostring(problem))
            allSaved = false
        end
    end
    return allSaved
end

-- Makes the sprites for every living player. Does nothing (with a message) if the sheet has no appearance columns yet,
-- so a sheet without them behaves exactly as it did before.
local function makeAllPlayerSprites(players, header)
    local present = {}
    for _, columnName in ipairs(header) do present[columnName] = true end
    local absent = {}
    for _, columnName in ipairs(appearanceColumns) do
        if not present[columnName] then table.insert(absent, columnName) end
    end
    if #absent > 0 then
        print("Player sprites were not remade: the character sheet has no column(s) " .. table.concat(absent, ", ") ..
              ". The sprites already in the output folder are used.")
        return
    end

    local missingArt, made = {}, 0
    for _, player in ipairs(players) do
        if makePlayerSprite(player, missingArt) then made = made + 1 end
    end
    print("Player sprites made: " .. made .. " of " .. #players .. (lastPlayerSpriteSize and (" (each " .. lastPlayerSpriteSize .. " pixels)") or ""))

    local files = {}
    for label in pairs(missingArt) do files[#files + 1] = label end
    table.sort(files)
    if #files > 0 then
        print("Missing sprite art (the players are drawn without it):")
        for _, label in ipairs(files) do
            print("  " .. label .. "   <- " .. table.concat(missingArt[label], ", "))
        end
    end
end

-- Works out, once, which side every living player stands on. Someone who travelled takes the side their journey names (they stand
-- on the side they came from). Someone who has not moved is spread across the sides: each goes to the side with the fewest
-- players so far. This depends only on the sheet, never on who is looking, so every picture of a location is identical.
local function assignPlayerDirections()
    for location, list in pairs(locationMap) do
        local counts = { SE = 0, SW = 0, NE = 0, NW = 0 }
        for _, player in ipairs(list) do
            player.direction = determineDirection(player.prevLocation, location)
            if player.direction then counts[player.direction] = counts[player.direction] + 1 end
        end
        for _, player in ipairs(list) do
            if not player.direction then
                local best = stationaryDirectionOrder[1]
                for _, direction in ipairs(stationaryDirectionOrder) do
                    if counts[direction] < counts[best] then best = direction end
                end
                player.direction = best
                counts[best] = counts[best] + 1
            end
        end
    end
end

-- Diagnostic (drawPlacementMarkers): one layer of small squares showing where the script places things, so the picture can be
-- checked against the tile art and the sprites without guessing. See the settings at the top for the colours.
local function drawPlacementMarkerLayer(newSprite, parentGroup)
    local layer = createNamedLayer(newSprite, parentGroup, "Placement markers")
    local image = Image(newSprite.width, newSprite.height)
    local function square(cx, cy, r, g, b)
        local color = app.pixelColor.rgba(r, g, b, 255)
        for dy = -1, 1 do
            for dx = -1, 1 do image:putPixel(cx + dx, cy + dy, color) end
        end
    end
    local function cross(cx, cy, r, g, b)
        local color = app.pixelColor.rgba(r, g, b, 255)
        for d = -2, 2 do
            image:putPixel(cx + d, cy, color)
            image:putPixel(cx, cy + d, color)
        end
    end
    -- A tile's centre (origin + 18, 10) is also the origin of its neighbour one column along, so most points are both:
    -- the origins are drawn first as crosses and the centres on top as squares, so a point that is both shows a square with arms.
    for gridRow = 0, gridWidth - 1 do
        for col = 0, gridWidth - 1 do
            cross(startX - gridRow * offsetX + col * offsetX, startY + gridRow * offsetY + col * offsetY, 255, 220, 0)  -- yellow cross: the tile's origin
        end
    end
    for gridRow = 0, gridWidth - 1 do
        for col = 0, gridWidth - 1 do
            square(startX - gridRow * offsetX + col * offsetX + offsetX, startY + gridRow * offsetY + col * offsetY + offsetY, 0, 255, 255)  -- cyan square: the centre
        end
    end
    for _, direction in ipairs({"SE", "SW", "NE", "NW"}) do
        for _, tile in ipairs(enemyTiles[direction]) do
            local x, y = tilePoint(tile[1], tile[2]); square(x, y, 255, 0, 255)     -- magenta: an enemy tile's draw point
        end
        for _, tile in ipairs(playerTiles[direction]) do
            local x, y = tilePoint(tile[1], tile[2])
            square(x, y, 255, 0, 0)                                                  -- red: a player tile's draw point
            square(x + standingPointX, y + standingPointY, 0, 128, 255)                              -- blue: the standing spot (the point + 16, 44): where a player's feet are, and where enemy feet are put
        end
    end
    local x, y = tilePoint(centreTile[1], centreTile[2]); square(x, y, 255, 255, 255)  -- white: the centre tile's draw point
    newSprite:newCel(layer, 1, image, Point(0, 0))
end

-- Sort the rows into players and enemies, and group them by location.
-- Made global variables here; noting in case we need to revert
locationMap = {}               -- living players by location (used to draw everyone standing with the viewer)
local enemiesAtLocation = {}   -- living enemies by location (replaces the old Enemies.csv)
local corpsesAtLocation = {}   -- defeated players by location, drawn as corpses (a defeated enemy is not drawn at all)
local playerRows = {}          -- living players: one cycle image is made for each (a defeated player does not get one)
local totalCorpses = 0
for _, playerRow in ipairs(playerData) do
    local location = playerRow["Current location"]
    if isEnemy(playerRow) then
        if not isDefeated(playerRow) then
            if not enemiesAtLocation[location] then
                enemiesAtLocation[location] = {}
            end
            table.insert(enemiesAtLocation[location], playerRow)
        end
    elseif isDefeated(playerRow) then
        if not corpsesAtLocation[location] then
            corpsesAtLocation[location] = {}
        end
        table.insert(corpsesAtLocation[location], playerRow)
        totalCorpses = totalCorpses + 1
    else
        table.insert(playerRows, playerRow)
        if not locationMap[location] then
            locationMap[location] = {}
        end
        table.insert(locationMap[location], {
            playerName = rtrim(playerRow["Name"]),
            prevLocation = playerRow["Previous location"],
            trinket = rtrim(playerRow["Equipped trinket"] or "")
        })
    end
end

-- Corpses are only drawn if they are switched on and the corpse sprite file exists (the path is a placeholder for now)
local corpsesEnabled = drawPlayerCorpses and totalCorpses > 0
if corpsesEnabled and not app.fs.isFile(corpseSpritePath) then
    print("Corpse sprite not found, so no corpses are drawn: " .. corpseSpritePath)
    corpsesEnabled = false
end

-- Decide, once, where everyone stands (the same in every picture)
assignPlayerDirections()

-- Make every living player's sprites before any picture is drawn, because each picture shows other players too
if regeneratePlayerSprites then
    makeAllPlayerSprites(playerRows, sheetHeader)
end

--------------------------------------------------------------------------------------------------------------------------------

-- A message that would repeat in every picture is only printed once per run.
local reportedOnce = {}
local function reportOnce(message)
    if not reportedOnce[message] then
        reportedOnce[message] = true
        print(message)
    end
end

-- The NPC or point of interest of a location: the decoration tile image of its D4 tile, without ".png"; nil when there is none.
local centreEntityCache = {}
local function centreEntityOf(location)
    if centreEntityCache[location] == nil then
        local found = false
        local rows = readCSV(locationsPath .. location .. ".csv")
        for _, rowData in ipairs(rows or {}) do
            if tostring(rowData[1] or ""):gsub("^%s+", ""):gsub("%s+$", ""):upper() == centreTileLabel then
                local name = tostring(rowData[5] or ""):gsub("^%s+", ""):gsub("%s+$", ""):gsub("%.[pP][nN][gG]$", "")
                if name ~= "" and name:lower() ~= "none" then found = name end
                break
            end
        end
        centreEntityCache[location] = found
    end
    return centreEntityCache[location] or nil
end

-- Works out who stands where in a location, as a list of {kind, name, x, y, path}, plus the set of tiles the PLAYERS (and the centre)
-- take. Players take the next free tile on their side in sheet order and enemies take their tiles in sheet order. Nothing about the
-- players depends on who is looking, EXCEPT a disguised player's sprite; the enemies stand opposite the viewer, facing them.
local function centreSpriteFile(name)
    for _, folder in ipairs(centreSpritePaths) do
        if app.fs.isFile(folder .. name .. ".png") then return folder .. name .. ".png" end
    end
    return centreSpritePaths[1] .. name .. ".png"   -- not found anywhere: this is the path the message names
end
local function planCast(location, viewerName, viewerDirection)
    local cast, taken = {}, {}
    local function claim(row, col) taken[row .. "," .. col] = true end
    claim(centreTile[1], centreTile[2])

    local used = { SE = 0, SW = 0, NE = 0, NW = 0 }
    for _, player in ipairs(locationMap[location] or {}) do
        local direction = player.direction
        used[direction] = used[direction] + 1
        local tile = playerTiles[direction][used[direction]]
        if tile then
            claim(tile[1], tile[2])
            local x, y = tilePoint(tile[1], tile[2])
            table.insert(cast, { kind = "Player", name = player.playerName, x = x, y = y,
                path = ((spriteNameFor(player, viewerName) == disguiseSpriteName and player.playerName ~= disguiseSpriteName) and miscPath or playerSpritePath)
                    .. spriteNameFor(player, viewerName) .. " " .. direction .. ".png",
                missing = "Player sprite not found, so not drawn: " })
        else
            reportOnce("No free player slot at " .. location .. " (" .. direction .. "): not drawing " .. player.playerName)
        end
    end

    -- Enemies stand on the side opposite the viewer (who stands on the side they came from, looking towards the centre) and face the
    -- viewer. The side is named for the way it faces, so the same name gives both the tiles and the sprite.
    local enemyDirection = oppositeDirection[viewerDirection or ""] or "NW"
    for index, enemy in ipairs(enemiesAtLocation[location] or {}) do
        local tile = enemyTiles[enemyDirection][index]
        if tile then
            local x, y = tilePoint(tile[1], tile[2])
            local spriteName = enemy["Base Name"]
            if not spriteName or spriteName == "" then
                spriteName = enemy["Name"]
            end
            table.insert(cast, { kind = "Enemy", name = enemy["Name"], x = x, y = y,
                path = enemiesPath .. spriteName .. " " .. enemyDirection .. ".png",
                missing = "Enemy sprite not found: " })
        else
            reportOnce("No free enemy slot at " .. location .. ": not drawing " .. enemy["Name"])
        end
    end

    local centreName = centreEntityOf(location)
    if centreName then
        local x, y = tilePoint(centreTile[1], centreTile[2])
        table.insert(cast, { kind = "Centre", name = centreName, x = x, y = y,
            path = centreSpriteFile(centreName), missing = "Centre sprite not found: ",
            alsoTried = " (also looked in: " .. table.concat(centreSpritePaths, " ; ", 2) .. ")" })
    end
    return cast, taken
end

-- Everything above the ground tiles is drawn in ONE depth order, so that what is further back is covered by what is nearer: decorations, corpses, the NPC
-- or point of interest, players and enemies together. The depth of a thing is the y of the tile it belongs to (a tile's point; the same for the
-- decoration of a tile and for whoever stands on it), larger y being nearer. On the same tile a border decoration lies under a tile decoration, which lies
-- under a corpse, which lies under whoever stands there. Ties go left to right, so the order never depends on anything but the positions.
local drawRank = { DecorationBorder = 0, DecorationTile = 1, Corpse = 2 }   -- everything else (Player, Enemy, Centre) is 3
local function drawScene(newSprite, parentGroup, items)
    table.sort(items, function(a, b)
        if a.y ~= b.y then return a.y < b.y end
        local ra, rb = drawRank[a.kind] or 3, drawRank[b.kind] or 3
        if ra ~= rb then return ra < rb end
        if a.x ~= b.x then return a.x < b.x end
        if a.kind ~= b.kind then return a.kind < b.kind end
        return a.name < b.name
    end)
    for _, item in ipairs(items) do
        if item.path and not app.fs.isFile(item.path) then
            if item.kind == "Centre" then reportOnce(item.missing .. item.path .. (item.alsoTried or "")) else print(item.missing .. item.path) end
        else
            item.draw(createNamedLayer(newSprite, parentGroup, item.layerName))
        end
    end
end

-- The players, enemies and the centre entity as scene items.
local function castItems(cast)
    local items = {}
    for _, member in ipairs(cast) do
        items[#items + 1] = { kind = member.kind, name = member.name, x = member.x, y = member.y, path = member.path, missing = member.missing, alsoTried = member.alsoTried,
            layerName = member.kind .. ": " .. member.name,
            draw = function(layer)
                local image, imageCel = loadImage(member.path)
                placeStandingImage(layer, imageCel, member.x, member.y, member.kind)
                image:close()
            end }
    end
    return items
end

-- Corpses of defeated players: one generic sprite, once per corpse. Where they lie must not depend on who is looking, and the enemies move with the
-- viewer, so corpses ignore the enemies: they take the 16 corner tiles nobody stands on first, then any free player tile, then any other tile except
-- the centre. (Only in that last case could an enemy stand over one. Enemy corpses are not drawn.) Returns the corpses as scene items.
local function corpseItems(location, taken)
    local items = {}
    local corpses = corpsesAtLocation[location] or {}
    if not corpsesEnabled or #corpses == 0 then
        return items
    end
    local candidates, seen = {}, {}
    local function consider(row, col)
        local key = row .. "," .. col
        if not taken[key] and not seen[key] then
            seen[key] = true
            table.insert(candidates, {row, col})
        end
    end
    for _, tile in ipairs(cornerTiles) do consider(tile[1], tile[2]) end
    for _, direction in ipairs({"SE", "SW", "NE", "NW"}) do
        for _, tile in ipairs(playerTiles[direction]) do consider(tile[1], tile[2]) end
    end
    for row = 0, gridWidth - 1 do
        for col = 0, gridWidth - 1 do consider(row, col) end
    end

    for _, tile in ipairs(candidates) do
        if #items >= #corpses then
            break
        end
        local x, y = tilePoint(tile[1], tile[2])
        items[#items + 1] = { kind = "Corpse", name = "Corpse " .. (#items + 1), x = x, y = y, path = corpseSpritePath,
            missing = "Corpse sprite not found, so no corpses are drawn: ", layerName = "Corpses",
            draw = function(layer)
                local image, imageCel = loadImage(corpseSpritePath)
                placeStandingImage(layer, imageCel, x, y, "Corpse")
                image:close()
            end }
    end
    if #items < #corpses then
        reportOnce("No free tile for " .. (#corpses - #items) .. " corpse(s) at " .. location .. ": not drawn")
    end
    return items
end

-- Iterate over the players and generate images based on their current location
-- Who is in which party. Groups.csv is optional: with none, every player is a party of one. Problems with it never leave anyone without a
-- picture: a name that is not a living player (or matches two) is left out, a player already in an earlier row stays there, members at
-- different locations are not a party, and players the file leaves out get their own picture. What was done is printed.
local function normName(text)
    local t = tostring(text or "")
    t = t:gsub("^%s+", ""); t = t:gsub("%s+$", ""); t = t:gsub("%s+", " ")
    return t:lower()
end
local function trimmed(text) local t = tostring(text or ""); t = t:gsub("^%s+", ""); t = t:gsub("%s+$", ""); return t end

-- Reads Groups.csv into records keyed by column name. Returns nil when there is no such file (which is fine: no parties). A file copied straight
-- out of a spreadsheet can be tab-separated instead of comma-separated; both are read.
local function readGroups()
    local file = io.open(groupsPath, "r")
    if not file then return nil end
    local text = file:read("*a")
    file:close()
    text = text:gsub("^\239\187\191", "")
    local firstLine = text:match("^[^\r\n]*") or ""
    local rows
    if firstLine:find("\t", 1, true) and not firstLine:find(",", 1, true) then
        rows = {}
        for line in text:gmatch("[^\r\n]+") do
            local cells = {}
            for cell in (line .. "\t"):gmatch("([^\t]*)\t") do cells[#cells + 1] = cell end
            rows[#rows + 1] = cells
        end
    else
        rows = parseCSV(text)
    end
    local header = table.remove(rows, 1)
    if not header then return nil end
    for i, name in ipairs(header) do header[i] = trimmed(name) end
    local records = {}
    for _, row in ipairs(rows) do
        local record = {}
        for i, name in ipairs(header) do record[name] = row[i] or "" end
        records[#records + 1] = record
    end
    return records, nil, header
end

local function buildParties(playerRows)
    local parties, claimed, notices = {}, {}, {}
    local records, _, header = readGroups()
    local byName, ambiguous, defeatedNames = {}, {}, {}
    for _, row in ipairs(playerRows) do
        local key = normName(row["Name"])
        if byName[key] then ambiguous[key] = true else byName[key] = row end
    end
    for _, row in ipairs(playerData) do
        if not isEnemy(row) and isDefeated(row) then defeatedNames[normName(row["Name"])] = true end
    end
    local memberKeys, nameKey = {}, nil
    if records then
        for _, h in ipairs(header) do
            local lower = h:lower()
            local n = lower:match("^member%s*(%d+)")
            if n then memberKeys[tonumber(n)] = h end
            if (lower:gsub("%s+", "")) == "groupname" then nameKey = h end
        end
        if not memberKeys[1] then
            print("Groups.csv has no \"Member1Name\" column, so it is not used. Its columns: " .. table.concat(header, ", "))
            records = nil
        end
    end
    for _, record in ipairs(records or {}) do
        local names, named = {}, 0
        for k = 1, 3 do
            names[k] = memberKeys[k] and trimmed(record[memberKeys[k]]) or ""
            if names[k] ~= "" then named = named + 1 end
        end
        if named > 0 then
            local groupName = nameKey and trimmed(record[nameKey]) or ""
            local label = groupName ~= "" and groupName or names[1] ~= "" and names[1] or "(a blank row)"
            local resolved = {}
            for k = 1, 3 do
                local raw = names[k]
                if raw ~= "" then
                    local key = normName(raw)
                    local row = byName[key]
                    local already = false
                    for _, r in ipairs(resolved) do if r == row then already = true end end
                    if ambiguous[key] then
                        notices[#notices + 1] = "Group \"" .. label .. "\": \"" .. raw .. "\" matches more than one player on the sheet, so they are left out."
                    elseif not row then
                        if not defeatedNames[key] then
                            notices[#notices + 1] = "Group \"" .. label .. "\": \"" .. raw .. "\" is not a player on the sheet, so they are left out."
                        elseif named > 1 then
                            notices[#notices + 1] = "Group \"" .. label .. "\": \"" .. raw .. "\" is defeated, so is not in the party."
                        end
                    elseif claimed[row] then
                        notices[#notices + 1] = "Group \"" .. label .. "\": \"" .. raw .. "\" is already in an earlier group, so they stay there."
                    elseif already then
                        notices[#notices + 1] = "Group \"" .. label .. "\" lists \"" .. raw .. "\" twice."
                    else
                        resolved[#resolved + 1] = row
                    end
                end
            end
            local together = true
            for _, row in ipairs(resolved) do
                if row["Current location"] ~= resolved[1]["Current location"] then together = false end
            end
            if #resolved > 0 and not together then
                local where = {}
                for _, row in ipairs(resolved) do where[#where + 1] = rtrim(row["Name"]) .. " at " .. row["Current location"] end
                notices[#notices + 1] = "Group \"" .. label .. "\": its members are at different locations (" .. table.concat(where, ", ") .. "), so they get their own pictures."
            elseif #resolved > 0 then
                for _, row in ipairs(resolved) do claimed[row] = true end
                local leaderName = rtrim(resolved[1]["Name"])
                local partyName = groupName ~= "" and groupName or leaderName
                -- a name that is not the leader's own becomes part of a file name, so anything Windows does not allow in one is replaced
                local fileName = partyName
                if partyName ~= leaderName then fileName = partyName:gsub('[\\/:*?"<>|]', "-") end
                parties[#parties + 1] = { name = partyName, fileName = fileName, members = resolved }
            end
        end
    end
    local left = {}
    for _, row in ipairs(playerRows) do
        if not claimed[row] then
            left[#left + 1] = rtrim(row["Name"])
            parties[#parties + 1] = { name = rtrim(row["Name"]), fileName = rtrim(row["Name"]), members = { row } }
        end
    end
    if records and #left > 0 then
        notices[#notices + 1] = "These players are not in Groups.csv, so each has their own picture: " .. table.concat(left, ", ") .. "."
    end
    for _, note in ipairs(notices) do print("Groups.csv: " .. note) end
    local groupCount = 0
    for _, party in ipairs(parties) do if #party.members > 1 then groupCount = groupCount + 1 end end
    if groupCount > 0 or #notices > 0 then
        print("Pictures: " .. #parties .. " (" .. groupCount .. " for a group of more than one player).")
    end
    return parties
end

-- A bonus to draw: the sheet's "Applied <Stat> Bonus" when that cell has a value, otherwise the plain "<Stat> Bonus".
-- (Applied is what the sheet works out after items and statuses; older sheets only have the plain column.)
local function statBonus(playerRow, stat)
    local applied = playerRow["Applied " .. stat .. " Bonus"]
    if applied ~= nil and tonumber(applied) ~= nil then return applied end
    local plain = playerRow[stat .. " Bonus"]
    if plain ~= nil and tonumber(plain) ~= nil then return plain end
    return "0"
end

-- Status icons for one player. drawIcon(name, path, x, y) draws one; statusDY is how far this player's status panel has been moved up in a
-- party (0 or negative). A status whose column is missing from the sheet, or is not TRUE, is not drawn. An icon that does not exist is
-- reported once and left out, so one missing image cannot stop the pictures.
local function drawStatusSprites(drawIcon, playerRow, statusDY)
    for slot, status in ipairs(statusSpriteOrder) do
        local value = playerRow["Status " .. status]
        if value and trimmed(value):lower() == "true" then
            local path = statusSpriteFolder .. "status " .. status .. ".png"
            if app.fs.isFile(path) then
                drawIcon("Status " .. status, path, statusSpriteOrigin[1] + (slot - 1) * statusSpriteSlotWidth, statusSpriteOrigin[2] + statusDY)
            else
                reportOnce("Status icon not found, so it is left out: " .. path)
            end
        end
    end
end

-- Draws one party member. Every member gets a folder of their own, "Player 1: Name", holding (bottom to top) their extended frames (members
-- after the first only), a text layer (name, HP, bonuses, likes number is on its own layer) and their HP segments, equipment, items and
-- likes. The first member's panels are where they have always been; each later member's are moved by the steps, and their frames lie over
-- the previous member's folder and under their own contents because their folder is created later.
local function drawMemberPanels(newSprite, playerRow, memberIndex)
    local playerName = rtrim(playerRow["Name"])
    local currentHP = playerRow["Current HP"]
    local maxHP = playerRow["Max HP"]
    local attackBonus = statBonus(playerRow, "Attack")
    local defenceBonus = statBonus(playerRow, "Defence")
    local speedBonus = statBonus(playerRow, "Speed")
    local currentLikes = playerRow["Likes"]
    local statusDY = -partyStatusStep * (memberIndex - 1)
    local inventoryDY = memberIndex > 1 and (partyInventoryFirstOffset + partyInventoryStep * (memberIndex - 2)) or 0
    local inventoryFrameDY = memberIndex > 1 and (extendedFrameInventoryFirstOffset + extendedFrameInventoryStep * (memberIndex - 2)) or 0

    local memberGroup = newSprite:newGroup()
    memberGroup.name = "Player " .. memberIndex .. ": " .. playerName
    local function memberLayer(name)
        local layer = newSprite:newLayer()
        layer.name = name
        layer.parent = memberGroup
        return layer
    end
    local function placeCel(layerName, imagePath, x, y)
        local layer = memberLayer(layerName)
        local image, imageCel = loadImage(imagePath)
        newSprite:newCel(layer, 1, imageCel, Point(x, y))
        image:close()
    end
    local itemsPath = "C:\\Users\\Admin\\Pictures\\aseprite\\lua testing\\items\\"

    -- Extended frames (members after the first): over the UI and the previous member, under this member's own contents
    if memberIndex > 1 then
        local frames = {
            { "Extended frame status", extendedFrameStatusPath, extendedFrameStatusOrigin[1], extendedFrameStatusOrigin[2] - extendedFrameStatusStep * (memberIndex - 1) },
            { "Extended frame inventory", extendedFrameInventoryPath, extendedFrameInventoryOrigin[1], extendedFrameInventoryOrigin[2] + inventoryFrameDY },
        }
        for _, frame in ipairs(frames) do
            if app.fs.isFile(frame[2]) then
                placeCel(frame[1], frame[2], frame[3], frame[4])
            else
                reportOnce("Extended frame art not found, so it is left out: " .. frame[2])
            end
        end
    end

    -- This member's own text: name, HP, bonuses (and the "Inventory" title, for the first member only)
    local textLayer = memberLayer("Text")
    addPlayerDetails(textLayer, playerName, currentHP, maxHP, attackBonus, defenceBonus, speedBonus, statusDY, inventoryDY, memberIndex == 1)

    -- HP: segments of 10% of the bar, so a raised maximum still fills the bar
    local hpImagePath = "C:\\Users\\Admin\\Pictures\\aseprite\\lua testing\\ui\\hitpoint.png"
    local tenthHP = round((currentHP/maxHP) * 10)
    for hpIterator = 1, tenthHP do
        placeCel("HP_" .. hpIterator, hpImagePath, 91 + (4 * (hpIterator - 1)), 182 + statusDY)
    end

    -- Equipment
    placeCel("Weapon", itemsPath .. playerRow["Equipped weapon"] .. ".png", 29, 202 + statusDY)
    placeCel("Armour", itemsPath .. playerRow["Equipped armour"] .. ".png", 58, 202 + statusDY)
    placeCel("Trinket", itemsPath .. playerRow["Equipped trinket"] .. ".png", 87, 202 + statusDY)

    -- Status icons
    drawStatusSprites(placeCel, playerRow, statusDY)

    -- Items
    local itemPoints = { {385, 35}, {412, 35}, {439, 35}, {385, 62}, {412, 62}, {439, 62} }
    for slot, point in ipairs(itemPoints) do
        placeCel("Item " .. slot, itemsPath .. playerRow["Inventory slot " .. slot] .. ".png", point[1], point[2] + inventoryDY)
    end

    -- Likes: the icon, and the number on a layer of its own above the items
    placeCel("Likes icon", "C:\\Users\\Admin\\Pictures\\aseprite\\lua testing\\ui\\likes.png", 460, 81 + inventoryDY)
    local likesLayerCount = memberLayer("Like count")
    newSprite:newCel(likesLayerCount, 1)
    app.activeLayer = likesLayerCount
    drawTextOnLayer(likesLayerCount, currentLikes, 457, 85 + inventoryDY, "right")
end

local parties = buildParties(playerRows)

for _, party in ipairs(parties) do
    local playerRow = party.members[1]
    local playerName = rtrim(playerRow["Name"])
    local currentLocation = playerRow["Current location"]
    local previousLocation = playerRow["Previous location"]
    local currentHP = playerRow["Current HP"]
    local maxHP = playerRow["Max HP"]
    local attackBonus = statBonus(playerRow, "Attack")
    local defenceBonus = statBonus(playerRow, "Defence")
    local speedBonus = statBonus(playerRow, "Speed")
    local currentLikes = playerRow["Likes"]
    local currentCycle = playerRow["Cycle"]
    local locationCSV = locationsPath .. currentLocation .. ".csv"

    -- Read the location CSV data
    local csvData, err = readCSV(locationCSV)
    if not csvData then
        print(err)
        return
    end

    -- Create a new sprite
    local newSprite, parentGroup = createNewSprite()

    -- Load the tile images
    local imageCache = {}
    local function getImage(path)
        if not imageCache[path] then
            local image, imageCel = loadImage(path)
            imageCache[path] = {image = image, imageCel = imageCel}
        end
        return imageCache[path].image, imageCache[path].imageCel
    end

    -- Place the tiles. The ground tiles go down first, in the order of the sheet; the decorations are collected here and drawn afterwards, in depth
    -- order together with the corpses, the NPC or point of interest, the players and the enemies (see drawScene).
    local scene = {}
    local centreName = centreEntityOf(currentLocation)
    for row = 1, #csvData do
        local rowData = csvData[row]
        local tileLabel = rowData[1]
        -- File names as written in the location sheet. "none.png" or a blank cell means nothing to draw.
        -- (The old check compared the whole path to "none.png", which could never match.)
        local tileFile = rowData[3] or ""
        local decorationBorderFile = rowData[4] or ""
        local decorationTileFile = rowData[5] or ""
        local tileImagePath = "C:\\Users\\Admin\\Pictures\\aseprite\\lua testing\\tiles\\" .. tileFile
        local decorationBorderImagePath = "C:\\Users\\Admin\\Pictures\\aseprite\\lua testing\\decorations\\" .. decorationBorderFile
        local decorationTileImagePath = "C:\\Users\\Admin\\Pictures\\aseprite\\lua testing\\decorations\\" .. decorationTileFile
        
        local col = (row - 1) % gridWidth
        local gridRow = math.floor((row - 1) / gridWidth)
        
        local x = startX - gridRow * offsetX + col * offsetX
        local y = startY + gridRow * offsetY + col * offsetY
        
        -- Create a layer for each image based on tile label
        local layerName = "Tile " .. tileLabel
        local layer = createNamedLayer(newSprite, parentGroup, layerName)
        
        -- Place the main tile image
        if tileFile ~= "" then
            local tileImage, tileImageCel = getImage(tileImagePath)
            placeImageOnLayer(layer, tileImageCel, x, y)
        end
        
        -- The decoration border and tile images, if there are any, wait in the scene. The depth of a tile is the y of its point (see tilePoint).
        local depthX, depthY = x + 18, y + 11
        if hasImage(decorationBorderFile) then
            scene[#scene + 1] = { kind = "DecorationBorder", name = tileLabel, x = depthX, y = depthY, layerName = "Decoration Border " .. tileLabel,
                draw = function(layer) local _, decorationImageCel = getImage(decorationBorderImagePath); placeImageOnLayer(layer, decorationImageCel, x, y) end }
        end
        -- The decoration tile image of the centre tile is the NPC or point of interest, which is drawn once, as the "Centre" item, not here.
        if hasImage(decorationTileFile) and not (centreName and trimmed(tileLabel):upper() == centreTileLabel) then
            scene[#scene + 1] = { kind = "DecorationTile", name = tileLabel, x = depthX, y = depthY, layerName = "Decoration Tile " .. tileLabel,
                draw = function(layer) local _, decorationImageCel = getImage(decorationTileImagePath); placeImageOnLayer(layer, decorationImageCel, x, y) end }
        end
    end

    -- Who stands where is the same in every picture of this location. Only the way the enemies face depends on whose picture it is:
    -- they face this player, who stands on the side the player came from and looks towards the centre.
    local viewerDirection = nil
    for _, member in ipairs(locationMap[currentLocation] or {}) do
        if member.playerName == playerName then
            viewerDirection = member.direction
        end
    end
    local cast, taken = planCast(currentLocation, playerName, viewerDirection)
    for _, item in ipairs(corpseItems(currentLocation, taken)) do scene[#scene + 1] = item end
    for _, item in ipairs(castItems(cast)) do scene[#scene + 1] = item end
    drawScene(newSprite, parentGroup, scene)                     -- back to front

    -- Add UI image layer
    local uiLayer = newSprite:newLayer()
    uiLayer.name = "UI"
    uiLayer.parent = parentGroup
    local uiImagePath = "C:\\Users\\Admin\\Pictures\\aseprite\\lua testing\\ui\\frames.png"
    local uiImage, uiImageCel = loadImage(uiImagePath)
    local uiCel = newSprite:newCel(uiLayer, 1, uiImageCel, Point(0, 0))
    uiImage:close()

    -- Each member: a folder of their own (see drawMemberPanels)
    for memberIndex, member in ipairs(party.members) do
        drawMemberPanels(newSprite, member, memberIndex)
    end

    -- Cycle number
    drawTextOnLayer(uiLayer, "Cycle " .. currentCycle, 227, 9, "centre")   -- 5 further right than before, for the 9 x 9 minimap frame

    -- Location label
    drawTextOnLayer(uiLayer, currentLocation, 38, 48, "centre")   -- 4 right and 6 down from before, for the 9 x 9 minimap frame

    --------------------------------------------------------------------------------------------------------------------------------

    -- Minimap

    --[[
        A	        B	        C	        D	        E	        F	        G	        H
    1	(36, 8)	    (40, 10)	(44, 12)	(48, 14)	(52, 16)	(56, 18)	(60, 20)	(64, 22)
    2	(32, 10)	(36, 12)	(40, 14)	(44, 16)	(48, 18)	(52, 20)	(56, 22)	(60, 24)
    3	(28, 12)	(32, 14)	(36, 16)	(40, 18)	(44, 20)	(48, 22)	(52, 24)	(56, 26)
    4	(24, 14)	(28, 16)	(32, 18)	(36, 20)	(40, 22)	(44, 24)	(48, 26)	(52, 28)
    5	(20, 16)	(24, 18)	(28, 20)	(32, 22)	(36, 24)	(40, 26)	(44, 28)	(48, 30)
    6	(16, 18)	(20, 20)	(24, 22)	(28, 24)	(32, 26)	(36, 28)	(40, 30)	(44, 32)
    7	(12, 20)	(16, 22)	(20, 24)	(24, 26)	(28, 28)	(32, 30)	(36, 32)	(40, 34)
    8	(8, 22)	    (12, 24)	(16, 26)	(20, 28)	(24, 30)	(28, 32)	(32, 34)	(36, 36)
    ]]

    -- Player maps stored at "C:\Users\Admin\Pictures\aseprite\lua testing\player maps" .. playerName .. ".csv"
    -- Read map and draw explored node image at explored node positions, and current node at current position, "currentLocation"
    -- Explored node: "C:\Users\Admin\Pictures\aseprite\lua testing\ui\node explored.png"
    -- Current node: "C:\Users\Admin\Pictures\aseprite\lua testing\ui\node current.png"

    --------------------------------------------------------------------------------------------------------------------------------

    -- Create the minimap base layer
    local minimapLayer = newSprite:newLayer()
    minimapLayer.name = "Minimap"
    minimapLayer.stackIndex = #newSprite.layers + 1  -- Topmost layer

    -- Load minimap icons
    local exploredImagePath = "C:\\Users\\Admin\\Pictures\\aseprite\\lua testing\\ui\\node explored.png"
    local currentImagePath = "C:\\Users\\Admin\\Pictures\\aseprite\\lua testing\\ui\\node current.png"

    local exploredImage, exploredImageCel = loadImage(exploredImagePath)
    local currentImage, currentImageCel = loadImage(currentImagePath)

    -- Mapping for coordinate positions (A1, B1, C1... up to the size of the map)
    -- Each step along a letter moves a node 4 right and 2 down; each step along a number moves it 4 left and 2 down. So any size of map follows
    -- from the first node (A1) and the size, and the nodes of an 8 x 8 map are exactly where they always were.
    --local function nodePosition(number, letter) return 36 - 4 * (number - 1) + 4 * (letter - 1), 8 + 2 * (number - 1) + 2 * (letter - 1) end
    local function nodePosition(number, letter) return 40 - 4 * (number - 1) + 4 * (letter - 1), 8 + 2 * (number - 1) + 2 * (letter - 1) end

    -- Every member's map is read, and a node is drawn as explored if ANY of them has explored it (players who join up share what they have
    -- found), once, on its own layer, row by row. For a single player this is just their own map, as it always was.
    local exploredNodes = {}
    local lastRow, lastCol = 0, 0
    for _, member in ipairs(party.members) do
        local memberMapPath = "C:\\Users\\Admin\\Pictures\\aseprite\\lua testing\\player maps\\" .. rtrim(member["Name"]) .. ".csv"
        local file = io.open(memberMapPath, "r")
        if file then
            local mapRows = parseCSV(file:read("*a"))
            file:close()
            for row, cells in ipairs(mapRows) do
                for col, cell in ipairs(cells) do
                    if cell == "explored" then
                        exploredNodes[row] = exploredNodes[row] or {}
                        exploredNodes[row][col] = true
                        if row > lastRow then lastRow = row end
                        if col > lastCol then lastCol = col end
                    end
                end
            end
        end
    end
    for row = 1, lastRow do
        for col = 1, lastCol do
            if exploredNodes[row] and exploredNodes[row][col] then
                local nodeX, nodeY = nil, nil
                if row <= mapSize and col <= mapSize then nodeX, nodeY = nodePosition(row, col) end  -- Map cell to correct coordinates
                if nodeX then
                    -- Create a new layer for each explored node
                    local exploredLayer = newSprite:newLayer()
                    exploredLayer.name = "Explored " .. row .. col
                    exploredLayer.stackIndex = #newSprite.layers + 1  -- Put it on the topmost layer

                    -- Create a cel for the explored node on the new layer
                    newSprite:newCel(exploredLayer, 1, exploredImageCel, Point(nodeX, nodeY))
                else
                    reportOnce("A map has an explored node outside the " .. mapSize .. " x " .. mapSize .. " grid (row " .. row .. ", column " .. col .. "), so it is not drawn")
                end
            end
        end
    end
    
    -- Function to turn currentLocation string into coords
    local function getCoordinates(reference)
        if #reference ~= 2 then
            return nil, "Invalid reference format. Must be two characters."
        end

        local column = string.upper(string.sub(reference, 1, 1))
        local row = tonumber(string.sub(reference, 2, 2))

        if not row or row < 1 or row > mapSize then
            return nil, "Invalid row number. Must be between 1 and " .. mapSize .. "."
        end

        local columnNumber = string.byte(column) - string.byte("A") + 1

        if columnNumber < 1 or columnNumber > mapSize then
            return nil, "Invalid column letter. Must be between A and " .. string.char(string.byte("A") + mapSize - 1) .. "."
        end

        return nodePosition(row, columnNumber)
    end
    
    local x, y = getCoordinates(currentLocation)

    -- Draw the current node image
    local currentNodeCel = newSprite:newCel(minimapLayer, 1, currentImageCel, Point(x, y))

    -- Clean up images
    exploredImage:close()
    currentImage:close()

    -------------------------------------------------------------------------------------------------------------------------------

    -- Save the new sprite as a .ase file
    -- The file is named "<name> <location> Cycle <number>.ase", the number being the "Cycle" column of the player the picture is for (the same
    -- number the picture prints). A blank Cycle leaves the "Cycle ..." part off rather than naming the file "Cycle .ase".
    local cycleTag = rtrim(tostring(currentCycle or "")):gsub("^%s+", ""):gsub('[\\/:*?"<>|]', "-")
    if cycleTag ~= "" then cycleTag = " Cycle " .. cycleTag end
    local outputFilename = "C:\\Users\\Admin\\Pictures\\aseprite\\lua testing\\cycle images\\" .. party.fileName .. " " .. currentLocation .. cycleTag .. ".ase"
    local outputFilenameResize = "C:\\Users\\Admin\\Pictures\\aseprite\\lua testing\\cycle images\\" .. party.fileName .. " " .. currentLocation .. cycleTag .. ".png"
    if drawPlacementMarkers then
        drawPlacementMarkerLayer(newSprite, parentGroup)
    end

    newSprite:saveAs(outputFilename)

    local copy = Sprite(newSprite)
    copy:resize(960, 480)
    copy:saveCopyAs(outputFilenameResize)

    -- Close all cached images
    for _, imageData in pairs(imageCache) do
        imageData.image:close()
    end

    app.refresh()
end

printPlacementSummary()
