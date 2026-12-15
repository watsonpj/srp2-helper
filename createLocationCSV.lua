local spriteWidth = 280
local spriteHeight = 200
local gridWidth = 7
local gridHeight = 7
local startX = 100
local startY = 0
local offsetX = 18
local offsetY = 10

-- Function to load a random decoration image from a given directory
local function chooseRandomDecorationImage(dirPath)
    local decorationFiles = app.fs.listFiles(dirPath)
    local randomIndex = math.random(1, #decorationFiles)
    local randomFilename = decorationFiles[randomIndex]
    -- local decorationImagePath = dirPath .. randomFilename -- This returns the full path. Let's exclude dirPath and return the file name to make the CSV more human-facing
    local decorationImagePath = randomFilename
    return decorationImagePath
end

-- Create the combobox UI
local dlg = Dialog("Select Tile Type")
dlg:combobox{
    id = "tileType",
    label = "Tile Type",
    options = {"Cliffs", "Coast", "Dunes", "Field", "Forest", "Marsh", "River", "Ruins"}
}
dlg:button{id = "ok", text = "OK"}
dlg:show()

-- Get the selected tile type
local data = dlg.data
local selectedTileImages
local oceanTileImages
local decorationBorderDirPath
local decorationTileDirPath

-- Load the tile images based on the selected tile type
noTilePath = "no tile.png"
blankAPath = "blank a.png"
blankBPath = "blank b.png"
blankCPath = "blank c.png"

-- Cliffs
if data.tileType == "Cliffs" then
    cliffsAPath = "cliffs a.png"
    cliffsBPath = "cliffs b.png"
    cliffsCPath = "cliffs c.png"
    cliffsDPath = "cliffs d.png"
    cliffsEPath = "cliffs e.png"
    cliffsFPath = "cliffs f.png"
    cliffsGPath = "cliffs g.png"
    cliffsHPath = "cliffs h.png"
    cliffsIPath = "cliffs i.png"

    selectedTileImages = {
        blankAPath, blankAPath, blankAPath, blankAPath, blankAPath, blankAPath, blankAPath,
        cliffsAPath, cliffsBPath, cliffsCPath, cliffsDPath, cliffsEPath, cliffsFPath, cliffsGPath, cliffsHPath, cliffsIPath
    }

    decorationBorderImages = {
        "none.png",
        "cliff wall 1.png", "cliff wall 2.png"
    }
    decorationTileImages = {
        "none.png", "none.png", "none.png", "none.png", "none.png", "none.png", "none.png", "none.png", 
        "grass 1 a.png", "grass 1 b.png", "grass 1 c.png", "grass 1 d.png",
        "grey rock 1.png", "grey rock 4.png", 
        "tuber 1 a.png", "tuber 1 b.png", "tuber 1 c.png",
        "tuber 4 a.png", "tuber 4 b.png", "tuber 4 d.png", "tuber 4 d.png",
        "tuber 5 a.png"
    }

    decorationBorderDirPath = "C:\\Users\\Admin\\Pictures\\aseprite\\lua testing\\decorations\\cliffs\\border\\"
    decorationTileDirPath = "C:\\Users\\Admin\\Pictures\\aseprite\\lua testing\\decorations\\cliffs\\tile\\"

-- Coast
elseif data.tileType == "Coast" then
    sandAPath = "sand a.png"
    sandBPath = "sand b.png"
    sandCPath = "sand c.png"
    sandDPath = "sand d.png"
    sandEPath = "sand e.png"
    sandFPath = "sand f.png"

    oceanAPath = "ocean a.png"
    oceanBPath = "ocean b.png"
    oceanCPath = "ocean c.png"

    selectedTileImages = {
        blankAPath, blankAPath, blankAPath, blankAPath, blankAPath,
        sandAPath, sandBPath, sandCPath, sandDPath, sandEPath, sandFPath
    }
    oceanTileImages = {oceanAPath, oceanBPath, oceanCPath}

    decorationBorderImages = {
        "none.png",
        "grass 1 a.png", "grass 1 b.png", "grass 1 c.png", "grass 1 d.png",
        "grass 2 a.png", "grass 2 b.png", "grass 2 c.png", "grass 2 d.png",
    }
    decorationTileImages = {
        "none.png",
        "driftwood 1.png",
        "shell 1.png", "shell 2.png", "shell 3.png", "shell 4.png",
        "starfish 1.png"
    }

    decorationOceanBorderImages = {
        "none.png"
    }
    decorationOceanTileImages = {
        "none.png",
        "ocean rock 1.png", "ocean rock 2.png", "ocean rock 3.png", "ocean rock 4.png",
    }

    decorationBorderDirPath = "C:\\Users\\Admin\\Pictures\\aseprite\\lua testing\\decorations\\beach\\border\\"
    decorationTileDirPath = "C:\\Users\\Admin\\Pictures\\aseprite\\lua testing\\decorations\\beach\\tile\\"
    
-- Dunes
elseif data.tileType == "Dunes" then
    dunesAPath = "dune a.png"
    dunesBPath = "dune b.png"
    dunesCPath = "dune c.png"
    dunesDPath = "dune d.png"
    dunesEPath = "dune e.png"
    dunesFPath = "dune f.png"

    selectedTileImages = {
        blankAPath, blankAPath, blankAPath, blankAPath, blankAPath,
        dunesAPath, dunesBPath, dunesCPath, dunesDPath, dunesEPath, dunesFPath
    }

    decorationBorderImages = {
        "none.png", "none.png", "none.png", "none.png",
        "cactus 1 a.png", "cactus 1 b.png", "cactus 1 c.png", "cactus 1 d.png",
        "cactus 2 a.png", "cactus 2 b.png", "cactus 2 c.png", "cactus 2 d.png",
        "brown rock 1.png", "brown rock 2.png", "brown rock 3.png", "brown rock 4.png",
        "red rock 1.png", "red rock 2.png", "red rock 3.png", "red rock 4.png"
    }
    decorationTileImages = {
        "none.png", "none.png", "none.png", "none.png",
        "brown rock 1.png", "brown rock 4.png",
        "red rock 1.png", "red rock 4.png"
    }

    decorationBorderDirPath = "C:\\Users\\Admin\\Pictures\\aseprite\\lua testing\\decorations\\dunes\\border\\"
    decorationTileDirPath = "C:\\Users\\Admin\\Pictures\\aseprite\\lua testing\\decorations\\dunes\\tile\\"
    
-- Field
elseif data.tileType == "Field" then
    fieldAPath = "field a.png"
    fieldBPath = "field b.png"
    fieldCPath = "field c.png"
    fieldDPath = "field d.png"
    fieldEPath = "field e.png"

    selectedTileImages = {
        blankAPath, blankAPath, blankAPath,
        fieldAPath, fieldBPath, fieldCPath, fieldDPath, fieldEPath
    }

    decorationBorderImages = {
        "none.png",
        "grass 1 a.png", "grass 1 b.png", "grass 1 c.png", "grass 1 d.png",
        "brown rock 1.png", "brown rock 2.png", "brown rock 3.png", "brown rock 4.png", 
        "grey rock 1.png", "grey rock 2.png", "grey rock 3.png", "grey rock 4.png",
    }
    decorationTileImages = {
        "none.png",
        "brown rock 1.png", "brown rock 4.png", 
        "grey rock 1.png", "grey rock 4.png",
    }

    decorationBorderDirPath = "C:\\Users\\Admin\\Pictures\\aseprite\\lua testing\\decorations\\field\\border\\"
    decorationTileDirPath = "C:\\Users\\Admin\\Pictures\\aseprite\\lua testing\\decorations\\field\\tile\\"
    
-- Forest
elseif data.tileType == "Forest" then
    forestAPath = "forest a.png"
    forestBPath = "forest b.png"
    forestCPath = "forest c.png"
    forestDPath = "forest d.png"
    forestEPath = "forest e.png"

    selectedTileImages = {
        blankAPath, blankAPath, blankAPath, blankAPath,
        forestAPath, forestBPath, forestCPath, forestDPath, forestEPath
    }

    decorationBorderImages = {
        "none.png",
        "bramble 1 a.png", "bramble 1 b.png", "bramble 1 c.png", "bramble 1 d.png",
        "brown rock 1.png", "brown rock 2.png", "brown rock 3.png", "brown rock 4.png", 
        "grey rock 1.png", "grey rock 2.png", "grey rock 3.png", "grey rock 4.png",
    }
    decorationTileImages = {
        "none.png",
        "brown rock 1.png", "brown rock 4.png", 
        "grey rock 1.png", "grey rock 4.png",
    }

    decorationBorderDirPath = "C:\\Users\\Admin\\Pictures\\aseprite\\lua testing\\decorations\\forest\\border\\"
    decorationTileDirPath = "C:\\Users\\Admin\\Pictures\\aseprite\\lua testing\\decorations\\forest\\tile\\"

-- Marsh
elseif data.tileType == "Marsh" then
    marshAPath = "marsh a.png"
    marshBPath = "marsh b.png"
    marshCPath = "marsh c.png"
    marshDPath = "marsh d.png"
    marshEPath = "marsh e.png"
    marshFPath = "marsh f.png"
    marshGPath = "marsh g.png"

    selectedTileImages = {
        blankAPath, blankAPath, blankAPath, blankAPath,
        marshAPath, marshBPath, marshCPath, marshDPath,
    }
    borderTileImages = {
        blankAPath,
        marshEPath, marshFPath, marshGPath, marshFPath, marshGPath,
    }

    decorationBorderImages = {
        "none.png",
        "grass 1 a.png", "grass 1 b.png", "grass 1 c.png", "grass 1 d.png",
        "grass 2 a.png", "grass 2 b.png", "grass 2 c.png", "grass 2 d.png",
    }
    decorationTileImages = {
        "none.png"
    }

    decorationBorderDirPath = "C:\\Users\\Admin\\Pictures\\aseprite\\lua testing\\decorations\\marsh\\border\\"
    decorationTileDirPath = "C:\\Users\\Admin\\Pictures\\aseprite\\lua testing\\decorations\\marsh\\tile\\"

-- River
elseif data.tileType == "River" then
    riverAPath = "river a.png"
    riverBPath = "river b.png"
    riverCPath = "river c.png"
    riverDPath = "river d.png"
    riverEPath = "river e.png"
    riverFPath = "river f.png"
    riverGPath = "river g.png"
    riverHPath = "river h.png"
    riverIPath = "river i.png"

    selectedTileImages = {
        blankAPath, blankAPath, blankAPath, blankAPath,
        riverAPath, riverBPath, riverCPath, riverDPath, riverEPath
    }
    bankTileImages = {
        blankAPath,
        riverDPath, riverEPath
    }
    riverTileImages = {riverFPath, riverGPath, riverHPath, riverIPath}

    decorationBorderImages = {
        "none.png",
        "tuber 1 a.png", "tuber 1 b.png", "tuber 1 c.png",
        "tuber 4 a.png", "tuber 4 b.png", "tuber 4 c.png", "tuber 4 d.png",
        "tuber 5 a.png",
    }
    decorationTileImages = {
        "none.png"
    }
    
    decorationRiverBorderImages = {
        "none.png"
    }
    decorationRiverTileImages = {
        "none.png",
        "river rock 1.png", "river rock 2.png", "river rock 3.png", "river rock 4.png",
    }

    decorationBorderDirPath = "C:\\Users\\Admin\\Pictures\\aseprite\\lua testing\\decorations\\river\\border\\"
    decorationTileDirPath = "C:\\Users\\Admin\\Pictures\\aseprite\\lua testing\\decorations\\river\\tile\\"

-- Ruins
elseif data.tileType == "Ruins" then
    brickAPath = "brick a.png"
    brickBPath = "brick b.png"
    brickCPath = "brick c.png"
    brickDPath = "brick d.png"
    brickEPath = "brick e.png"
    brickFPath = "brick f.png"
    brickGPath = "brick g.png"
    brickHPath = "brick h.png"
    brickIPath = "brick i.png"

    selectedTileImages = {
        blankAPath, blankAPath, blankAPath, blankAPath, blankAPath,
        brickAPath, brickBPath, brickCPath, brickDPath, brickEPath, brickFPath, brickGPath, brickHPath, brickIPath, 
    }

    decorationBorderImages = {
        "none.png", "none.png", "none.png", "none.png", "none.png", "none.png", "none.png", "none.png", "none.png",
        "grass 1 a.png", "grass 1 b.png", "grass 1 c.png", "grass 1 d.png",
        "tuber 1 a.png", "tuber 1 b.png", "tuber 1 c.png",
        "tuber 3 a.png", "tuber 3 b.png", "tuber 3 c.png", "tuber 3 d.png",
        "tuber 4 a.png", "tuber 4 b.png", "tuber 4 c.png", "tuber 4 d.png",
        "tuber 5 a.png",
        "structure 1.png", "structure 2.png", "structure 3.png", "structure 4.png", "structure 5.png", "structure 6.png", 
    }
    decorationTileImages = {
        "none.png", "none.png", "none.png", "none.png", "none.png", "none.png", "none.png", "none.png", "none.png", "none.png", 
        "grass 1 a.png", "grass 1 b.png", "grass 1 c.png", "grass 1 d.png",
        "brown rock 1.png", "brown rock 4.png", 
        "grey rock 1.png", "grey rock 4.png",
        "structure 2.png", "structure 3.png", "structure 4.png", 
    }

    decorationBorderDirPath = "C:\\Users\\Admin\\Pictures\\aseprite\\lua testing\\decorations\\ruins\\border\\"
    decorationTileDirPath = "C:\\Users\\Admin\\Pictures\\aseprite\\lua testing\\decorations\\ruins\\tile\\"

end

-- Create a list to hold the CSV data
local csvData = {}

-- Function to write the CSV file
local function writeCSV(filename, data)
    local file, err = io.open(filename, "w")
    if not file then
        print("Error opening file: " .. err)
        return false
    end

    file:write("TileLabel,TileType,TileImage,DecorationBorderImage,DecorationTileImage\n")

    for _, row in ipairs(data) do
        file:write(table.concat(row, ",") .. "\n")
    end

    file:close()
    return true
end

-- Choose the images in a 7x7 grid and collect CSV data
for row = 0, gridHeight - 1 do
    local rowStartX = startX - row * offsetX
    
    for col = 0, gridWidth - 1 do
        local x = rowStartX + col * offsetX
        local y = startY + row * offsetY + col * offsetY
        
        -- Determine the tile label
        local tileLabel = string.char(col + 65) .. (row + 1)
        
        -- Create variables to hold the filenames for the current tile, and border and tile decorations
        local tileImagePath
        local decorationBorderImage = "none.png"
        local decorationTileImage = "none.png"

        -- Determine tile image path based on the selected tile type

        -- Cliffs
        if data.tileType == "Cliffs" then
            if tileLabel == "A1" or tileLabel == "A7" or
               tileLabel == "G1" or tileLabel == "G7" then
                tileImagePath = noTilePath
                tileType = data.tileType
            elseif tileLabel == "A2" or tileLabel == "A6" or
                   tileLabel == "B1" or tileLabel == "B7" or
                   tileLabel == "F1" or tileLabel == "F7" or
                   tileLabel == "G2" or tileLabel == "G6" then
                tileImagePath = blankCPath
                tileType = data.tileType
            elseif tileLabel == "A3" or tileLabel == "A5" or
                   tileLabel == "C1" or tileLabel == "C7" or
                   tileLabel == "E1" or tileLabel == "E7" or
                   tileLabel == "G3" or tileLabel == "G5" then
                tileImagePath = blankBPath
                tileType = data.tileType
            else
                local randomIndex = math.random(1, #selectedTileImages)
                tileImagePath = selectedTileImages[randomIndex]
                tileType = data.tileType
            end
            
            if col == 0 then
                if tileLabel ~= "A7" then
                    local randomIndex = math.random(1, #decorationBorderImages)
                    decorationBorderImage = decorationBorderImages[randomIndex]
                end
            else
                local randomIndex = math.random(1, #decorationTileImages)
                decorationTileImage = decorationTileImages[randomIndex]
            end

        -- Coast
        elseif data.tileType == "Coast" then
            if tileLabel == "A1" or tileLabel == "A7" or
               tileLabel == "G1" or tileLabel == "G7" then
                tileImagePath = noTilePath
                tileType = data.tileType
            elseif tileLabel == "A2" or tileLabel == "A6" or
                   tileLabel == "B1" or tileLabel == "B7" or
                   tileLabel == "F1" or tileLabel == "F7" or
                   tileLabel == "G2" or tileLabel == "G6" then
                tileImagePath = blankCPath
                tileType = data.tileType
            elseif tileLabel == "A3" or tileLabel == "A5" or
                   tileLabel == "C1" or tileLabel == "C7" or
                   tileLabel == "E1" or tileLabel == "E7" or
                   tileLabel == "G3" or tileLabel == "G5" then
                tileImagePath = blankBPath
                tileType = data.tileType
            elseif col == 5 or col == 6 then
                local randomIndex = math.random(1, #oceanTileImages)
                tileImagePath = oceanTileImages[randomIndex]
                tileType = "Ocean"
            else
                local randomIndex = math.random(1, #selectedTileImages)
                tileImagePath = selectedTileImages[randomIndex]
                tileType = data.tileType
            end
            
            -- Ocean tile decoration
            if col == 5 or col == 6 then
                if math.random(10) > 7 then
                    local randomIndex = math.random(1, #decorationOceanTileImages)
                    decorationTileImage = decorationOceanTileImages[randomIndex]
                end

            -- Beach border decoration
            elseif row == 0 or col == 0 then
                if row ~= 6 and col ~= 6 then
                    if math.random(10) > 5 then
                        local randomIndex = math.random(1, #decorationBorderImages)
                        decorationBorderImage = decorationBorderImages[randomIndex]
                    end
                end

            -- Beach tile decoration
            elseif row ~= 6 then
                if math.random(10) > 7 then
                    local randomIndex = math.random(1, #decorationTileImages)
                    decorationTileImage = decorationTileImages[randomIndex]
                end
            end

        -- Dunes
        elseif data.tileType == "Dunes" then
            if tileLabel == "A1" or tileLabel == "A7" or
               tileLabel == "G1" or tileLabel == "G7" then
                tileImagePath = noTilePath
                tileType = data.tileType
            elseif tileLabel == "A2" or tileLabel == "A6" or
                   tileLabel == "B1" or tileLabel == "B7" or
                   tileLabel == "F1" or tileLabel == "F7" or
                   tileLabel == "G2" or tileLabel == "G6" then
                tileImagePath = blankCPath
                tileType = data.tileType
            elseif tileLabel == "A3" or tileLabel == "A5" or
                   tileLabel == "C1" or tileLabel == "C7" or
                   tileLabel == "E1" or tileLabel == "E7" or
                   tileLabel == "G3" or tileLabel == "G5" then
                tileImagePath = blankBPath
                tileType = data.tileType
            else
                local randomIndex = math.random(1, #selectedTileImages)
                tileImagePath = selectedTileImages[randomIndex]
                tileType = data.tileType
            end
            
            if row == 0 or col == 0 then
                local randomIndex = math.random(1, #decorationBorderImages)
                decorationBorderImage = decorationBorderImages[randomIndex]
            else
                local randomIndex = math.random(1, #decorationTileImages)
                decorationTileImage = decorationTileImages[randomIndex]
            end

        -- Marsh
        elseif data.tileType == "Marsh" then
            if tileLabel == "A1" or tileLabel == "A7" or
                tileLabel == "G1" or tileLabel == "G7" then
                tileImagePath = noTilePath
                tileType = data.tileType
            elseif tileLabel == "A2" or tileLabel == "A6" or
                    tileLabel == "B1" or tileLabel == "B7" or
                    tileLabel == "F1" or tileLabel == "F7" or
                    tileLabel == "G2" or tileLabel == "G6" then
                tileImagePath = blankCPath
                tileType = data.tileType
            elseif tileLabel == "A3" or tileLabel == "A5" or
                    tileLabel == "C1" or tileLabel == "C7" or
                    tileLabel == "E1" or tileLabel == "E7" or
                    tileLabel == "G3" or tileLabel == "G5" then
                tileImagePath = blankBPath
                tileType = data.tileType
            elseif row == 1 and col == 1
                or row == 1 and col == 2
                or row == 1 and col == 4
                or row == 1 and col == 5
                or row == 2 and col == 1
                or row == 4 and col == 1
                or row == 4 and col == 5
                or row == 5 and col == 1
                or row == 5 and col == 2
                or row == 5 and col == 4
                or row == 5 and col == 5 then
                local randomIndex = math.random(1, #borderTileImages)
                tileImagePath = borderTileImages[randomIndex]
                tileType = data.tileType
            else
                local randomIndex = math.random(1, #selectedTileImages)
                tileImagePath = selectedTileImages[randomIndex]
                tileType = data.tileType
            end
            
            if row == 0 or col == 0 then
                local randomIndex = math.random(1, #decorationBorderImages)
                decorationBorderImage = decorationBorderImages[randomIndex]
            else
                local randomIndex = math.random(1, #decorationTileImages)
                decorationTileImage = decorationTileImages[randomIndex]
            end

        -- River
        elseif data.tileType == "River" then
            if tileLabel == "A1" or tileLabel == "A7" or
                tileLabel == "G1" or tileLabel == "G7" then
                tileImagePath = noTilePath
                tileType = data.tileType
            elseif tileLabel == "A2" or tileLabel == "A6" or
                    tileLabel == "B1" or tileLabel == "B7" or
                    tileLabel == "F1" or tileLabel == "F7" or
                    tileLabel == "G2" or tileLabel == "G6" then
                tileImagePath = blankCPath
                tileType = data.tileType
            elseif tileLabel == "A3" or tileLabel == "A5" or
                    tileLabel == "C1" or tileLabel == "C7" or
                    tileLabel == "E1" or tileLabel == "E7" or
                    tileLabel == "G3" or tileLabel == "G5" then
                tileImagePath = blankBPath
                tileType = data.tileType
            elseif row == 4 then
                local randomIndex = math.random(1, #bankTileImages)
                tileImagePath = bankTileImages[randomIndex]
                tileType = data.tileType
            elseif row == 5 or row == 6 then
                local randomIndex = math.random(1, #riverTileImages)
                tileImagePath = riverTileImages[randomIndex]
                tileType = "Ocean"
            else
                local randomIndex = math.random(1, #selectedTileImages)
                tileImagePath = selectedTileImages[randomIndex]
                tileType = data.tileType
            end
            
            -- River tile decoration
            if row == 5 or row == 6 then
                if math.random(10) > 7 then
                    local randomIndex = math.random(1, #decorationRiverTileImages)
                    decorationTileImage = decorationRiverTileImages[randomIndex]
                end

            -- Grass border decoration
            elseif row == 0 or col == 0 then
                if row ~= 6 and col ~= 6 then
                    if math.random(10) > 5 then
                        local randomIndex = math.random(1, #decorationBorderImages)
                        decorationBorderImage = decorationBorderImages[randomIndex]
                    end
                end

            -- Grass tile decoration
            elseif row ~= 6 then
                if math.random(10) > 7 then
                    local randomIndex = math.random(1, #decorationTileImages)
                    decorationTileImage = decorationTileImages[randomIndex]
                end
            end

        -- Other
        else
            if tileLabel == "A1" or tileLabel == "A7" or
               tileLabel == "G1" or tileLabel == "G7" then
                tileImagePath = noTilePath
                tileType = data.tileType
            elseif tileLabel == "A2" or tileLabel == "A6" or
                   tileLabel == "B1" or tileLabel == "B7" or
                   tileLabel == "F1" or tileLabel == "F7" or
                   tileLabel == "G2" or tileLabel == "G6" then
                tileImagePath = blankCPath
                tileType = data.tileType
            elseif tileLabel == "A3" or tileLabel == "A5" or
                   tileLabel == "C1" or tileLabel == "C7" or
                   tileLabel == "E1" or tileLabel == "E7" or
                   tileLabel == "G3" or tileLabel == "G5" then
                tileImagePath = blankBPath
                tileType = data.tileType
            else
                local randomIndex = math.random(1, #selectedTileImages)
                tileImagePath = selectedTileImages[randomIndex]
                tileType = data.tileType
            end
            
            if row == 0 or col == 0 then
                local randomIndex = math.random(1, #decorationBorderImages)
                decorationBorderImage = decorationBorderImages[randomIndex]
            else
                local randomIndex = math.random(1, #decorationTileImages)
                decorationTileImage = decorationTileImages[randomIndex]
            end
        end 
        
        -- D4 is the centre tile, where an NPC or point of interest goes (its name is typed into this cell afterwards: the cycle images and the
        -- message page both read it). A random decoration there would be mistaken for one, so it starts empty.
        if tileLabel == "D4" then
            decorationTileImage = "none.png"
        end

        -- Add row data to CSV data table
        --table.insert(csvData, {tileLabel, data.tileType, tileImagePath, decorationBorderImagePath, decorationTileImagePath})
        table.insert(csvData, {tileLabel, tileType, tileImagePath, decorationBorderImage, decorationTileImage})
    end
end

-- Write the CSV file
local csvFilename = "C:\\Users\\Admin\\Pictures\\aseprite\\lua testing\\output\\location_data.csv"
if writeCSV(csvFilename, csvData) then
    print("CSV file written successfully: " .. csvFilename)
else
    print("Failed to write CSV file")
end