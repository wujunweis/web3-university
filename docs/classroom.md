# Inside the study hall

![The editable Blender room seen from above](dollhouse.webp)

Choose **Classroom** in the university navigation. The hall is open to guests. Each study table links to a real course. The server still checks a signed session and enrollment before serving protected material.

| Action | Interaction |
| --- | --- |
| Walk | Click or tap a destination, or use WASD or the arrow keys. A grid search walks around furniture. |
| Open a course | Approach a table and press X or use its prompt. The sidebar also opens courses by title, instructor, category or ID. |
| Find a course | At a glowing guide kiosk, press X to focus the search field. |
| Change view | Use Angle view, Overview and the zoom controls. Reset returns to the entrance. Full window hides the navigation. Press Escape or use the restore control to exit. |
| Visit a recorded viewpoint | Choose a destination in Jump to. Changing locations also restores the follow camera. |
| See the spray effects | Choose **Jump to → Art wall** for the WJW lettering and courtyard fountain. A moving can paints the letters. Water follows arcs into the five basins and forms ripples on impact. |
| Pause motion | Use the upper-right pause button. The initial setting respects reduced motion. Walking and opening lessons remain available while paused. |
| Continue without WebGL 2 | The rendered map and ordinary course list stay available. Retry 3D requests a new context. |

### How the recording informed the layout

The classroom segment at 05:24–05:56 is a moving top-down view. The recording exposes a pixel-art map. It supplies no scene mesh or depth measurements. The reconstruction follows the visible spacing and colors. Heights, hidden edges, the far east wing and the tenth exit are estimates. A “private area” highlights a local interaction. There are no additional participants, live calls or access restrictions between tables.

| Time | Zero-based frame | Location | Visible landmarks |
| --- | --- | --- | --- |
| 05:37.59 | 7427 | West lounge | Green booth, blue couch, doors 1–2 and a tiled path |
| 05:45 | 7590 | Fountain | Large stone pool, rear planters, information panels |
| 05:47 | 7634 | Center aisle | Two rugs, circular desks, direction markings and guide banks |
| 05:50 | 7700 | South garden | Three groups of kiosks and the numbered lower entrances |
| 05:53 | 7766 | South garden | Study booth highlighted while the rest of the room darkens |

The camera pans between overlapping landmarks. In frame 7634 the large fountain is near (457, 121) and serves as the origin. A 20-pixel offset corresponds to one map unit. Increasing screen y points south. The script maps (east, south, height) to Blender (x, −y, z) and glTF (x, y up, z south). The playable extents run from −32.6 to 32.6 east and −4 to 34.2 south. West and south wings use the offset of the same tables in adjoining frames.

![The main aisle at the recorded camera angle](aisle.webp)

### Work with the model

Open [StudyHall.blend](../models/StudyHall.blend) in Blender. The seven collections contain the maple floor, exits, furniture, guide panels, courtyard, gardens and four cameras. Each fixture is an editable mesh colored per vertex. The browser adds the rigged student, two local guides, library shelves, water and spray effects. Guides nod when a visitor approaches. The project includes the final GLB, so the web app can run without Blender.

The [generator](../models/classroom.py) is the reproducible source. From the project directory run the following in a new background Blender process. This regenerates the model and its previews. Save manual Blender edits under another name first.

```sh
blender --background --factory-startup --disable-autoexec --python-exit-code 1 --python models/classroom.py
```

For a standard macOS installation use `/Applications/Blender.app/Contents/MacOS/Blender` in place of `blender`. The generator was tested on Blender 5.3 beta. The base room uses no downloaded assets. The separate character and furniture models are credited below. The source video and the private frame gallery are external to the app.

- [classroom.glb](../public/models/classroom.glb) contains the room geometry. Three.js reads the vertex colors into an unlit material. Re-export manual edits with Y up and active vertex colors.
- [room-map.json](../src/room-map.json) contains the floor rectangles, furniture bounds and 20 interaction areas. Moving a table in Blender alone will leave its collision position unchanged. Update the generator coordinates or the map too.
- [roomScene.ts](../src/roomScene.ts) caps pixel ratio, slows idle rendering, pauses when the tab is hidden and releases resources on exit. The simple block avatar remains available if the student model fails to load. [roomWalk.ts](../src/roomWalk.ts) computes walkable routes. A [flat render](../public/images/room.webp) is available for devices without WebGL.
- [CourseGraph.tsx](../src/CourseGraph.tsx) shows subjects, courses and lessons from the published catalog. Drag or use the arrow keys to rotate. Pick a planet to see the course, or choose **Course list** to find a title when the view is crowded. Lines show course contents and do not imply prerequisites.
- [GraphParticles.tsx](../src/GraphParticles.tsx) draws the star field and moving lights along those links. The pause control stops the effects, and reduced motion starts them paused. The [layout](../src/graphLayout.ts), labels, search and course links work without WebGL.

### Additional models

The [Mini Characters](https://kenney.nl/assets/mini-characters) and [Furniture Kit](https://kenney.nl/assets/furniture-kit) by Kenney are released under [CC0](https://creativecommons.org/publicdomain/zero/1.0/). The source files come from a [pinned community mirror](https://github.com/Hidencod/tge-assets/tree/910146fb1a9e598f9eafd3bf0fa6ef8294d5f693/packs). All browser assets are bundled locally.

- The three `character-*.glb` files in [public/models](../public/models/) come from `mini-characters`. [roomCast.ts](../src/roomCast.ts) blends idle, running and greeting clips. These guides are local characters.
- [library.py](../models/library.py) assembles the open bookcase, books, floor lamps and plants into one vertex-colored mesh. To rebuild `library.glb`, put `bookcaseopen.glb`, `books.glb`, `lamproundfloor.glb` and `pottedplant.glb` from the mirror’s `furniture-kit` directory into a folder and supply that folder to Blender.

```sh
blender --background --factory-startup --disable-autoexec --python-exit-code 1 --python models/library.py -- /path/to/furniture-kit
```

### Check a transaction

Open **Wallet** after a demo purchase. Select the **Course enrollment** row to inspect its course ID, transaction hash, block, sender, receiving contract and gas fee. The dashboard groups ERC-20 transfers and university events by transaction hash. A swap has two token changes and one receipt. Allowance-only transactions are outside the token activity list.

The chart begins with the reconstructed opening balance, then plots one point per matching transaction in the selected window. Points are equally spaced by transaction order. The displayed token value equals test USDC plus WJW divided by 10. Test ETH pays network fees and is displayed separately. Wallet activity queries the local deployment from its first block on demand. A long-lived chain would need paginated logs and an event index.
