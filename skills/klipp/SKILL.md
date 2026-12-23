---
name: klipp
description: Use when writing, changing or debugging camera code in a project that depends on Klipp (`@pmndrs/klipp`), with three.js, React Three Fiber, PixiJS 3D or its core alone. Covers orbit, pan and zoom controls, follow, chase, first person and top-down cameras, framing one or several targets, switching and blending between shots, cutscenes, camera paths, keeping the view clear of walls, camera shake, and mouse, touch or custom input. Use it even when the request only describes how the view should move and doesn't name Klipp.
---

# Klipp

Klipp is newer than your training data and its API changes before 1.0, so names you remember, or know from similar camera libraries, are often wrong. The package ships the docs of the installed version. Write from those.

1. Read `node_modules/@pmndrs/klipp/dist/docs/AGENTS.md`, in the folder of the package that depends on Klipp. It has the rules every camera follows and a list of all the pages. Paths there and below start at its folder.
2. Split the request into shots, one `VirtualCamera` each, and choose the pieces of each shot. The introductions of Body, Aim and Extension each have a "Which one?" table.
3. Before you write a piece's settings, read its page. Pages have a section for the core, three.js and React Three Fiber: follow the one the project uses. With PixiJS 3D, follow the core.
4. Typecheck, then look at the running scene if you can. A camera can pass every check and still frame the wrong thing.

## Where to start

| The request is about                                             | Read first                                     |
| ---------------------------------------------------------------- | ---------------------------------------------- |
| Orbiting, panning and zooming around a model or a scene          | controls/klipp-controls.md                     |
| Following or framing something that moves                        | body/introduction.md, aim/introduction.md      |
| Looking around from a spot, or through a character's eyes        | aim/pan-tilt.md, body/hard-lock-to-target.md   |
| Keeping several things in view                                   | extension/group-framing.md                     |
| Moving along a path                                              | body/spline-dolly.md                           |
| Going from one shot to another                                   | blending/introduction.md                       |
| Playing shots in order, mixing them, or showing the clearest one | groups/introduction.md                         |
| Walls and other things in the way                                | advanced/obstacles.md                          |
| Shake, all the time or from an event                             | noise/introduction.md, impulse/introduction.md |
| Mouse, touch, or input from your own code                        | input/introduction.md                          |
| Field of view, zoom and orthographic size                        | extension/lens.md                              |
| Rendering only while the camera moves                            | advanced/on-demand-rendering.md                |
| PixiJS 3D                                                        | getting-started/pixijs-3d.md                   |
| Another renderer or engine                                       | getting-started/building-on-the-core.md        |
| Something no piece does                                          | advanced/custom-components.md                  |
| A shot that frames the wrong thing                               | debugging/introduction.md                      |
