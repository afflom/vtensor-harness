# What the provider can account for

The [checkpoint inventory](lifetime.json) reconciles all 912 GGUF tensor extents and the shard headers with the 18,543,226,176-byte checkpoint. Its UOR address binds the shard identities, names, offsets, lengths, shapes, GGUF types and roles. A tensor can have multiple simultaneous physical representations. Two views can also share a single backing allocation. The browser records alias ownership and the peak of its shared pool. Whole-process physical peak remains unknown.

## Verified tensor settlement

The [computation component](computation.json) adds a numerical guest to the existing application. Its contract is a signed four-lane integer dot product. It has its own model identity because it adds arithmetic to the seven-state relation. A Console execution witnesses a value. The host must still check the current predecessor, the live placement and an independent integer result before advancing its causal head. A refused plan, cancellation, invalid witness or concurrent successor leaves the original head untouched by that computation.

| Address | Material |
| --- | --- |
| Operand | BLAKE3 of one canonical little-endian word |
| Computation | Operation, ordered operand identities, predecessor and numerical semantics |
| Placement | Computation, bound provider, representation, grant, reserved bytes and any prior receipt |
| Receipt | Placement, input provenance, verified result, successor and measured costs |

The [resolver](../src/prism/numerical.mjs) compares the supplied quotes in microseconds among representations that fit. Capacity and liveness are host disclosures. It retains a verified word through a provider-local weak association with the original receipt. Copies, retired leases, other activations and different causal heads cannot borrow it. Equality of the mathematical answer never transfers permission. A branch can start from a previously established root. The example uses in-memory causal heads, with no durable commit after process loss. Its storage grant measures operand and output bytes. Process memory, metadata and the guest heap require separate accounting.

[OpenTelemetry observations](computation-receipts.json) distinguish resolution of a prior verified result from a new numerical evaluation. Each span binds provider, computation, physical placement, result, successor and receipt. The Console sample uses a recorded sandbox result on its exact inputs. Its local replay time excludes the remote call. The two workloads in the receipt fixture separately exercise computation and authorized reuse. They are correctness probes.

The [generation grant](../src/prism/grant.mjs) derives sequence capability from an API's graph, facet contracts, advertised operation and stakeholder grant. Current sequence admission remains limited to the APIs authorized to generate. The tensor guest cannot generate chat completions. Stream verification checks the model's declared finish, usage and outstanding delivery conditions. It cannot certify numerical agreement of arbitrary generations. Existing provider-bound request keys remain intact. The local candidate binds these checks to the [admitted operation graph](runtime.md). The public distribution remains separate.

## Browser admission and execution

[Paging](../src/prism/paging.mjs) subtracts indexed bytes from checkpoint size. Its admission estimate adds staging for the largest selection and space for an executable selection. Summing every tensor's routing width would imply that every selection is simultaneously live. The [inventory](lifetime.json) records the estimate, bridge allocation, GGML reports and observed pool bytes separately. Linux mappings, Wasm linear memory, browser heap and origin storage have different accounting boundaries.

[Residency](../src/prism/residency.mjs) has a single byte account for executable expert leaves, embedding rows, attention keys, values and index extents. The graph allocator quotes live scores, masks and intermediates. The browser reserves planned CPU scratch plus a candidate array and a logits row sized from the vocabulary and their runtime types. Fixed weights and recurrent allocations already committed to the heap reduce its reported free space. They stay live. Selection width controls execution, with no per-tensor retention quota.

A charged payload can have multiple semantic views. Readers pin both attention operands through a barrier. A writer splits an aliased representation before modifying it. Identical sealed extents can share backing. Context growth extends the declared domain without copying previous cells. Storage credit is charged when a displaced extent needs backing. A failed write or identity check prevents settlement.

### Placement over long streams

The [interval index](../src/prism/placement.mjs) keeps two ordered views of the same immutable blocks. A subtree records an upper bound on contiguous bytes. A query skips a subtree only if no member can supply the required extent. A warm neighbor can shorten an otherwise eligible run. Its release or loss of protection invalidates every affected bound. Splitting or joining a hole updates the neighbor that can borrow its space. Pins and restoration prices are checked live. This index neither sets a retention duration nor reserves extra tensor windows. Its JavaScript metadata still consumes host memory outside the measured Wasm payload.

### Routed contributions

The browser candidate shares a publication span across the worker group. It is allocated outside graph scratch, inside the runtime heap. Its capacity follows the largest routed encoded matrix multiplied by selection width. The native provider retains its span in the execution cost state. An atomic entry contains a complete coordinate, a publication flag and the signed result. Placement conflicts can displace valid results. The reported heap includes the browser span. Neither the span nor the row quoting scratch has independent per-value retirement telemetry.

The [disclosed traversal](products/disclosed.rs) assigns each Q8 coordinate a column from first through last use. Disjoint intervals can reuse the same column. The provider reserves visit metadata and output rows, then prices each admissible table. A canonical table shares a slot across opposite signed vectors. A mirrored table stores both signs to make the encoded sign nibble a direct index. Neither needs intermediate pair values. Populating a complete sign table can evaluate lanes outside actual demand, so the [report](consequences.json) lists computed lanes separately from distinct requested coordinates.

Each projection has its own block-major view. Its coordinate consists of the verified payload digest, admitted IQ3 grid, row count and activation block count. The digest comes from the [authenticated catalog](experts.json). The caller is responsible for binding it to verified input bytes. A route ordinal identifies a consumer but never enters the coordinate. A sealed projection retains the decoded indices, group factors and weight scales. The original encoded slice can expire before the next use.

`Schedule::compose` borrows an ordered list of gate and up views, including encoded views for weights without a prepared grant. It accounts for each physical grant once, even when two slots borrow it. Separate allocations with equal content still occupy separate space. Rust borrowing prevents retiring a leaf during its fold. The original aggregate builder now transposes within projection boundaries too.

There are two schedules for the integer table. A jointly disclosed route colours the lifetimes of identical Q8 words. A provider with separate graph nodes can publish the distinct words of the entire activation in parallel. It must compare the grid and exact ordered bytes before lending the table again. Current scales participate only in the ordered floating-point reductions. A worker owns a disjoint output interval and visits all of its blocks in order.

### Resolved prompt and decode plans

The [native provider under test](../tools/leaf-provider.rs) resolves the group offsets, ordered slots, disjoint row intervals and even/odd Q8 lanes at the first projection. The next projection checks the complete shape, ordered selectors, grid, team width and Q8 words. Matching consumers borrow the plan and activation operands and bind their own scales and verified weight identities. A change of scale alone leaves the integer coordinates valid. An incompatible plan or graph exit releases activation storage. Reusing a reduction schedule never authorizes reusing its floating-point answer for changed inputs.

The [signed alphabet](products/symbols.rs) derives four-bit ranks directly from each grid. Each has eight magnitudes and two signs. A prepared leaf stores the ranks in checkpoint row order with the odd group factors and block scales. The [AVX2 implementation](../tools/leaf-x86.rs) moves the activation sign to the weight before unsigned-by-signed pair multiplication. This preserves the full Q8 domain including −128. The SIMD128 kernel widens signed products and reduces inside each group. Compile-time bounds check the intermediate sums. Both paths apply the scale only after integer accumulation. The shared activation view replaces the large table of activation products in this experiment. Reuse here covers operand transformation and weight decoding. The host still evaluates the input-dependent dot products.

The [portable ordered fold](products/ordered.rs) binds each verified digest, grid, block count and row count as one extent. A plan borrows the ordered operands independently of the extent. An encoded source, a sealed source and a newly published source use the same reduction order. A publication can outlive its source and its activation plan. It borrows only the host's writable grant, which becomes read-only after all blocks have been written. Shapes with identical total bytes and different row boundaries cannot share a fold.

The [native build](../native/provider.sh) stages the same route code as the isolated measurement. Its [host binding](../native/leaves.patch) replaces the fixture's fixed grant and joins the plan to the backend's graph lifetime. Before touching an activation, the owner admits the complete plan, including the number of disjoint row intervals required by the actual fanout. When that plan cannot fit, only the existing direct schedule is eligible. No execution failure is retried with another kernel.

The [Linux grant](../native/capacity.rs) starts with the bytes already held in ranks. It adds uncommitted pages above the kernel free reserve, bounded by available memory and by the remaining space under each ancestor's cgroup v2 high and maximum limits. A deficit recalls live bytes. Reconciliation happens before pinning a new projection. The provider releases the ordered activation view at graph exit. Each retained rank remains tied to the backend's verified checkpoint. No slot can expose a partially published replacement. The grant limits the measured rank and plan payload. It is a snapshot and does not reserve pages against concurrent processes, account for all allocator overhead, or cap total RSS.

The same operation handles one input and interleaved prompt positions. Each output column belongs to one input slot. The provider writes directly into the corresponding strided result slice. Each row accumulates its blocks in increasing order. No input or context limit is added by the experiment.

**Preparing a leaf requires evidence.** The [projection prices](products/admission.rs) distinguish the grid, number of blocks, height, input fanout and worker count. When a missing geometry and the comparison scratch fit the grant, the AVX2 host measures direct, indexed, fused and prepared execution on one complete projection. The three rank results must match the direct output bit for bit. The comparison result feeds the graph. A trial grant transfers into the live set only if admitted. When the geometry has no price, a sealed view can still serve its consumers. An absent view requires the original direct contraction until measurement is possible.

After calibration every completed priced projection updates the corresponding mean. Each observation sums thread CPU time for disjoint row tasks, measured with Linux `CLOCK_THREAD_CPUTIME_ID`. Fused execution also pays the CPU cost of acquiring its grant. The receipt records worker wall intervals separately from CPU time. The sum of these overlapping intervals can exceed request latency. Their difference includes descheduling, blocked time and timing overhead. It cannot isolate storage latency. Construction costs the excess of the mean fused interval over the mean prepared interval, floored at zero. The provider records the CPU and wall costs of calibration, grant acquisition and source hints separately. Fault handling consumes CPU time. Time blocked on I/O is visible in the wall intervals.

For a missing representation, the [portable admission rule](products/disclosed.rs) accumulates the advantage of prepared arithmetic over the cheaper unprepared execution. Savings must exceed construction cost. The first visit has no observed recurrence. A noisy timing can make the fused fold appear cheaper than the same indexed fold without the extra stores. The provider records that timing but only publishes a retained representation after an observed return within the capacity horizon. This condition applies to unknown future demand in the native comparison. It does not prevent using and releasing a transient calibration grant. Successful publication spends the credit. An intervening reference distance beyond the number of equal-size leaves that could fit after activation reservations also expires credit. This is an online estimate. Repeated references can point to the same extent, so reference distance can overestimate distinct competing demand.

The provider pins every selected resident leaf before allocating and reserves the activation scratch. At the first contention it selects at most as many unpinned equal-size victims as there are remaining groups to resolve. It orders this prefix by cost with immutable coordinates breaking ties. Each remaining group can require at most one grant. A replacement must have observed recurrence and greater estimated restoration cost per unit of reuse distance than the cheapest eligible victim. A disclosed future consumer takes precedence over a prediction. The comparison charges the CPU costs of preparation and issuing the OS hint once. For undisclosed demand the elapsed distance bounds the estimated interval from below. A losing candidate executes directly on the encoded view. A winning candidate removes the victim's coordinate from the index and takes exclusive ownership of its storage. All blocks must be overwritten before the replacement coordinate is sealed. The original grant cannot be observed through either identity during that interval.

The scheduler defers Linux source hints for these gate and up nodes to the leaf owner. Each borrowed view bypasses the original page request. A calibration, indexed read, direct execution or publication issues one hint for its source. The source bytes are mapped extents. Their presence in the page cache and physical I/O are unknown.

All uncalibrated rows of a projection share one worker pass. Each publishing task has exclusive slices of the ranks and the output. Worker completion precedes observation and publication. Unfinished grants cannot be borrowed. The trial measures the payload of live and pending ranks, ordered route and row metadata, Q8 operands, scales and calibration scratch. The historical comparison grant comes from Linux free pages after the first control run. The pressure fixture uses the measured expert bytes for one browser decode. These experimental grants exclude allocator metadata, catalog, small host vectors, worker stacks, model mappings and the surrounding graph. They establish no process-wide memory limit or browser residency bound.

### Full routed operation in the Linux package

The [standard build](../native/build.sh) now applies the [complete lowering](../native/production.patch) to the pinned native recipe. The underlying recipe still reproduces the earlier gate/up controls. The candidate adds the down catalog, resolved activation wires, recurring-demand eligibility, signed lookup, recurrent factors and measured source service. [Release admission](../tools/release-contract.mjs) binds the build stages, numerical sources and patches. The compiled library and the earlier experiment have distinct identities.

The [packaged graph trace](verification.json) starts with 120 projections, zero publications and zero borrowed experts. On the later 48-position coding prompt there were 117 multi-position and three single-position projections. The provider built 80 plans, borrowed 40, reused 1,873 activation operands and served 1,653 of 11,067 expert references from prepared storage. It published another 47 during prefill. These visits occurred after other requests in the same worker. A fresh process has different economic evidence.

The graph retains one executable view for each currently admitted immutable coordinate. It can reuse a leaf after other route changes. Ordered activation views last through their matched consumers. A worker join retires the route. This measurement cannot establish that another layer or sequence will share a still-valid activation after that join.

### Full routed operation in the native comparison

The [comparison build](../tools/build-resolved.sh) takes the same snapshot and applies the gate, up and down catalogs. Gate and up reuse the route, operand coordinates and disjoint row intervals after checking the ordered codes and geometry. Each output row still owns its ordered reduction. A new scale can bind to the same integer words. The [activation lowering](../native/resolve-vector.mjs) resolves the pinned profile and instruction wiring once at build time. Range reduction still consumes the actual input on every lane. The down projection has one transformed operand per active expert and position. It must resolve those operands after the gate and up results join. A matching expert ID alone cannot establish activation equivalence.

The [eligibility rule](products/eligibility.rs) records the first visit without constructing a temporary ranked copy. For a cold geometry the provider compares complete direct and encoded reductions while retaining the usable direct output. Only an observed return within the current grant makes a publication measurement eligible. Disjoint ranges of the actual rows measure the cost on the host team. Every measured alternative agrees word for word before pricing. A temporary rank from this measurement is retained only when the measured savings cover the construction charge and the competing grant admits it. The remaining work uses the selected view directly. Worker CPU time, the wall interval for calibration, and graph latency overlap. They must not be summed.

The measurement separates the initial graph from every following graph. GGML's routed activation has axes for feature, expert slot and position. Only the position axis distinguishes a multi-position call. The [correction](../tools/positions.patch) prevents expert fanout from charging single-position down work to prompt counters. The serial and first demand trials use graph boundaries for this reason.

### Signed weights and the cost of residency

The [packed view](products/packed.rs) derives one signed word from each verified IQ3 code and orientation. Four coefficient bytes form one dictionary element. The table is shared by all coordinates under the admitted grid. Each expert retains its own immutable identity. Encoding a gate, up or down source as a read-only span now suffices for [native gather](../native/packed.rs). The [portable fold](products/packed-fold.rs) uses the same dictionary addresses on SIMD128 and scalar targets. The per-block values live through all their ordered input consumers. No per-expert rank expansion is required for this alternative. A prepared rank is a separate, independently metered alternative.

The [residency experiment](../tools/exposure.patch) measures recurring source jobs. The native host samples per-thread major faults around those jobs. A job with one or more major faults contributes its positive wall interval less thread CPU time exactly once. The aggregate enters the existing OpenTelemetry `vtensor.provider.duration` counter with phase `restoration`. This is off-CPU worker time associated with faults. It can include scheduler delays and overlapping waits. It is neither device service time nor an addition to graph wall time. The diagnostic excludes first encounters, pricing probes, and jobs borrowing a sealed view.

Let W be that aggregate in worker nanoseconds during a graph of N references. For payload B, grant G and observed reference distance D, the [price](products/exposure.rs) allocates W × (B / G) × (D / N) worker nanoseconds to a lease. The estimate assumes uniform competition within the grant. It measures no causal relationship between a particular rank and a particular file page. Missing distance, capacity or observation leaves the charge unknown. Counts and bytes enter ratios only.

During admission the previous graph supplies W and N. The cost of a new lease reduces the advantage of publication. An existing view can still serve its current dependency. At the join, the completed graph supplies new prices. The greater of observed interval and elapsed distance prices retention against arithmetic savings and source service observed during publication. Reclamation follows the last borrow and may occur before capacity is exhausted. The host grant remains a bound on the measured plan and rank payload only. The trial does not establish a process-wide memory bound.

### Source service at a graph boundary

The [second worker comparison](radix-comparison.json) changes how a later visit prices another encoded read. A restoration spike previously increased the opportunity cost of holding every resident rank while the avoided read kept its price from the original publication. An expert prepared while its source was hot could lose its grant just as reading that source became expensive.

The [service estimator](products/service.rs) collects one observation per recurring source extent after the last disjoint row job has joined. It includes the hint CPU interval and the sum of fault-associated worker waits. It excludes cold references, calibration and borrowed ranks. Hot reads remain in the denominator. The estimator groups observations by encoded request length. This assumes comparable exposure for similarly sized reads within one graph. It cannot know which individual pages will still be present at the next visit.

At the join, the [provider](../tools/service.patch) replaces the transport component of a rank's demand when the graph supplies a price for its source length. The new price and the cost of holding a grant come from the same graph. A rank without new evidence keeps its own observation. At the next return the estimate increases the cost of both encoded alternatives. Construction still pays only the incremental work of publication because either current path must read the source. Absent a sample, the provider adds no estimated service to the arithmetic quote. A contending request has already paid its own observed hint CPU time. A first visit still cannot earn a grant from available bytes alone.

The two small estimator maps track the current and last completed graphs. Their keys are source lengths, independent of the number of expert identities. They are runtime metadata outside the reported expert payload. The estimate prices a choice, and never increments the measured restoration counter.

### Competing lifetimes

The [admission report](lifetime.json) records three boundaries. Summing the three would count the same buffers multiple times.

| Boundary | Charged storage | What it excludes |
| --- | --- | --- |
| Browser bridge | The actual ring memory, two verifier memories and concurrent transfer credit for a selection plus in-flight reads | Origins, inactive file data and engine object overhead |
| Wasm graph | Static data, runtime metadata, fixed weights, live logits and recurrence already in the heap. The plan adds graph buffers, scratch, sampler candidates, a possible sorted vector and indices. | The separate bridge and browser storage |
| Settlement | Allocator break minus free blocks. Subtract pool reservations to observe everything outside that pool, including allocator metadata. | Unobserved peaks between samples |

At settlement the worker reconciles the runtime measurement with fixed data, graph, sampler and scratch charges. A positive excess reduces the amount admitted for subsequent placement. The graph retains its high-water adjustment until the next graph plan. Repeated samples of the same allocation do not accumulate debits.

The loader applies any supplied resident byte budget across both memory domains. Wasm also has its own address ceiling. A transport reservation is an upper bound on overlapping credits. A forwarded buffer transfers ownership without creating a second payload. The [verification probe](../tools/check-verifier.mjs) checks the isolated SIMD module's memory and digest before and after streaming across its stripe and memory boundaries. It derives the input view from the remaining linear memory and the upstream lane count. The release test rejects any change to its identity, digest results or measured size. The loader verifies fixed regions before executing the model. The reader and owner each keep a verifier during inference without sharing mutable hash state.

The server has no alternate draft branch. Both chat hosts keep the current causal state. They omit the separate prompt cache and the recurrent rollback snapshots that would otherwise serialize the live sequence before decoding. Extending the current prefix still reuses the active state. Returning to a divergent earlier prefix can require evaluating it again.

### How the worker places a selection

1. Exclude every operand required by the current consumer. Compile the current query's selected runs in order, skipping masked positions. Dense runs need only address arithmetic. Routed matrix visits expose future expert dependencies in ordinal order.
2. For each remaining representation, charge writeback if necessary and a single restoration if another disclosed use requires it. Missing observations are counted separately. KV transfer estimates use observed microseconds per byte in the relevant direction. Weight restoration uses observed acquisition and executable placement time. Historical hit counts never enter a quote.
3. Minimize unpriced obligations first, measured microseconds second and prefer the set whose nearest future use is farthest away on ties. The [placement planner](../src/prism/placement.mjs) resolves actual contiguous intervals. It borrows free intervals, coalesces adjacent holes and compares runs of releasable neighbors when needed. For equal zero-cost choices, use earlier completed chunks of the same contraction, then consumer order across the provider. An exact fit can avoid splitting an interval or discarding a more recent neighbor. It is eligible for this tie-break only if its last consumer preceded that neighbor or a full pool's worth of weights has since been consumed. The same index spans every quantization format. The worker searches all contiguous intervals if the zero-cost index cannot supply a release. A newly disclosed operation replaces the previous demand schedule.
4. Reserve a physical extent for each distinct missing payload before starting expert I/O. Growth is bounded by both the remaining graph allowance and the measured gap between the allocator break and the Wasm maximum. Free bytes scattered elsewhere cannot satisfy a new span. Retiring a payload makes its interval reusable without a fresh allocation. A refused allocation fails the request. There is no retry loop.

This is a local decision over known dependencies. It cannot predict later sampled tokens. Storage costs are observed when backing is needed. Host synchronization, page faults, implicit copies inside browser APIs, allocation metadata and physical reclamation are outside the selector's model.

### Identity and verification

A catalog view names an expected payload. The worker binds a successful verification to an immutable Blob slice in that tensor's source generation. Retiring a heap interval preserves that proof. Reopening the provider starts a new generation. Reads of externally supplied buffers and restored mutable KV backing still require verification. The provider keeps only the source capability and proof after retirement, freeing executable space for another dependency.

For each expert payload, `first` is its first encounter in this activation. `cross` is the first encounter in a later request and `within` counts subsequent visits in the same request. These mutually exclusive groups each count visits, reads, verifications, installations and resident hits in bytes and events. Each visit is either a read or a hit. For this checkpoint each read installs one payload. Hash time is included in elapsed acquisition time. A restoration with an intact proof excludes that first-use hash cost.

### Direct weight consumption

The [replacement probe](replacement.json) reads an active Qwen expert tensor from the local checkpoint and verifies the payload at every returned address. Its fixture heap deliberately fits one complete selection to force retirement. The GGML [consumer patch](cells.patch) uses the same table format for expert products and embedding rows.

| Selection | Source bytes | Installed bytes | Address bytes | Logical bytes |
| --- | ---: | ---: | ---: | ---: |
| First | 3,604,480 | 3,604,480 | 32 | 3,604,480 |
| Disjoint replacement | 3,604,480 | 3,604,480 | 32 | 3,604,480 |
| Resident repeat | 0 | 0 | 32 | 3,604,480 |
| Restore first selection | 3,604,480 | 3,604,480 | 32 | 3,604,480 |

The first two selections each required 3,604,480 bytes of verification. Both the immediate repeat and the restoration required zero new verification bytes. All four selections used one backing allocation.

The executable pool peaked at 3,604,480 bytes. A miss also needs transient source buffers during verification and installation. The fixture excludes the checkpoint Blob, source buffers, hash state and metadata from that pool. The repeat uses the same physical addresses and has no workspace payload copy.

## Address space

The Wasm module imports one shared linear memory with a 4 GiB maximum. In the verified geometry, 512 cells describe 12.5 MiB of KV and index data. The full 1,048,576-cell logical domain represents 25 GiB. Any number of extents can be resident together within available capacity. The [worker](../src/prism/cells.mjs) binds a tensor, cell interval and BLAKE3 payload. The file offset and Wasm pointer are local placements. The worker reuses identical payloads, returns retired offsets to the free list and verifies bytes before reuse. The backing file is temporary and private to the owning worker. Losing it does not provide crash recovery.

[Workspace planning](workspace.patch) asks the graph allocator for live bytes including scores and masks. The browser adds the CPU work plan. If the physical batch exceeds the quote, the scheduler searches for a fitting width before evaluation. The browser quote uses heap headroom and allocator free space. Linux observes available memory and applicable cgroup limits. These snapshots do not guarantee a contiguous allocation, protect against simultaneous demand, or account for every non-GGML allocation. Linux reports process memory at planning and idle boundaries. The board driver relies on its host to report remaining capacity and publish a complete immutable extent atomically.

The Wasm paging fixture compared a 2,102-token prompt against an all-resident run. Both generated “Kitty was very happy to be”. The paged run ended with 1,441,792 live KV bytes after eight extensions and 1,240 transitions. It required no storage reads or writes for KV. The [pressure tests](../test/cells.test.mjs) force writeback, verify reloaded bytes and exercise the first and last extents of the 25 GiB domain. Neither test runs a million-token inference.

## Transition-local factors

The [private worker](../tools/radix.patch) borrows the decoded key and query for one causal state transition. Their signed significands and exponents stay valid across all state rows of that head and position. The provider allocates space for the two views once per participating worker for the recurrent operation. It uses the sum of the actual key and query lengths times the size of a [factor](products/radix.rs). The portable caller supplies the storage. Replay needs only the key. Insufficient space fails before a row changes. The decayed row feeds the correction, the updated row feeds the score, and only the updated state can continue into the next transition.

A reduction retains one signed bin per word of the exact product domain. Its carry interval follows from the maximum shifted significand product and available signed accumulator range. A later interval can change every earlier bit through cancellation. Only the final magnitude passes to the existing binary32 rounding operation. These bins are local to a reduction and cannot be shared across different rows.

For scalar routing weights the pointwise consumer resolves the strided coefficient once for each contiguous row segment and uses the original output staging rules. No extra tensor is retained. Existing OTel operation times include both changes. The expert payload counters do not cover these worker buffers or stack storage. Process samples at graph joins can miss their peaks.

## What would establish a bound

Track each backing allocation by provider, memory domain and allocation generation. Attach semantic UOR identities, representation, byte ranges and view lifetimes. Record reservation, materialization, copy start and completion, ownership transfer, retirement and allocator release. Count overlapping ranges once within a backing and count simultaneous copies separately. Measure peaks on the same timeline across workers. Distinguish owned bytes, allocator capacity, committed pages, observed physical residency and cumulative traffic. Preserve unknowns where the host cannot observe a quantity.

Exercise cache discovery, loading, prefill, decode, context growth, cancellation, retries and unload across repeated sessions. Reconcile the final live set with explicitly retained state and compare peaks against host measurements. A successful short answer cannot certify a long session or diagnose a renderer exit.

## Reproduce

Run `node tools/audit-lifetime.mjs "$build" "$log"` with Binaryen’s `wasm-dis` on PATH, the patched wllama build, local release shards and combined output from `tools/check-qwen.mjs`. This checks file extents and reported capacities. The numerical test and the [staged UI sample](chat-execution.json) use supplied weights.

Run `node tools/check-replacement.mjs "$build"` for the isolated disjoint-selection and hit probe.

Run `node tools/check-context.mjs "$build"` to compare a fresh Qwen prompt one position beyond the model's cache alignment at two physical batch widths. This diagnostic mounts local checkpoint files and records top token probabilities and KV movements. It tests the numerical path separately from cache discovery.

Run `node tools/check-chat.mjs "$build" "$profile" https://afflom.github.io/vtensor-harness/` with a dedicated, closed Chromium profile populated through the app. It checks the release link, local readiness, two visible answers, reuse from the context gauge and return to Send. A missing cache fails the test. It never injects model files or starts a download.
