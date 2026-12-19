# Build environment investigation

19 December 2026, Hull 0.30.3. All successful tests kept Hull's own sandbox enabled.

## Nested macOS TypeScript failure

In a fresh directory put the following minimal source in app.js. In a separate directory use identical bytes named app.ts. Run hull app.js or hull app.ts from the corresponding directory.

```js
import {app} from "hull:app";
app.manifest({});
app.main(ctx => { ctx.stdout.write("ok\n"); return 0; });
```

| macOS ARM64 environment | JS control | TS control |
|---|---|---|
| Nested restricted workspace | Seatbelt initialization failed with Operation not permitted | stdlib:ts-erase@1 plugin_crashed |
| Ordinary host process after execution approval | ok | ok |

The full project showed the same TS error in nested mode. Hull docs/buildcontext_design.md §9.1 places build plugins under the application sandbox. stdlib/cli/lua/hull/buildctx/plugin.lua maps channel closure to plugin_crashed. src/hull/cap/exec_broker_macos.c describes the restriction on installing a second macOS sandbox. The control strongly suggests child sandbox startup failure. The actual plugin child exit reason was not captured. A successful ordinary host build does not qualify nested execution. Request an upstream diagnostic identifying startup stage, exit signal and sanitized sandbox refusal. Do not retry with Hull enforcement disabled.

## Linux

Official release executables matched GitHub asset digests. Both ARM64 and emulated x86-64 Docker launches used LinuxKit 5.10.104, no network and an isolated working copy. Source and native builds failed in the TS plugin pipeline with protocol errors. A minimal ARM64 JS app and both cross-built executables explicitly reported missing Landlock and refused startup. The kernel predates Linux 5.13 Landlock support. The exact TS child cause is still unproven.

On macOS, install the signed platform-musl-aarch64 and platform-musl-x86_64 bundles using hull tools install in a separate build HOME. Hull verified release signature and hashes. Use the same HOME for both builds.

```sh
hull build --target=aarch64-linux-musl --linker=zig . -o ./app-aarch64
hull build --target=x86_64-linux-musl --linker=zig . -o ./app-x86_64
```

The initial manifest included hull/sse-client@1 only for a test. That selected HTTP, TLS and Keel. Both cross-links reported duplicate symbols between platform and feature archives, including hl_static_mime_type and mbedTLS functions. The CLI has no network work in P1. Its final manifest omits that module. The separate SSE test still exercises the actual Hull parser in an isolated test application. Both CLI builds linked as static ELFs. The HTTP profile remains an open P2 qualification issue.

Retest native source, tests, packaged CLI and signal handling on each Linux architecture with Landlock and seccomp available. Verify the signed HTTP composition separately. Do not promote a cross-build or a degraded container run to a platform pass.
