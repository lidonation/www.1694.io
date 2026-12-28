# Decorative shell transfers (#432)

Superseded on 28 December 2026: the shell artwork (`bgorange`, `bgblue`) is
removed, with its component, encoder, lab runner and tests.

The images sat at `z-index: -10`, behind the opaque page background, so no
visitor saw them. Hiding them changed no pixel on Home, the DRep directory, the
AI agents page or the action list, at 412, 1440 and 2200 pixels wide, in either
theme. Each page still downloaded about 145 KiB for them, and PageSpeed took one
as the largest contentful paint.

Artwork that returns must be visible above the page background and small enough
on phones. The proxy still treats `.avif` addresses as files.
