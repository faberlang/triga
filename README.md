# Triga — the Faber Graphics and Geometry Library

**Triga** (Latin: "three-horse chariot") is Faber's graphics and geometry
library. It is the data contract between compiled Faber output and a GPU host.

> **Experimental.** Like Faber itself, this library is experimental until
> Faber 2; APIs change without notice.

It is a first-class Faber library, not a three.js clone. Dimension lives in
types (`vector<f32, size N>`, `matrix<f32, [R, C]>`, `Box<N>`). Industry domain
nouns stay (`Mesh`, `Ray`, `PerspectiveCamera`). three.js product names
(`Object3D`, `BufferGeometry`, `MeshBasicMaterial`) do not.

Triga is also meant to be read as a small, real Faber library. Each file owns
one import path, and the exempla show the path from typed data to host-facing
facts. Start with the short examples before opening the larger scene and
shader contracts.

## Trace a Cornell box

[The Cornell example](exempla/cornell.fab) uses [Triga's native path
tracer](src/transport.fab) to render diffuse light transport on the CPU or
a Metal device. Run from a checkout named `triga` with Faber 1.37.0.

```sh
faber run --library-home .. --device cpu exempla/cornell.fab -- 256 32 6 ppm > cornell.ppm
faber run --library-home .. --device metal exempla/cornell.fab -- 1024 4096 10 pfm > cornell.pfm
```

The arguments set square image width, samples per pixel, maximum diffuse
bounces and output format. The program writes the image to standard output
and timing to standard error. Use `ppm` for a display image or `pfm` for
linear, floating-point RGB. See [rendering and verification](exempla/cornell.md)
for the scene contract and numerical checks.

The [triangle wavefront renderer](exempla/wavefront.md) adds a stackless
BVH, compacted ray queues and an indexed trefoil scene. Its
[two-light demo](exempla/wavefront.md#relight-the-trefoil) saves the direct
and bounced light from each ceiling panel so you can change either lamp's
color or intensity without tracing again.

## Fly over Buenos Aires

[Triga Buenos Aires](corpus/buenos-aires/) is an interactive WebGPU flight
from the river to the Obelisco. Build the offline player with Faber 1.37 and
Python 3.10+ using `python3 corpus/buenos-aires/build.py`. Open
`corpus/buenos-aires/dist/Buenos-Aires.html` in a WebGPU browser.

## Start here

The smallest useful Triga program constructs a typed attribute and wraps it in
an indexed geometry value:

```fab
import from "triga:geometry/data" data
import from "triga:geometry/attribute" attribute
import from "triga:geometry/batch" batch

main {
    let _ position ← attribute.float32_attribute(
        "position", 0, 3, 3,
        [0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0, 0.0]
    )
    let _ triangle ← data.indexed_triangle_geometry(
        3,
        [position],
        [0, 1, 2],
        batch.DrawRange { start = 0, count = 3 },
        [batch.GeometryGroup { start = 0, count = 3, material_index = 0 }]
    )
    print triangle.vertex_count
}
```

Then follow the learning path in [`exempla/README.md`](exempla/README.md).

## Modules

One `.fab` file is one import path. The package facades (`triga:geometry`,
`triga:graph`, `triga:material`, …) are orientation maps only; import the leaf
that owns the type you use.

| Import | Owns |
| --- | --- |
| `triga:math` | `Box<N>`, `Ray`, `Sphere`, `Plane`, `Quaternion`, `Euler`, `Color`, transform payloads, face-code tables, builders over the language's own vectors and matrices |
| `triga:face` | `FaceQuad` voxel face builders |
| `triga:geometry/attribute` | `Attribute`, `AttributeData`, `AttributeUsage` |
| `triga:geometry/layout` | `VertexAttributeLayout`, `VertexFormat`, `VertexStepMode` |
| `triga:geometry/data` | `Geometry`, `ColoredQuadMesh`, `PrimitiveTopology` |
| `triga:geometry/batch` | `DrawRange`, `GeometryGroup`, draw-command and draw-batch facts |
| `triga:geometry/bounds` | `BoundingBox`, `BoundingSphere` |
| `triga:primitives/basic` | deterministic plane, box, sphere, … generators returning `Geometry` |
| `triga:graph/object` | `Object`, `Scene` |
| `triga:graph/camera` | `PerspectiveCamera`, `OrthographicCamera`, projection facts |
| `triga:lighting/light` | `Light`, `AmbientLight`, `DirectionalLight`, `PointLight` |
| `triga:material/base` | `Material`, `MaterialPipelineFacts`, `TextureDescriptor` |
| `triga:material/basic` | `UnlitMaterial` |
| `triga:material/lit` | `PhongMaterial` |
| `triga:material/standard` | `StandardMaterial` |
| `triga:renderable/mesh` | `Mesh` (object + geometry + material) |
| `triga:scene` | `SceneStore`, `SceneHandle`, generation-checked hierarchy and traversal |
| `triga:resource` | `ResourceHandle` identity and lifecycle |
| `triga:bvh` | Triangle packing, stackless closest-hit and shadow queries, stable ray compaction |
| `triga:wavefront` | Geometry and box adapters for triangle rendering |
| `triga:transport` | Analytic box and wavefront triangle path tracing with a rectangular area light |
| `triga:shader` | `Vertex`, `Fragment` and `Position` stage contracts; opaque `Texture2D` and `Sampler` |
| `triga:shader_contract` | Triga's shader-contract roles and pipeline defaults |

## Using Triga

`faber` never installs packages. Clone this repository and point `faber` at
it. `faber` resolves `triga:*` from a library home, a directory that holds
this repo as `triga/` (`--library-home <DIR>`, or `[paths] library_home` in
your `faber.toml`):

```text
<library home>/triga/src/**/*.fab
```

```bash
mkdir libs && git clone https://github.com/faberlang/triga libs/triga
faber doctor --library-home "$PWD/libs"      # library.triga.availability should be faber-package
faber run --library-home "$PWD/libs" main.fab
```

Install `faber` from the
[release page](https://github.com/faberlang/releases/releases/latest); docs are
at [faberlang.dev](https://faberlang.dev). Use an absolute library-home path.
Norma is built into the binary and needs no home.

## Design

- **Structure-of-arrays layout.** Vertex attributes and matrix storage use flat
  `list<f32>`, not interleaved arrays. This maps directly to GPU storage
  buffers and buffer uploads.
- **Composition over inheritance.** `PerspectiveCamera.base` contains an
  `Object`; `StandardMaterial.base` contains a `Material`.
- **Typed contract, not a vendor mirror.** Field names use Faber's snake_case.
  Scene composition is `Object` → `Mesh` → `Scene`; materials compose through
  `base`.
- **Leaf modules.** Nested package directories exist only when they hold at
  least two modules.

## Reading the source

Read the library from the data contract outward:

```text
math → geometry/{attribute,layout,data} → primitives/basic
     → graph/{object,camera} → scene → renderable/mesh
     → shader_contract → presenter host
```

`math`, `geometry` and `scene` own backend-agnostic values and invariants.
`primitives` assembles those values into meshes. `shader_contract` names the
facts the compiler validates and reflects. The browser presenter under
`host/` is a thin consumer: Triga describes the contract; the host owns device
setup, resource allocation and presentation.

## Shader stages

The shader contracts below describe the original WGSL pipeline. Faber 1.37
uses an external WGSL emitter and rejects the old built-in target table.
The binding file remains available as a reference. The Buenos Aires demo
loads its own WGSL directly.

A shader stage is an ordinary typed function marked with a `triga:shader`
stage contract. Its parameters are the stage inputs and its return value is
the output. Triga's WGSL bindings map `Vertex`, `Fragment` and `Position` to
`@vertex`, `@fragment` and `@builtin(position)`:

```fab
import from "triga:shader"

class UnlitVertex {
    @ Position
    mut vector<f32, size 4> clip
    mut vector<f32, size 3> color
}

@ Vertex
fn unlit_vertex(vector<f32, size 3> position, vector<f32, size 3> color) → UnlitVertex {
    let vector<f32, size 4> clip ← [position[0], position[1], position[2], 1.0] ↦ vector<f32, size 4>
    return UnlitVertex {clip = clip, color = color}
}

@ Fragment
fn unlit_fragment(vector<f32, size 3> color) → vector<f32, size 4> {
    return [color[0], color[1], color[2], 1.0] ↦ vector<f32, size 4>
}
```

`faber emit -t wgsl-text` emits the two entry points. The same functions also
run on the host. See [`exempla/shaders/`](exempla/shaders/).

## Layout

```text
faber.toml     library manifest (provider and build targets)
cista.toml     package identity and version for the package-store tool
src/           public `triga:*` modules
exempla/       instructional programs
bindings/      target bindings (WGSL)
locale/        Latin reader surface for Triga's names
host/          thin WebGPU presenter
corpus/        browser demo scenes
scripta/       checks and the presenter driver
```

## Checks

From a checkout named `triga`, install Faber 1.37, Python 3.10+ and Naga.
Set `FABER_BIN` to select another compiler. The driver checks the library,
examples, expected output, standalone WGSL and scene build, then runs the
package tests.

```bash
./scripta/check
./scripta/check --browser
```

The [browser check](corpus/buenos-aires/#verification) needs Node, Playwright
and Chrome with WebGPU. The driver also attempts stage emission and binding
verification. A missing emitter is reported separately. Pass
`--require-emission` to make its absence fatal. An installed emitter that
rejects an example always fails the check. The older `./scripta/host` driver
requires a compatible WGSL toolchain.

## License

Licensed under either of [Apache License, Version 2.0](LICENSE-APACHE) or
[MIT license](LICENSE-MIT) at your option.
