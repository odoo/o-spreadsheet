Confirmed regression

Grand-total column absorbed into the last header span in the PIVOT dialog (pivot_html_renderer.ts:243-249). With ≥2 column group-bys, the depth-0 line is [Alice, undefined, Bob, undefined, undefined] — the trailing undefined is the grand-total column, which only gets a header at grandTotalDepth = depthCount - 1. current.at(-1).span++ treats it as a covered cell and extends Bob over it.

Measured, 2 customers × 2 years × 1 measure:

parent: [('2','Alice'), ('2','Bob')] ← Total column simply uncovered
HEAD: [('2','Alice'), ('3','Bob')] ← Bob now spans the Total column

The existing snapshot only covers a single-level pivot, so nothing catches it. The fix is to distinguish "covered by the header on my left" from "no header at this depth" — the axis knows which, the renderer can't guess. Easiest is to emit a filler cell when the group at that index is a different leaf than the one owning current.at(-1).
