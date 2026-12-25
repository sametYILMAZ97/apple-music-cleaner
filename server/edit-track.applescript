-- star ID | unstar ID | delete ID
on run argv
	set action to item 1 of argv
	set songId to item 2 of argv
	tell application "Music"
		set found to (every track of library playlist 1 whose persistent ID is songId)
		if (count of found) is not 1 then error "Expected one song with this ID, but Music has " & (count of found) & "."
		set theTrack to item 1 of found
		if action is "star" then
			set favorited of theTrack to true
		else if action is "unstar" then
			set favorited of theTrack to false
		else if action is "delete" then
			if favorited of theTrack then error "This song still has its star, so I did not delete it."
			delete theTrack
		else
			error "Unknown action."
		end if
	end tell
end run
