# Shared activation equations in Prism

[Linux RC 9](https://github.com/afflom/vtensor-harness/releases/tag/native-v0.7.49-rc.9) and the [browser app](https://afflom.github.io/vtensor-harness/) use one [ordered program](../../native/equations/domain.json). The compiler reads the [published arithmetic model](../../bare-metal/context/system/arithmetic.json) without changing the board implementation. It verifies the model and surface identities, resolves typed scalar expressions and checks the write sequence against each ABI. Build-time lowering gives both targets identical Rust function bodies. Inference has no additional interpreter, model selection or preparation request.

| Before a request | At the point of demand |
| --- | --- |
| Ordered RMS reduction and precision conversions | Read each lane, accumulate rounded squares in binary64 and apply the actual scale |
| Hyper-connection order and gate law | Consume the supplied value and weight pairs in connection order |
| Exact contraction and recurrent transition order | Prepare factors once per transition, consume scalar or per-lane decay, update each row and project only when requested |
| Linux minimum input layout at context activation | Bind a physical grant and measure wider inputs from the request |

The arithmetic model supplies product, accumulation, gain and widened sum. The host contract supplies the view relations, exact radix reduction, exponential, reciprocal root and ordered effects. Rust keeps the existing dimension guards and borrowed ABI. The model establishes invariant computation before any input arrives. It supplies neither future activations nor the user's routing decisions. This change does not remove the cost of evaluating new input.

## Independent checks

The [numerical check](../../tools/equations/check.sh) reconstructs both source boundaries from the release patches and compares generated definitions byte for byte. It checks recurrence, replay and projection against an independent earlier evaluator and compares RMS and connection results by their bit patterns, including rejection cases. The [Console flow](equivalence.json) separately binds that evidence to the delivered application, prior readiness, Linux continuation and browser outcomes. Graph validation alone cannot establish numerical agreement.

The [Linux trial](result.json) includes a constrained cold start, an identical request, concurrent execution and isolated execution. Both workers compiled a minimum layout on activation. Only the worker handling the wider inputs changed width. Its two returns to generation reused the plan without another compilation. In the [restart trial](probe.json), the reopened provider reused nine positions and evaluated one. The independent run evaluated all ten. Both returned the same answer digest.

The browser control rebuilt to the [previous WASM digest](../verification.json) before the equation substitution. The [browser check](../../tools/equations/browser.mjs) uses Chromium with the installed original GGUF shards and the release worker. It verifies the actual candidate WASM against native token IDs and ranked scores. It bypasses initial website model discovery and download. These are correctness measurements made under concurrent host load.

## Reproduction

Use the pinned vTensor checkout and release toolchains. The two build trees must be separate and disposable. Reference inputs include the RC 8 executable and the staged signed-rank Pages build. The browser build verifies the previous executable bytes before lowering. Run the Pages stage in a clean checkout because it replaces the published site assets.

```sh
bash tools/equations/build.sh "$native" "$rc8"
bash tools/equations/browser.sh "$web"
bash tools/equations/site.sh "$web"
bash pages/stage.sh "$web"
bash tools/equations/qualify.sh "$native" "$web" "$evidence"
```

Run the following to replay the released receipts locally or reconstruct the authenticated native source in a new directory.

```sh
node tools/equations/verify.mjs prism/equations
node tools/equations/materialize.mjs "$destination"
```

## Observed demand

| Workload | Elapsed | Checkpoint reader bytes |
| --- | ---: | ---: |
| Chromium, first single position | 10.94 s | 407,372,064 |
| Chromium, identical replay | 0.025 s | 0 |
| Chromium, eight-token control | 26.61 s | 807,757,504 |
| Chromium, uncached 48-position coding input and one output | 58.27 s | 4,114,722,480 |

[Browser measurements](browser.json) exclude model loading. The reader counters describe traffic through the application and do not measure physical disk reads. The [Linux first structured answer](result.json) took 43.27 seconds with 49 prompt positions and seven generated tokens under a 2,663,305,216-byte process group limit. The concurrent 48-position and one-position cases took 42.33 and 13.13 seconds. The isolated cases took 34.45 and 3.04 seconds. The tests establish agreement across the change. They do not establish lower fresh-input latency.

When publishing a new build, install the verified records from the evidence directory in `prism/equations/` and run `node tools/qualify-release.mjs seal`. That command regenerates the production and portable decoder receipts through Prism Console and runs the regression suite. A change to the browser acceptance test changes both dependency graphs.
