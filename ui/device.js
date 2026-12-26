// Which layout are we in? These match the media queries in style.css, so
// change them in both places.

const query = q => window.matchMedia(q)

// Anything driven by a finger, plus narrow windows: shows the edit bar
export const touchUI = query('(pointer: coarse), (max-width: 760px)')

// Phones in either orientation: the toolbar folds into a menu
export const compactUI = query('(max-width: 760px), (pointer: coarse) and (max-width: 950px) and (max-height: 500px)')
