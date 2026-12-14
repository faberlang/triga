# Triangle BVH and wavefront rendering

The [Cornell example](cornell.fab) has two triangle modes. Omit the last
argument for the original analytic box tracer. CPU and Metal use the
same Faber source and absolute sample IDs.

From a checkout named `triga`, use Faber 1.37.0 or a compatible edge binary.

```sh
# Original scene, 84 triangles
faber run --library-home .. --device cpu exempla/cornell.fab -- 96 16 6 ppm bvh > triangles.ppm

# A 6,912-triangle trefoil on a plinth in the same room
faber run --library-home .. --device metal exempla/cornell.fab -- 192 48 6 ppm knot > knot.ppm

# Linear floating-point RGB
faber run --library-home .. --device metal exempla/cornell.fab -- 768 1024 8 pfm knot > knot.pfm
```

Arguments are square resolution, samples per pixel, maximum surface hits,
format and optional triangle mode. The timer for a triangle run includes
geometry generation, host tree construction, tracing and transfer to the
two-dimensional film. It excludes encoding. The default renderer starts
its timer after box packing. Both include first-use device work.

## Build and query

1. Call [wavefront.from_geometry](../src/wavefront.fab) on a validated
   Triga triangle mesh. It respects the draw range, resolves indices and
   emits triangles in draw order. Supply world-space positions and one
   linear diffuse color per triangle. There is no automatic normal, material
   or texture import.
2. For T triangles allocate M = 2T − 1 nodes. Pass the faces and four
   destination tensors to [bvh.pack](../src/bvh.fab). The host builder
   splits at the median along the widest centroid axis, breaking ties in
   input order. Reuse the packed hierarchy across views.
3. Call `bvh.trace` on parallel arrays of ray components and segment
   endpoints, or use [transport.render_triangles](../src/transport.fab)
   to run all stages. It takes the tree, colors, an AreaShot packet, film
   width, first sample, sample count, depth and three distinct flat film
   planes. Start at zero, add disjoint sample ranges and divide by the
   total number of samples once.

| Tensor | Layout |
|---|---|
| Triangle vertices | `tf32[T, 9]`, A, B, C in original input order |
| Bounds | `tf32[M, 6]`, minimum xyz then maximum xyz |
| Primitive | `ti32[M]`, −1 for an interior node, otherwise original triangle ID |
| Escape | `ti32[M]`, first node after the subtree, M ends the walk |
| Colors | `tf32[T, 3]`, RGB reflectance in [0, 1] |
| Rays | One `tf32[R]` per origin, direction and interval component |
| Results | ID and triangle test count in `ti32[R]`, distance, u, v and normal xyz in separate `tf32[R]` planes |

Only query trees produced by `pack`. Editing geometry invalidates its bounds.
The device guards forward links and primitive ranges. A hit on a bounding
box descends to the next preorder row. A miss jumps to the escape index.
No per-ray traversal stack is required.

The interval is `[lower, upper)` with nonnegative lower bound. Empty intervals
are inactive. Distance is a ray parameter and equals metric distance with a
unit direction. A miss returns ID −1, distance equal to upper, and zero
attributes. For a hit the point is (1−u−v)A + uB + vC and the normal follows
the winding. Closest-hit mode (0) resolves exact ties by lower original ID.
Any-hit mode (1) stops at the first blocker. Use finite scene coordinates
and nonzero directions. The two-sided Möller–Trumbore test uses single
precision. Exact degeneracies miss. Extreme scales and near-degenerate
shared edges have no watertightness guarantee.

## Device stages

The trefoil uses a two-dimensional lane loop for its periodic vertex grid.
Host code connects both seams by index and builds the tree. The render loop
runs inside a `do device` region.

1. Generate jittered camera rays and unit throughput.
2. Scan the binary activity mask. A stable gather inverts inclusive ranks
   using binary search. Full and empty queues bypass the search.
3. Walk the BVH in parallel, iterating over near and far limits in lockstep.
4. Read the packed hits by rank in pixel order. Sample the light and a
   cosine-weighted continuation, update throughput and emit finite shadow
   segments. Random numbers remain keyed to the original pixel and sample.
5. Compact and trace the shadow queue in any-hit mode. Add visible
   contributions to the film and repeat at the next bounce.

The sum of binary f32 flags stays exact through 2²⁴ elements, limiting a
square film to 4096 pixels per side. Queues retain full storage and launch
over the original domain. Inactive tail slots skip traversal. There is no
dynamic launch resizing or per-bounce host readback of the active count.
Scratch storage is about 140 bytes per pixel before scan temporaries, film
and geometry. Strongly overlapping bounds can require visiting most nodes.
The original seven-box kernel has less overhead on the small reference scene.

## Verify

```sh
./scripta/check-bvh cpu
./scripta/check-bvh metal
OUTSIDE=1 ./scripta/check-bvh metal
faber run --library-home .. --device cpu --partitions 4 scripta/check-bvh.fab
```

[The traversal check](../scripta/check-bvh.fab) compares every closest hit
and its attributes with an independent double-precision host loop using a
plane intersection and Gram matrix. It also tests finite shadow segments,
full, partial and empty queues, coincident faces and a malformed link.
The driver compares linear images against the analytic and triangle CPU
paths. The outside option moves the candidate scene source outside the
checkout. External compilation can take longer.

The tests cover single-device Metal and CPU, including logical CPU
partitioning. Physical multi-GPU and distributed execution remain unverified.
