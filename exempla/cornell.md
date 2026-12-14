# Cornell box

The [scene](cornell.fab) imports [triga:transport](../src/transport.fab),
`norma:console` and `norma:time`. All scene construction, ray tracing,
sampling, accumulation, tone mapping and file encoding run in Faber.
The same program runs on CPU and Metal. No browser, external renderer,
shader source or asset download is needed.

For triangle meshes the [wavefront guide](wavefront.md) describes the optional
`bvh` and `knot` modes. This page describes the default analytic path.

## Render

Run in the root of a checkout named `triga` with Faber 1.37.0. A GPU run
requires an installed Faber binary with the corresponding device backend.

```sh
faber run --library-home .. --device cpu exempla/cornell.fab -- 256 32 6 ppm > preview.ppm
faber run --library-home .. --device metal exempla/cornell.fab -- 1024 4096 10 ppm > final.ppm
faber run --library-home .. --device metal exempla/cornell.fab -- 1024 4096 10 pfm > final.pfm
```

| Argument | Default | Range |
|---|---:|---|
| Width and height in pixels | 256 | 1–4096 |
| Samples per pixel | 32 | 1–65536 |
| Maximum diffuse surface hits | 6 | 1–32 |
| Format | ppm | ppm or pfm |

Binary PPM uses top-down 8-bit RGB with soft highlight compression and a
square-root display curve. PFM writes bottom-up little-endian 32-bit linear
RGB with scale −1.0. Both files contain sample averages. The elapsed time
on standard error covers dispatch through reading the center pixel, including
any first-use device work. It excludes scene packing and image encoding.
Large resolutions and sample counts can require substantial time and memory.

## Transport

The open-front room is two metres wide, high and deep. The camera faces
negative Z with positive Y up. A horizontal rectangular source shines down
onto two rotated blocks and the floor. These are idealized diffuse materials
and scene dimensions. This is a Cornell-style test, without a spectral or
photographic calibration target.

* Each pixel gets its own lane. Each random variate is keyed by pixel index,
  absolute sample index and dimension, independent of scheduling.
* A ray enters an opaque box through the nearest oriented slab boundary.
  The camera and sampled ray origins must lie outside solids. Half extents
  are positive, yaw is in radians and positive yaw rotates +X toward +Z.
  A 0.1 mm normal offset avoids self-intersections at this scene scale.
* At each surface the tracer samples the light uniformly in area, checks
  visibility and weights the contribution by both cosines, source area,
  inverse squared distance, reflectance and 1/π. Cosine-weighted hemisphere
  sampling leaves albedo as the throughput multiplier. The primary ray can
  see the emitter directly. Subsequent emitter hits terminate because the
  previous surface already estimated direct lighting.
* The depth cap truncates the transport integral. Increasing samples reduces
  sampling noise. Increasing depth also includes more indirect illumination.
  Depth one provides a useful direct-light control.

Construct a list of `DiffuseBox` values and call `pack_boxes` with a matching
`tf32[B, 11]` destination. Each row holds center, half extents, cosine and
sine of yaw, and albedo. `AreaShot.pack()` encodes the eye, tangent of the
vertical half field of view, lamp center, full X/Z spans and emitted RGB.
The low-level `integrate` kernel takes those buffers and three distinct
linear accumulation planes. Start at zero, pass disjoint half-open sample
ranges and divide by the total sample count once. The example submits
up to eight paths per pixel per dispatch. Changing scene or camera
requires clearing the planes. Floating-point summation order can change
the last bits when regrouping samples.

The renderer scans a short list of boxes for each primary, secondary and
shadow ray. It supports a single light and a fixed camera orientation.
There is no acceleration structure, mesh loading, denoiser, or network
scheduler in this first implementation.

## Verify

```sh
./scripta/check-cornell cpu
./scripta/check-cornell metal
```

The first command checks repeatability on CPU. The second compares CPU
with Metal. Set `FABER_BIN` to select the compiler. The shell driver invokes
Faber programs and keeps the PFM outputs in the printed temporary directory.

[The lighting check](../scripta/check-light.fab) compares one pixel to an
independent 128 × 128 midpoint quadrature of the diffuse area integral.
It also compares two disjoint sample ranges with the same samples in one
dispatch. [The image check](../scripta/compare-cornell.fab) validates the
PFM layout and scene features, compares all linear RGB values with a
relative L2 tolerance of 0.005, and checks indirect illumination against a
one-bounce CPU control. The 63-sample test exercises a partial final batch.
To compare a larger pair of square PFM files from the same settings, run

```sh
faber run scripta/compare-cornell.fab -- 512 cpu.pfm metal.pfm
```

Set `OUTSIDE=1` to copy the candidate program outside the library and exercise
the installed compiler's separate consumer path. For example,
`OUTSIDE=1 ./scripta/check-cornell metal` runs both CPU references inside
the checkout and the Metal candidate outside it. External compilation can
take considerably longer than an in-package run.
