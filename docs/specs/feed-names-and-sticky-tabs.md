# DRep names in delegation moves, back to top, sticky tabs, rationale list

## Requirements

1. **Names.** "Moved to" and "Moved from" on a DRep's Timeline show the other DRep's published name, linked to its page, with its ADA Handle beside it when one is known. A DRep without a readable name says so once, instead of repeating its ID. A failed name read never fails the Timeline.
2. **Back to top.** `/cardano-governance-pulse` and the DRep Timeline show a "Back to top of list" button once the list's top is half a screen above the view. It scrolls to the top of the list, not the page, honours reduced motion, and moves keyboard focus to the list.
3. **Sticky tabs.** The section tabs on every DRep page and on Analytics stay at the top of the screen while scrolling, including the menu that replaces them on small screens. Everything else that sticks (epoch headings, side columns) sits below them, and focused or linked content is not hidden behind them.
4. **Rationales.** On a governance action, "Expand all" opens every rationale and "Collapse all" closes them; each can still be opened or closed alone, and the choice holds across pages of the list.
5. **Remembered tab.** Votes or Rationales opens as last chosen, on every action, through the app's settings service. An action without rationales opens on Votes.
6. **Names.** A voter's name uses the row's width; an ADA Handle takes space only when there is one.

## Test cases

1. A page's delegation targets carry names; only the entries on the page are looked up; a failed lookup leaves `null`.
2. An unnamed target shows its ID in the link and ID control only.
3. The button is hidden at the top, appears after scrolling, scrolls to the list and focuses it.
4. Both tab bars publish their height; heading clearance and side columns add it; it is removed on unmount.

## Rationales on a governance action

1. The Rationales tab has one "Expand all" / "Collapse all" button. It applies to every page of the list; single cards still open and close on their own.
2. The Votes or Rationales tab a person last chose is kept in the app's settings and opens on the next action. An action without rationales opens on Votes.
3. A DRep's name uses the row's free width before it wraps.
5. Expand all and Collapse all, with one closed on its own between them.
6. The chosen tab is restored on the next action, but not when it has no rationales.
