-- play ID FRACTION | pause | toggle | skip SECONDS
on run argv
	set action to item 1 of argv
	tell application "Music"
		if action is "pause" then
			pause
		else if action is "toggle" then
			playpause
		else if action is "skip" then
			set player position to (player position + (item 2 of argv as integer))
		else if action is "play" then
			set songId to item 2 of argv
			set percent to item 3 of argv as integer
			-- `play` rejects a `whose` reference, so take the song out of the list first.
			set found to (every track of library playlist 1 whose persistent ID is songId)
			if found is {} then error "This song is not in the library any more."
			set theTrack to item 1 of found
			play theTrack with once
			-- The position can only be set once the song has really started.
			repeat 80 times
				delay 0.1
				try
					if persistent ID of current track is songId and player position > 0 then
						if percent > 0 then set player position to (duration of theTrack) * percent / 100
						return "playing"
					end if
				end try
			end repeat
			pause
			error "Music could not play this song."
		end if
	end tell
end run
