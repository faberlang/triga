# Triga Buenos Aires

An 80-second WebGPU flight from the Río de la Plata over Costanera Sur to
Puerto Madero, Puente de la Mujer, Casa Rosada, Avenida de Mayo and the
Obelisco. The sky changes from sunset to blue hour along the route.

## Build and fly

From this directory inside a checkout named `triga`, use Faber 1.37.0 and
Python 3.10 or later. Set `FABER_BIN` to select a specific executable.

```sh
python3 build.py
```

Open `dist/Buenos-Aires.html` in a WebGPU browser. The file contains the
entire scene, shader and player. If local files lack WebGPU in your browser,
run `python3 -m http.server 8771 --bind 127.0.0.1 --directory dist` and
visit [localhost](http://localhost:8771/Buenos-Aires.html).

* Click the scene or press Space to pause or resume. Use the time slider,
  location menu or left and right arrow keys to move along the route.
* Drag to look around, scroll to change the field of view and press Escape
  to reset the view. H toggles the overlay. Tap a hidden overlay to restore it.
* Cycle Auto light, Golden hour and Blue hour to compare lighting.
  The flight starts paused when reduced motion is preferred.
* Append `?t=22&clean` for a paused view of the bridge without the overlay.

## Scene and rendering

[ciudad.fab](ciudad.fab) constructs the city, validates the indexed Triga
box, sphere and cylinder meshes, and samples a cubic camera path at 30 Hz
using Triga's look-at matrices. A local metre grid places the docks at the
origin with positive X toward the river and positive Z south along the quays.
With the current seed the three meshes expand to 55,074 instances and
1,105,392 triangles per city pass before clipping. Only the base meshes
and instance records travel to the GPU.

[build.py](build.py) checks the generator's output, packs each instance
into three 16-byte vertex attributes and embeds the data in the HTML shell.
[player.js](player.js) interpolates the view, sets up WebGPU and handles
input. The renderer uses a static shadow map for fixed geometry, a
half-resolution mirror pass and a 4× multisampled main pass. Each city pass
submits three indexed draws. [city.wgsl](city.wgsl) implements the materials,
animated reflections, moving traffic and sky. The demo uses handwritten
WGSL and has no dependency on a Faber shader emitter or external asset server.

The city is a stylized interpretation. The block spacing and relative
positions around Dique 3 and Plaza de Mayo were estimated from the City of
Buenos Aires [Manzanas Catastrales](https://data.buenosaires.gob.ar/es_AR/dataset/manzanas/resource/78a97854-6930-4d1c-b345-deb43168d88d)
dataset, Gobierno de la Ciudad Autónoma de Buenos Aires,
[CC BY 2.5 Argentina](https://creativecommons.org/licenses/by/2.5/ar/).
The layout simplifies the street grid and shoreline. Building heights,
facades, vegetation and traffic are procedural. The flight covers a corridor
through the city.

## Verification

```sh
faber check --library-home ../../.. ciudad.fab
naga city.wgsl
node --check player.js
python3 build.py
node browser-check.cjs
```

The optional browser check needs Playwright resolvable by Node and Chrome
with WebGPU. Set `FULL_FLIGHT=1` to measure completed queue submissions for
the entire flight at 1920 × 1080. This includes browser scheduling and GPU
completion callback latency. It does not measure physical display refresh.
