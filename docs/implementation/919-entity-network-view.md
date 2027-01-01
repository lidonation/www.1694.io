# The network view of the entity directory (#919)

The third view of the directory, at `?view=network`. The rules come from the [spec](../specs/911-entity-directory-views.md), and the data from [`GET /entities/network`](918-entity-network-api.md).

## What loads when

The cards and the table load nothing of the network. Opening it loads, in this order:

1. `network/loadNetwork.ts`: the request, the filters and the list.
2. Only for the picture: `network/NetworkPicture.tsx`, and a Web Worker that finds the places with `d3-force`.

So a phone, which opens the list first, never loads the drawing code unless the reader asks for the picture. If the request or the first part fails, the directory's own error shows, with "Try again". If only the picture fails, its panel says so and the list still works. Without Web Workers the page finds the places itself.

`pnpm test:entity-network-bundle` fails if the cards or the table load any of this, or if the network adds more than 30 KB compressed.

## Places

`networkLayout.ts` works from the nodes and links alone. Funding sources have fixed places, and the others start from a number made from their ID. So the order of the reply, the currency, the filters and the time change nothing. The whole network is placed once, and a filter only hides parts of it. There are two layouts: a wide one from 768 px, and a tall one for a phone.

## Moving the picture

| With         | Move        | Zoom                                    | Move a node                                               |
| ------------ | ----------- | --------------------------------------- | --------------------------------------------------------- |
| Mouse or pen | Drag        | Ctrl or ⌘ and the wheel, or the buttons | Drag it. It stays until "Return to the start" or a reload |
| Touch        | Two fingers | Two fingers, or the buttons             | No, because one finger scrolls the page                   |
| Keyboard     | Arrow keys  | Plus and minus, and 0 for the start     | No                                                        |

A zoom takes 200 ms, or no time for a reader who asks for reduced motion.

## List

It has every node and link of the picture: a group for each funding source, then related entities, people, and entities without a link. A test compares it with the picture. Each relationship and role links to its source.

## Not here yet

Selecting a node, its details, a search that moves the picture, and the filters for source, link, people and year are #920. Until then a search leaves the matches and what they are linked to.

## Speed

Measured on 1 January 2027 with a production build, 375 nodes and 497 links, in headless Chromium at 375 px with the page's processor slowed four times. That is not a real phone; #921 measures one.

| What                                                    | Measured                                                                                                                        | Limit  |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ------ |
| JavaScript added                                        | 17 KB with the worker                                                                                                           | 30 KB  |
| Picture ready after the data arrives                    | 0.3 s, but this test does not slow the worker. Finding the places takes it 0.2 s, so about 1 s on a processor four times slower | 2.5 s  |
| Longest block of the page                               | 87 ms                                                                                                                           | 200 ms |
| A frame while panning with two fingers, 95th percentile | 17 ms                                                                                                                           | 40 ms  |
